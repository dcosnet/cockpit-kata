/**
 * End-to-end tests for src/lib/backend against real commands and a real
 * QCrows archive built by qcrows-pack.
 *
 * A small stand-in for cockpit.js (spawn / file / channel / http) runs the
 * commands with child_process. Host paths the backend uses are redirected
 * into a temporary root, so the tests change nothing outside it.
 *
 * Needs: bash, tar, gzip, cpio, file, install, mktemp, find, stat and a
 * bootable kernel image (QCROWS_TEST_KERNEL, or the first /boot/vmlinuz*).
 * Without a kernel the archive tests are skipped.
 */

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { KATA_REQUIRED_KERNEL_OPTIONS } from "../../src/lib/kata-types";

// compiled to cockpit-kata/.test-build/cockpit-kata/test/
const PROJECT = path.resolve(__dirname, "../../../..");
const SCRIPTS: Record<string, string> = Object.fromEntries(
  ["qcrows-pack", "qcrows-verify", "qcrows-export", "qcrows-initrd-regen"].map((n) => [n, path.join(PROJECT, n)])
);
const REDIRECTED = [
  "/usr/share/kata-containers",
  "/usr/share/defaults/kata-containers",
  "/etc/kata-containers",
  "/var/lib/kata-containers",
  "/var/tmp/cockpit-kata",
  "/srv/tftp",
];

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "cockpit-kata-test."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cockpit-kata-fixture."));
const toHost = (p: string) => (REDIRECTED.some((d) => p.startsWith(d)) ? ROOT + p : p);
const fromHost = (text: string) => text.split(ROOT).join("");

// ─── cockpit.js stand-in ─────────────────────────────────────────────────

interface Call {
  argv: string[];
  superuser?: string;
}
const calls: Call[] = [];

function fakeSpawn(argv: string[], opts: { superuser?: string; err?: string } = {}) {
  calls.push({ argv, superuser: opts.superuser });
  const [cmd, ...args] = argv;
  const exe = SCRIPTS[cmd] ?? cmd;
  return new Promise<string>((resolve, reject) => {
    const child = spawn(exe, args.map(toHost), { env: { ...process.env, TMPDIR: WORK } });
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => (opts.err === "out" ? (out += d.toString()) : (err += d.toString())));
    child.on("error", (e) => reject(Object.assign(new Error(e.message), { problem: "not-found" })));
    child.on("close", (code) => {
      if (code === 0) resolve(fromHost(out));
      else reject(Object.assign(new Error(fromHost(opts.err === "out" ? out : err).trim() || `exit ${code}`), { exit_status: code }));
    });
  });
}

function fakeFile(p: string) {
  const real = toHost(p);
  const read = async () => (fs.existsSync(real) ? fs.readFileSync(real, "utf8") : null);
  return {
    read,
    replace: async (content: string | null) => {
      if (content === null) fs.rmSync(real, { force: true });
      else {
        fs.mkdirSync(path.dirname(real), { recursive: true });
        fs.writeFileSync(real, content);
      }
    },
    modify: async (cb: (old: string | null) => string | null) => {
      const next = cb(await read());
      if (next !== null) fs.writeFileSync(real, next);
    },
    watch: () => undefined,
    close: () => undefined,
  };
}

function fakeChannel(opts: Record<string, unknown>) {
  assert.equal(opts.payload, "fsreplace1");
  const target = toHost(String(opts.path));
  const chunks: Buffer[] = [];
  const listeners: Record<string, Array<(ev: unknown, o: Record<string, unknown>) => void>> = { close: [], control: [] };
  const emit = (ev: string, o: Record<string, unknown>) => listeners[ev]?.forEach((cb) => cb({}, o));
  return {
    send: (data: Uint8Array) => {
      chunks.push(Buffer.from(data));
      setImmediate(() => emit("control", { command: "ack", bytes: data.length }));
    },
    control: (o: Record<string, unknown>) => {
      if (o.command !== "done") return;
      try {
        fs.writeFileSync(target, Buffer.concat(chunks), { flag: "w" });
        setImmediate(() => emit("close", {}));
      } catch (e) {
        setImmediate(() => emit("close", { problem: "access-denied", message: String(e) }));
      }
    },
    close: (o?: Record<string, unknown>) => emit("close", o ?? {}),
    addEventListener: (ev: string, cb: (ev: unknown, o: Record<string, unknown>) => void) => listeners[ev]?.push(cb),
    removeEventListener: () => undefined,
  };
}

const fakeCockpit = {
  spawn: fakeSpawn,
  file: fakeFile,
  channel: fakeChannel,
  // kata-monitor is not running in the test environment
  http: () => ({ get: () => Promise.reject(new Error("connection refused")) }),
};

// The backend is loaded after window.cockpit exists.
(globalThis as Record<string, unknown>).window = { cockpit: fakeCockpit };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const adapter = require("../../src/lib/backend/adapter") as typeof import("../../src/lib/backend/adapter");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("../../src/lib/backend/cockpit-api") as typeof import("../../src/lib/backend/cockpit-api");

// ─── Fixture ─────────────────────────────────────────────────────────────

function findKernel(): string | null {
  if (process.env.QCROWS_TEST_KERNEL) return process.env.QCROWS_TEST_KERNEL;
  const boot = fs.existsSync("/boot") ? fs.readdirSync("/boot").filter((f) => /^vmlinuz-/.test(f)).sort() : [];
  return boot.length ? `/boot/${boot[0]}` : null;
}
const KERNEL = findKernel();

function sh(script: string, cwd = WORK): string {
  return execFileSync("bash", ["-euo", "pipefail", "-c", script], { cwd, encoding: "utf8", env: { ...process.env, TMPDIR: WORK } });
}

/** A rootfs tree with init, an agent stand-in, resolv.conf and a setuid file. */
function makeRootfs(dir: string, padMiB: number): void {
  for (const d of ["sbin", "usr/bin", "etc", "lib/modules/6.6.32/kernel"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, "sbin/init"), "#!/bin/sh\nexec /usr/bin/kata-agent\n", { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "usr/bin/kata-agent"), "#!/bin/sh\necho agent\n", { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "etc/resolv.conf"), "");
  fs.writeFileSync(path.join(dir, "usr/bin/su-helper"), "#!/bin/sh\n", { mode: 0o755 });
  fs.chmodSync(path.join(dir, "usr/bin/su-helper"), 0o4755);
  if (padMiB) sh(`head -c ${padMiB * 1024 * 1024} /dev/urandom > ${JSON.stringify(path.join(dir, "usr/pad.bin"))}`);
}

let ARCHIVE = "";
let RAW_ROOTFS = "";

before(() => {
  fs.mkdirSync(path.join(ROOT, "var/tmp"), { recursive: true });
  for (const d of REDIRECTED) fs.mkdirSync(ROOT + d, { recursive: true });

  // Raw rootfs tarball, over the 10 MiB minimum
  const raw = path.join(WORK, "raw");
  makeRootfs(raw, 11);
  RAW_ROOTFS = path.join(WORK, "raw-rootfs.tar.gz");
  sh(`tar -C raw -czf raw-rootfs.tar.gz .`);

  // Runtime profile to be updated by the QCrows import
  fs.writeFileSync(
    ROOT + "/usr/share/defaults/kata-containers/configuration-qemu.toml",
    '[hypervisor.qemu]\npath = "/usr/bin/qemu-system-x86_64"\nkernel = "/usr/share/kata-containers/vmlinux.container"\n' +
      'initrd = ""\nimage = "/usr/share/kata-containers/kata-containers.img"\nkernel_params = "console=hvc0"\ndefault_vcpus = 1\ndefault_memory = 2048\n'
  );

  if (!KERNEL) return;
  const tree = path.join(WORK, "tree");
  makeRootfs(tree, 0);
  sh(`tar -C tree -czf rootfs.tar.gz .`);
  sh(`(cd tree && find . -print0 | cpio --null -o -H newc --quiet) | gzip -9 > initrd.img`);
  fs.writeFileSync(path.join(WORK, "config"), Object.keys(KATA_REQUIRED_KERNEL_OPTIONS).map((o) => `${o}=y`).join("\n") + "\n");
  fs.writeFileSync(path.join(WORK, "boot-params.conf"), "# test\nagent.log=debug\nconsole=hvc0\nroot=/dev/vda1\n");
  execFileSync(
    SCRIPTS["qcrows-pack"],
    ["--rootfs", "rootfs.tar.gz", "--initrd", "initrd.img", "--kernel", KERNEL, "--kernel-config", "config",
      "--boot-params", "boot-params.conf", "--name", "test-image", "--version", "1.0.0",
      "--hypervisors", "qemu,cloud-hypervisor", "--build-system", "custom", "-o", path.join(WORK, "test-image.qcrows")],
    { cwd: WORK, stdio: "pipe", env: { ...process.env, TMPDIR: WORK } }
  );
  // qcrows-pack gzips the archive and adds .gz to the name
  ARCHIVE = path.join(WORK, fs.readdirSync(WORK).find((f) => f.startsWith("test-image.qcrows")) ?? "missing");
});

after(() => {
  fs.rmSync(ROOT, { recursive: true, force: true });
  fs.rmSync(WORK, { recursive: true, force: true });
});

const asFile = (p: string) => new File([fs.readFileSync(p)], path.basename(p));
const exists = (hostPath: string) => fs.existsSync(ROOT + hostPath);

// ─── Tests ───────────────────────────────────────────────────────────────

describe("outside Cockpit", () => {
  test("every call rejects with BackendUnavailableError", async () => {
    const saved = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {};
    try {
      await assert.rejects(adapter.fetchSandboxes(), adapter.BackendUnavailableError);
      await assert.rejects(adapter.fetchQCrowsImages(), adapter.BackendUnavailableError);
    } finally {
      (globalThis as Record<string, unknown>).window = saved;
    }
  });
});

describe("sandboxes and metrics", () => {
  test("a missing crictl is an error, not an empty list", async () => {
    await assert.rejects(adapter.fetchSandboxes());
  });
  test("kata-monitor down is reported", async () => {
    assert.equal(await adapter.probeKataMonitor(), false);
    await assert.rejects(adapter.fetchSandboxMetrics("abc123abc123"), /kata-monitor/);
  });
  test("host info reads the hostname and reports a missing kata-runtime as null", async () => {
    const info = await adapter.fetchHostInfo();
    assert.equal(info.hostname, fs.readFileSync("/proc/sys/kernel/hostname", "utf8").trim());
    assert.equal(info.kataVersion, null);
  });
  test("pod actions refuse ids that are not CRI ids", async () => {
    await assert.rejects(adapter.stopSandbox("--all"), /Not a sandbox id/);
    await assert.rejects(adapter.removeSandbox("../x"), /Not a sandbox id/);
  });
});

describe("raw images", () => {
  test("upload, per-rule validation, import, duplicate refusal, delete", async () => {
    let lastProgress = 0;
    const staged = await adapter.stageUpload(asFile(RAW_ROOTFS), (p) => (lastProgress = p));
    assert.equal(lastProgress, 100);
    assert.match(staged.dir, /^\/var\/tmp\/cockpit-kata\.[A-Za-z0-9]+$/);
    assert.equal(fs.statSync(ROOT + staged.path).size, fs.statSync(RAW_ROOTFS).size);

    const v = await adapter.validateImage(staged.path, "rootfs");
    const status = Object.fromEntries(v.checks.map((c) => [c.id, c.status]));
    assert.equal(v.valid, true, JSON.stringify(v));
    assert.equal(status["vr-002"], "pass");
    assert.equal(status["vr-003"], "pass");
    assert.equal(status["vr-007"], "warn"); // the setuid file
    assert.equal(status["vr-008"], "pass"); // one lib/modules version
    assert.equal(status["vr-006"], "pass");

    const img = await adapter.importImage(staged.path, "my-rootfs", "rootfs", ["qemu"]);
    assert.equal(img.path, "/usr/share/kata-containers/my-rootfs.tar.gz");
    assert.ok(exists(img.path));
    await assert.rejects(adapter.importImage(staged.path, "my-rootfs", "rootfs", []), /already exists/);

    const listed = await adapter.fetchImportedImages();
    assert.ok(listed.some((i) => i.name === "my-rootfs.tar.gz" && i.type === "rootfs" && i.validated === null));

    await assert.rejects(adapter.deleteImage("/etc/passwd"), /Refusing/);
    await adapter.deleteImage(img.path);
    assert.ok(!exists(img.path));

    await assert.rejects(adapter.discardStaging("/var/tmp"), /Refusing/);
    await adapter.discardStaging(staged.dir);
    assert.ok(!exists(staged.dir));
  });

  test("a non-archive fails the tar check and skips the rest", async () => {
    const junk = path.join(WORK, "junk.tar.gz");
    fs.writeFileSync(junk, "not a tarball");
    const staged = await adapter.stageUpload(asFile(junk));
    const v = await adapter.validateImage(staged.path, "rootfs");
    assert.equal(v.valid, false);
    assert.equal(v.checks.find((c) => c.id === "vr-001")?.status, "fail");
    assert.equal(v.checks.find((c) => c.id === "vr-003")?.status, "skip");
    assert.equal(v.checks.find((c) => c.id === "vr-006")?.status, "fail"); // too small
    await adapter.discardStaging(staged.dir);
  });
});

describe("QCrows archives", { skip: KERNEL ? false : "no kernel image for the fixture" }, () => {
  let staged: Awaited<ReturnType<typeof adapter.stageUpload>>;

  test("inspect: qcrows-verify passes and metadata is read from the archive", async () => {
    staged = await adapter.stageUpload(asFile(ARCHIVE));
    const insp = await adapter.inspectQCrows(staged.path);
    assert.equal(insp.verifyPassed, true, insp.verifyOutput.join("\n"));
    assert.equal(insp.image.hashVerified, true);
    const m = insp.image.metadata;
    assert.equal(m.name, "test-image");
    assert.equal(m.version, "1.0.0");
    assert.deepEqual(m.hypervisors, ["qemu", "cloud-hypervisor"]);
    assert.equal(m.kernelIncluded, true);
    assert.equal(m.kernelConfigValid, true);
    assert.equal(m.initrdIncluded, true);
    assert.equal(m.bootParamsIncluded, true);
    assert.deepEqual(insp.image.bootParams?.params, ["agent.log=debug", "console=hvc0", "root=/dev/vda1"]);
    assert.equal(insp.image.menu.label, "test-image");
    // spec §3.3 pre-import checks
    assert.equal(insp.hostArch, os.arch() === "x64" ? "x86_64" : insp.hostArch);
    assert.ok(adapter.archMatches(m.arch, insp.hostArch));
    const rootfs = Object.fromEntries(insp.rootfsChecks.map((c) => [c.id, c.status]));
    assert.equal(rootfs["vr-002"], "pass");
    assert.equal(rootfs["vr-003"], "pass");
    assert.deepEqual(insp.profiles, ["qemu"]); // cloud-hypervisor has no profile in the test root
    assert.ok(!exists(staged.dir + "/inspect"), "inspection unpack removed");
  });

  test("inspect: a tampered archive fails verification", async () => {
    const bad = path.join(WORK, "bad");
    fs.mkdirSync(bad, { recursive: true });
    sh(`tar -xzf ${JSON.stringify(ARCHIVE)} -C bad && printf 'x' >> bad/$(ls bad | grep '^rootfs' | head -1) && tar -C bad -czf bad.qcrows .`);
    const s = await adapter.stageUpload(asFile(path.join(WORK, "bad.qcrows")));
    const insp = await adapter.inspectQCrows(s.path);
    assert.equal(insp.verifyPassed, false);
    await adapter.discardStaging(s.dir);
  });

  test("import installs the parts, updates the profile, keeps the archive", async () => {
    const insp = await adapter.inspectQCrows(staged.path);
    const result = await adapter.importQCrowsArchive(staged, insp.image.metadata);

    for (const p of [result.kernelPath, result.kernelConfigPath, result.rootfsPath, result.initrdPath, result.libraryPath]) {
      assert.ok(p && exists(p), `missing ${p}`);
    }
    assert.ok(!exists(staged.dir), "staging directory removed");
    assert.deepEqual(result.configsUpdated, ["/usr/share/defaults/kata-containers/configuration-qemu.toml"]);
    assert.equal(result.bootParamsAppended, true);

    const conf = fs.readFileSync(ROOT + result.configsUpdated[0], "utf8");
    assert.match(conf, new RegExp(`^kernel = "${result.kernelPath}"$`, "m"));
    assert.match(conf, new RegExp(`^initrd = "${result.initrdPath}"$`, "m"));
    assert.match(conf, /^image = "\/usr\/share\/kata-containers\/kata-containers.img"$/m); // never a tarball
    assert.match(conf, /^kernel_params = "console=hvc0 agent.log=debug root=\/dev\/vda1"$/m);

    const library = await adapter.fetchQCrowsImages();
    assert.equal(library.length, 1);
    assert.equal(library[0].filename, result.libraryPath);
    assert.equal(library[0].metadata.name, "test-image");
  });

  test("an /etc override takes precedence over the packaged profile", async () => {
    const etc = ROOT + "/etc/kata-containers/configuration-qemu.toml";
    fs.copyFileSync(ROOT + "/usr/share/defaults/kata-containers/configuration-qemu.toml", etc);
    const configs = await adapter.fetchRuntimeConfigs();
    const qemu = configs.find((c) => c.hypervisor === "qemu");
    assert.equal(qemu?.configPath, "/etc/kata-containers/configuration-qemu.toml");
    assert.equal(qemu?.content, fs.readFileSync(etc, "utf8"));
    fs.rmSync(etc);
  });

  test("PXE push writes an initramfs entry, no NFS, no DHCP unless asked", async () => {
    const [image] = await adapter.fetchQCrowsImages();
    const res = await adapter.pushViaPXE(image, {
      tftpDir: "/srv/tftp", serverIP: "", subnetPrefix: "", subnetMask: "", rangeStart: "", rangeEnd: "",
      gateway: "", dns: "", label: "Kata test", defaultBoot: true, appendCmdline: "quiet",
    });
    assert.equal(res.success, true, res.errors.join("\n"));
    const entry = fs.readFileSync(ROOT + "/srv/tftp/pxelinux.cfg/kata-test-image.cfg", "utf8");
    assert.match(entry, /INITRD kata\/test-image\/rootfs\.cpio\.gz/);
    assert.match(entry, /APPEND rdinit=\/sbin\/init ip=dhcp console=ttyS0,115200 agent\.log=debug console=hvc0 quiet/);
    assert.doesNotMatch(entry, /nfs|root=\/dev/);
    const def = fs.readFileSync(ROOT + "/srv/tftp/pxelinux.cfg/default", "utf8");
    assert.match(def, /^# managed by qcrows-export$/m);
    assert.match(def, /^DEFAULT test-image$/m);
    assert.match(def, /^INCLUDE pxelinux.cfg\/kata-test-image.cfg$/m);
    const listing = execFileSync("bash", ["-c", `gzip -dc ${ROOT}/srv/tftp/kata/test-image/rootfs.cpio.gz | cpio -t --quiet`], { encoding: "utf8" });
    assert.match(listing, /^sbin\/init$/m);

    const status = await adapter.checkPXEStatus();
    assert.equal(status.tftpDirExists, true);
    assert.ok(status.existingEntries.includes("kata-test-image.cfg"));
  });

  test("an existing hand-written pxelinux default is left alone", async () => {
    const def = ROOT + "/srv/tftp/pxelinux.cfg/default";
    fs.writeFileSync(def, "DEFAULT local\nLABEL local\n  LOCALBOOT 0\n");
    const [image] = await adapter.fetchQCrowsImages();
    const res = await adapter.pushViaPXE(image, {
      tftpDir: "/srv/tftp", serverIP: "", subnetPrefix: "", subnetMask: "", rangeStart: "", rangeEnd: "",
      gateway: "", dns: "", label: "", defaultBoot: true, appendCmdline: "",
    });
    assert.equal(res.success, true);
    assert.equal(fs.readFileSync(def, "utf8"), "DEFAULT local\nLABEL local\n  LOCALBOOT 0\n");
  });

  test("deleting from the library refuses paths outside it", async () => {
    const [image] = await adapter.fetchQCrowsImages();
    await assert.rejects(adapter.deleteQCrowsArchive("/usr/share/kata-containers/x.qcrows"), /Refusing/);
    await adapter.deleteQCrowsArchive(image.filename);
    assert.deepEqual(await adapter.fetchQCrowsImages(), []);
  });

  test("privileged writes ask for superuser, reads only try", () => {
    const writes = calls.filter((c) => ["install", "rm"].includes(c.argv[0]));
    assert.ok(writes.length > 0);
    assert.ok(writes.every((c) => c.superuser === "require"));
    assert.ok(calls.filter((c) => c.argv[0] === "find").every((c) => c.superuser === "try"));
  });
});

test("archMatches accepts aliases and rejects other arches", () => {
  assert.ok(api.archMatches("x86_64", "x86_64"));
  assert.ok(api.archMatches("amd64", "x86_64"));
  assert.ok(api.archMatches("arm64", "aarch64"));
  assert.ok(!api.archMatches("aarch64", "x86_64"));
  assert.ok(api.archMatches("", "x86_64")); // unspecified
});

test("tar -tvf lines parse into mode and name", () => {
  const entries = api.parseTarVerbose(
    "drwxr-xr-x root/root         0 2026-01-01 00:00 ./\n" +
      "-rwsr-xr-x root/root      1234 2026-01-01 00:00 ./usr/bin/su\n" +
      "lrwxrwxrwx root/root         0 2026-01-01 00:00 ./sbin/init -> ../bin/busybox\n" +
      "-rw-r--r-- root/root         5 2026-01-01 00:00 ./a file with spaces\n"
  );
  assert.deepEqual(entries.map((e) => e.name), ["", "usr/bin/su", "sbin/init", "a file with spaces"]);
  assert.equal(entries[1].mode, "-rwsr-xr-x");
});
