/**
 * Unit tests for the pure parsers: QCrows TOML subset, kernel config,
 * boot params, kernel_params merging, install names, Prometheus text.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  appendKernelParams,
  bootParamsFromText,
  buildFromToml,
  installNames,
  kernelConfigSummary,
  menuFromToml,
  metadataFromToml,
  parseToml,
  safeFileName,
} from "../../src/lib/qcrows-toml";
import { cpuPercent, parsePrometheus, readingsBySandbox } from "../../src/lib/prometheus";
import { KATA_REQUIRED_KERNEL_OPTIONS } from "../../src/lib/kata-types";

const METADATA = `
[ qcrows ]
format_version = "0.2.0"

[ image ]
name = "alpine-3.20-kata"
version = "3.20.1"
description = "Alpine \\"minimal\\" # not a comment"
arch = "x86_64"
os = "linux"

[ image.compatibility ]
hypervisors = [ "qemu", "cloud-hypervisor" ]   # trailing comment
kata_runtime_min = "2.5"

[ image.resources ]
min_vcpus = 1
recommended_memory_mb = 1024

[ kernel ]
version = "6.6.32"
included = true
path = "kernel/vmlinux"
size_mb = 9

[ initrd ]
included = false

[ rootfs ]
type = "tar-xz"
path = "rootfs.tar.xz"
size_mb = 42

[ agent ]
name = "kata-agent"
protocol = "vsock"

[ boot_params ]
included = true
path = "boot-params.conf"
`;

test("parseToml reads dotted and spaced section headers, arrays, comments", () => {
  const doc = parseToml(METADATA);
  assert.deepEqual(doc["image.compatibility"].hypervisors, ["qemu", "cloud-hypervisor"]);
  assert.equal(doc.image.description, 'Alpine "minimal" # not a comment');
  assert.equal(doc.kernel.included, true);
  assert.equal(doc["image.resources"].min_vcpus, 1);
});

test("metadataFromToml maps the spec fields", () => {
  const m = metadataFromToml(METADATA);
  assert.equal(m.formatVersion, "0.2.0");
  assert.equal(m.name, "alpine-3.20-kata");
  assert.equal(m.kernelFormat, "vmlinux"); // from the path when format is absent
  assert.equal(m.kernelConfigPath, "kernel/config");
  assert.equal(m.rootfsType, "tar-xz");
  assert.equal(m.initrdIncluded, false);
  assert.equal(m.recommendedMemoryMB, 1024);
  assert.equal(m.minMemoryMB, 0);
  assert.equal(m.bootParamsPath, "boot-params.conf");
  assert.equal(m.kernelConfigValid, false); // set by the backend after reading kernel/config
});

test("menuFromToml reads quoted sub-sections and falls back on unknown categories", () => {
  const menu = menuFromToml(`
[ menu ]
label = "Alpine"
category = "weird"
priority = 10
[ menu.details ]
init_system = "OpenRC"
package_count = 42
[ menu.tags ]
[ "suitable-for" ]
workloads = [ "api" ]
`);
  assert.equal(menu.category, "custom");
  assert.equal(menu.packageCount, 42);
  assert.equal(menu.priority, 10);
  // qcrows-pack writes '[ "suitable-for" ]' (a top-level table in TOML)
  assert.deepEqual(menu.workloads, ["api"]);
  const nested = menuFromToml('[ menu.tags.suitable-for ]\nworkloads = [ "api", "db" ]\n');
  assert.deepEqual(nested.workloads, ["api", "db"]);
});

test("buildFromToml returns undefined without [build]", () => {
  assert.equal(buildFromToml("[ other ]\nx = 1\n"), undefined);
  const b = buildFromToml('[ build ]\nsystem = "sorcery"\n[ build.reproducibility ]\nreproducible = true\nbuild_id = "b1"\n');
  assert.equal(b?.system, "sorcery");
  assert.equal(b?.reproducible, true);
  assert.equal(b?.buildId, "b1");
});

test("kernelConfigSummary counts y/m and checks required options", () => {
  const required = Object.keys(KATA_REQUIRED_KERNEL_OPTIONS);
  const text = [...required.map((o) => `${o}=y`), "CONFIG_FOO=m", "# CONFIG_BAR is not set"].join("\n");
  const s = kernelConfigSummary(text);
  assert.ok(Object.values(s.requiredOptions).every(Boolean));
  assert.equal(s.moduleCount, 1);
  assert.equal(s.builtInCount, required.length);
  const missing = kernelConfigSummary("CONFIG_FOO=y\n");
  assert.ok(Object.values(missing.requiredOptions).every((v) => v === false));
});

test("bootParamsFromText drops comments and splits words", () => {
  assert.deepEqual(bootParamsFromText("# header\nconsole=ttyS0\n\nagent.log=debug rw # trailing\n"), [
    "console=ttyS0",
    "agent.log=debug",
    "rw",
  ]);
});

test("appendKernelParams merges without duplicates and keeps the rest of the file", () => {
  const conf = '[hypervisor.qemu]\npath = "/usr/bin/qemu"\nkernel_params = "console=hvc0 quiet"\n';
  const out = appendKernelParams(conf, ["quiet", "agent.log=debug"]);
  assert.equal(out, '[hypervisor.qemu]\npath = "/usr/bin/qemu"\nkernel_params = "console=hvc0 quiet agent.log=debug"\n');
  assert.equal(appendKernelParams("[x]\n", ["a"]), null);
  assert.ok(!appendKernelParams(conf, ['evil"x'])?.includes('evil"'));
});

test("safeFileName and installNames stay inside one directory", () => {
  assert.equal(safeFileName("../../etc/passwd"), "passwd");
  assert.equal(safeFileName("..hidden"), "hidden");
  assert.equal(safeFileName("a b;c"), "a_b_c");
  const names = installNames(metadataFromToml(METADATA));
  assert.deepEqual(names, {
    kernel: "vmlinux-6.6.32-alpine-3.20-kata.container",
    kernelConfig: "config-6.6.32-alpine-3.20-kata.container",
    rootfs: "kata-alpine-3.20-kata-rootfs.tar.xz",
    initrd: "kata-alpine-3.20-kata-initrd.img",
  });
});

const SCRAPE = `# HELP kata_hypervisor_proc_stat Hypervisor process statistics.
# TYPE kata_hypervisor_proc_stat gauge
kata_hypervisor_proc_stat{item="utime",sandbox_id="abc123abc123"} 120
kata_hypervisor_proc_stat{item="stime",sandbox_id="abc123abc123"} 30
kata_hypervisor_proc_stat{item="cutime",sandbox_id="abc123abc123"} 999
kata_hypervisor_proc_status{item="vmrss",sandbox_id="abc123abc123"} 204800
kata_guest_meminfo{item="mem_total",sandbox_id="abc123abc123"} 2.097152e+06
kata_hypervisor_netdev{interface="eth0",item="recv_bytes",sandbox_id="abc123abc123"} 1000
kata_hypervisor_netdev{interface="tap0",item="recv_bytes",sandbox_id="abc123abc123"} 24
kata_hypervisor_netdev{interface="eth0",item="sent_bytes",sandbox_id="abc123abc123"} 500
kata_hypervisor_threads{sandbox_id="abc123abc123"} 7
kata_hypervisor_fds{sandbox_id="abc123abc123"} 33
kata_monitor_running_shim_count 1
broken line here
`;

test("parsePrometheus skips comments and malformed lines", () => {
  const samples = parsePrometheus(SCRAPE);
  assert.equal(samples.length, 11);
  assert.equal(samples[0].labels.item, "utime");
  assert.equal(samples[4].value, 2097152);
});

test("readingsBySandbox maps kata-monitor families onto readings", () => {
  const r = readingsBySandbox(parsePrometheus(SCRAPE)).get("abc123abc123");
  assert.ok(r);
  assert.equal(r.cpuTicks, 150); // utime + stime, not cutime
  assert.equal(r.vmRssKB, 204800);
  assert.equal(r.guestMemTotalKB, 2097152);
  assert.equal(r.rxBytes, 1024); // summed over interfaces
  assert.equal(r.txBytes, 500);
  assert.equal(r.threads, 7);
  assert.equal(r.fds, 33);
});

test("cpuPercent needs two increasing samples", () => {
  assert.equal(cpuPercent(undefined, { ticks: 100, at: 1000 }), null);
  assert.equal(cpuPercent({ ticks: 100, at: 1000 }, { ticks: 150, at: 2000 }), 50);
  assert.equal(cpuPercent({ ticks: 200, at: 1000 }, { ticks: 150, at: 2000 }), null); // counter reset
});
