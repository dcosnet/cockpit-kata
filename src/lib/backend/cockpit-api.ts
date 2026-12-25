/**
 * Cockpit backend — every host read and change this module makes.
 *
 * Commands run through cockpit.spawn() with fixed argv arrays (never a
 * shell); files through cockpit.file() and the fsreplace1 channel;
 * kata-monitor through cockpit.http() on 127.0.0.1:8090.
 */

import type {
  ExportConfig,
  ExportResult,
  ImportedImage,
  InitrdRegenConfig,
  InitrdRegenResult,
  MetricPoint,
  PXEConfig,
  PXEPushResult,
  PXEStatus,
  QCrowsImage,
  QCrowsMetadata,
  RuntimeConfig,
  Sandbox,
  SandboxMetrics,
} from "../kata-types";
import {
  appendKernelParams,
  bootParamsFromText,
  buildFromToml,
  installNames,
  kernelConfigSummary,
  menuFromToml,
  metadataFromToml,
} from "../qcrows-toml";
import { cpuPercent, parsePrometheus, readingsBySandbox, type SandboxReading } from "../prometheus";

// ─── Paths and limits ─────────────────────────────────────────────────────

export const KATA_IMAGE_DIR = "/usr/share/kata-containers";
/** Kata reads /etc overrides before the packaged defaults. */
export const KATA_CONFIG_DIRS = ["/etc/kata-containers", "/usr/share/defaults/kata-containers"];
export const QCROWS_LIBRARY = "/var/lib/kata-containers/qcrows";
const STAGING_PARENT = "/var/tmp";
const STAGING_PATTERN = /^\/var\/tmp\/cockpit-kata\.[A-Za-z0-9]{6,}$/;
const MONITOR = { port: 8090, address: "127.0.0.1" };
const SANDBOX_ID = /^[0-9a-f]{12,64}$/;
const UPLOAD_CHUNK = 256 * 1024;
const UPLOAD_WINDOW = 8 * 1024 * 1024;
const HISTORY_POINTS = 30;

/** Hypervisor → configuration file, one per Kata runtime profile. */
const RUNTIME_PROFILES = [
  { file: "configuration-qemu.toml", name: "kata-qemu", hypervisor: "qemu" },
  { file: "configuration-clh.toml", name: "kata-clh", hypervisor: "cloud-hypervisor" },
  { file: "configuration-fc.toml", name: "kata-fc", hypervisor: "firecracker" },
  { file: "configuration-dragonball.toml", name: "kata-dragonball", hypervisor: "dragonball" },
];

// ─── Cockpit access ───────────────────────────────────────────────────────

declare global {
  interface Window {
    cockpit?: typeof import("cockpit");
  }
}

export function isCockpitAvailable(): boolean {
  return typeof window !== "undefined" && !!window.cockpit;
}

function need() {
  const cockpit = typeof window !== "undefined" ? window.cockpit : undefined;
  if (!cockpit) throw new Error("Cockpit is not available");
  return cockpit;
}

type Privilege = "try" | "require";

function run(argv: string[], superuser: Privilege = "try"): Promise<string> {
  return need().spawn(argv, { superuser, err: "message" }) as unknown as Promise<string>;
}

/** Runs a command and keeps its output whatever the exit status. */
function runCapture(argv: string[], superuser: Privilege = "require"): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    need()
      .spawn(argv, { superuser, err: "out" })
      .then(
        (output: string) => resolve({ ok: true, output }),
        (err: { message?: string; exit_status?: number }) =>
          resolve({ ok: false, output: (err as { message?: string }).message ?? String(err) })
      );
  });
}

async function readFile(path: string, superuser: Privilege = "try"): Promise<string | null> {
  const handle = need().file(path, { superuser });
  try {
    return await handle.read();
  } finally {
    handle.close();
  }
}

const ANSI = /\x1b\[[0-9;]*m/g;
const plain = (text: string) => text.replace(ANSI, "");
const field = (text: string, label: string) => plain(text).match(new RegExp(`${label}:\\s*(\\S+)`))?.[1];
const basename = (p: string) => p.split("/").pop() ?? p;
const safeName = (name: string) => basename(name).replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "") || "upload";

function assertSandboxId(id: string): void {
  if (!SANDBOX_ID.test(id)) throw new Error(`Not a sandbox id: ${id}`);
}

/** A path inside an archive must stay inside the extraction directory. */
function assertMemberPath(p: string): void {
  if (!p || p.startsWith("/") || p.split("/").includes("..")) throw new Error(`Unsafe path in archive: ${p}`);
}

// ─── Sandboxes ────────────────────────────────────────────────────────────

interface CriPod {
  id: string;
  state?: string;
  createdAt?: string;
  runtimeHandler?: string;
  metadata?: { name?: string; uid?: string; namespace?: string };
  labels?: Record<string, string>;
}

function podRuntimeHandler(pod: CriPod): string {
  return pod.runtimeHandler || pod.labels?.["io.kubernetes.cri.runtime-handler"] || "";
}

const RUNTIME_CLASS_PATTERNS: Array<{ tokens: string[]; vmm: Sandbox["vmm"] }> = [
  { tokens: ["fc", "firecracker"], vmm: "firecracker" },
  { tokens: ["clh", "cloud"], vmm: "cloud-hypervisor" },
  { tokens: ["dragonball"], vmm: "dragonball" },
];

function runtimeClassToVmm(rc: string): Sandbox["vmm"] {
  return RUNTIME_CLASS_PATTERNS.find(({ tokens }) => tokens.some((t) => rc.includes(t)))?.vmm ?? "qemu";
}

/** CRI createdAt is nanoseconds since the epoch, as a decimal string. */
function criTime(ns: string | undefined): string | null {
  if (!ns || !/^\d+$/.test(ns)) return null;
  return new Date(Number(BigInt(ns) / BigInt(1_000_000))).toISOString();
}

async function monitorSandboxIds(): Promise<Set<string> | null> {
  try {
    const text = await need().http(MONITOR).get("/sandboxes");
    return new Set(text.split(/\s+/).filter((id) => SANDBOX_ID.test(id)));
  } catch {
    return null; // kata-monitor not running
  }
}

/** True when kata-monitor answers on 127.0.0.1:8090. */
export async function probeKataMonitorCockpit(): Promise<boolean> {
  return (await monitorSandboxIds()) !== null;
}

async function monitorReadings(): Promise<Map<string, SandboxReading> | null> {
  try {
    const text = await need().http(MONITOR).get("/metrics?filter_family=kata_hypervisor,kata_guest");
    return readingsBySandbox(parsePrometheus(text));
  } catch {
    return null;
  }
}

export async function fetchSandboxesCockpit(): Promise<Sandbox[]> {
  const output = await run(["crictl", "pods", "--output", "json"]);
  const pods: CriPod[] = JSON.parse(output).items ?? [];
  const [monitored, readings] = await Promise.all([monitorSandboxIds(), monitorReadings()]);

  return pods
    .filter((pod) => podRuntimeHandler(pod).startsWith("kata"))
    .map((pod) => {
      const runtimeClass = podRuntimeHandler(pod);
      const name = pod.metadata?.name || pod.id.slice(0, 12);
      const namespace = pod.metadata?.namespace || "default";
      const uid = pod.metadata?.uid || "";
      const memTotal = readings?.get(pod.id)?.guestMemTotalKB;
      return {
        id: pod.id,
        name,
        namespace,
        uid,
        runtimeClass,
        vmm: runtimeClassToVmm(runtimeClass),
        status: pod.state === "SANDBOX_READY" ? "running" : "stopped",
        guestKernel: null,
        agentConnected: monitored?.has(pod.id) ?? false,
        createdAt: criTime(pod.createdAt),
        cpuCores: null,
        memoryMB: memTotal ? Math.round(memTotal / 1024) : null,
        bootTimeMs: null,
        vsockPort: null,
        pods: [{ name, namespace, uid, runtimeClass }],
      } satisfies Sandbox;
    });
}

export async function stopSandboxCockpit(id: string): Promise<void> {
  assertSandboxId(id);
  await run(["crictl", "stopp", id], "require");
}

export async function removeSandboxCockpit(id: string): Promise<void> {
  assertSandboxId(id);
  await run(["crictl", "rmp", id], "require");
}

// ─── Metrics (kata-monitor) ───────────────────────────────────────────────

const lastCpu = new Map<string, { ticks: number; at: number }>();
const history = new Map<string, { cpu: MetricPoint[]; mem: MetricPoint[] }>();

const pushPoint = (series: MetricPoint[], point: MetricPoint) => [...series, point].slice(-HISTORY_POINTS);

export async function fetchSandboxMetricsCockpit(sandboxId: string): Promise<SandboxMetrics | undefined> {
  const readings = await monitorReadings();
  if (!readings) throw new Error("kata-monitor is not answering on 127.0.0.1:8090");
  const r = readings.get(sandboxId);
  if (!r) return undefined;

  const now = { ticks: r.cpuTicks, at: Date.now() };
  const cpu = cpuPercent(lastCpu.get(sandboxId), now);
  lastCpu.set(sandboxId, now);

  const memoryUsageMB = r.vmRssKB / 1024;
  const series = history.get(sandboxId) ?? { cpu: [], mem: [] };
  const updated = {
    cpu: cpu === null ? series.cpu : pushPoint(series.cpu, { timestamp: now.at, value: cpu }),
    mem: pushPoint(series.mem, { timestamp: now.at, value: memoryUsageMB }),
  };
  history.set(sandboxId, updated);

  return {
    sandboxId,
    cpuUsagePercent: cpu,
    memoryUsageMB,
    memoryLimitMB: r.guestMemTotalKB ? r.guestMemTotalKB / 1024 : null,
    networkRxBytes: r.rxBytes,
    networkTxBytes: r.txBytes,
    vmmThreads: r.threads,
    vmmOpenFds: r.fds,
    historyCpu: updated.cpu,
    historyMemory: updated.mem,
  };
}

// ─── Runtime configuration ────────────────────────────────────────────────

function parseRuntimeConfig(toml: string, configPath: string, name: string, hypervisor: string): RuntimeConfig {
  const getStr = (key: string) => toml.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, "m"))?.[1] ?? "";
  const getNum = (key: string) => {
    const m = toml.match(new RegExp(`^\\s*${key}\\s*=\\s*(\\d+)`, "m"));
    return m ? parseInt(m[1], 10) : 0;
  };
  return {
    id: `cfg-${hypervisor}`,
    name,
    hypervisor,
    configPath,
    active: true,
    kernelPath: getStr("kernel"),
    initrdPath: getStr("initrd"),
    imagePath: getStr("image"),
    defaultVCPUs: getNum("default_vcpus"),
    defaultMemoryMB: getNum("default_memory"),
    defaultBootCpuWeight: getNum("default_boot_cpu_weight"),
    content: toml,
  };
}

/** First readable copy of a profile's configuration file. */
async function readProfile(file: string): Promise<{ path: string; content: string } | null> {
  for (const dir of KATA_CONFIG_DIRS) {
    const path = `${dir}/${file}`;
    const content = await readFile(path).catch(() => null);
    if (content) return { path, content };
  }
  return null;
}

export async function fetchRuntimeConfigsCockpit(): Promise<RuntimeConfig[]> {
  const results = await Promise.allSettled(
    RUNTIME_PROFILES.map(async ({ file, name, hypervisor }) => {
      const found = await readProfile(file);
      return found ? parseRuntimeConfig(found.content, found.path, name, hypervisor) : null;
    })
  );
  return results
    .filter((r): r is PromiseFulfilledResult<RuntimeConfig> => r.status === "fulfilled" && r.value !== null)
    .map((r) => r.value);
}

export async function saveRuntimeConfigCockpit(configPath: string, newContent: string): Promise<void> {
  const handle = need().file(configPath, { superuser: "require" });
  try {
    await handle.replace(newContent);
  } finally {
    handle.close();
  }
}

export async function modifyRuntimeConfigCockpit(
  configPath: string,
  modifier: (oldContent: string | null) => string | null
): Promise<void> {
  const handle = need().file(configPath, { superuser: "require" });
  try {
    await handle.modify(modifier);
  } finally {
    handle.close();
  }
}

export function watchRuntimeConfig(configPath: string, callback: (content: string | null) => void): () => void {
  if (!isCockpitAvailable()) return () => {};
  const handle = need().file(configPath, { superuser: "try" });
  handle.watch(callback, { read: true });
  return () => handle.close();
}

// ─── Host check ───────────────────────────────────────────────────────────

export interface HostInfo {
  hostname: string;
  kataVersion: string | null; // null when kata-runtime is not installed
}

export async function hostInfoCockpit(): Promise<HostInfo> {
  const [hostname, version] = await Promise.all([
    readFile("/proc/sys/kernel/hostname").then((t) => (t ?? "").trim() || "unknown"),
    run(["kata-runtime", "--version"]).catch(() => ""),
  ]);
  const kataVersion = version.match(/kata-runtime\s*:\s*(\S+)/)?.[1] ?? version.match(/\b(\d+\.\d+\.\d+)\b/)?.[1] ?? null;
  return { hostname, kataVersion };
}

export async function runHostCheck(): Promise<{ canRun: boolean; messages: string[] }> {
  const { ok, output } = await runCapture(["kata-runtime", "check"], "try");
  return { canRun: ok, messages: plain(output).split("\n").filter(Boolean) };
}

// ─── Upload staging ───────────────────────────────────────────────────────

export interface StagedFile {
  dir: string;   // private staging directory (root-owned, 0700)
  path: string;  // the uploaded file inside it
  name: string;
  size: number;
}

/** Streams a browser File to a fresh staging directory on the host. */
export async function stageUploadCockpit(file: File, onProgress?: (percent: number) => void): Promise<StagedFile> {
  const dir = (await run(["mktemp", "-d", `${STAGING_PARENT}/cockpit-kata.XXXXXXXX`], "require")).trim();
  if (!STAGING_PATTERN.test(dir)) throw new Error(`Unexpected staging directory: ${dir}`);
  const path = `${dir}/${safeName(file.name)}`;
  try {
    await streamToHost(file, path, onProgress);
  } catch (err) {
    await discardStagingCockpit(dir).catch(() => undefined);
    throw err;
  }
  return { dir, path, name: basename(path), size: file.size };
}

function streamToHost(file: File, path: string, onProgress?: (percent: number) => void): Promise<void> {
  const channel = need().channel({
    payload: "fsreplace1",
    path,
    superuser: "require",
    binary: true,
    "send-acks": "bytes",
  });

  return new Promise<void>((resolve, reject) => {
    let acked = 0;
    let acksSeen = false;
    let wake: (() => void) | null = null;

    channel.addEventListener("control", (_ev, options) => {
      if (options.command === "ack" && typeof options.bytes === "number") {
        acked += options.bytes;
        acksSeen = true;
        wake?.();
      }
    });
    channel.addEventListener("close", (_ev, options) => {
      wake?.();
      if (options.problem) reject(new Error(`Upload failed: ${options.message || options.problem}`));
      else resolve();
    });

    // Keep at most UPLOAD_WINDOW bytes unacknowledged; a bridge that does
    // not send acks gets the data paced by chunk reads only.
    const waitForWindow = (sent: number) =>
      acksSeen || sent < UPLOAD_WINDOW
        ? sent - acked < UPLOAD_WINDOW
          ? Promise.resolve()
          : new Promise<void>((r) => {
              wake = r;
              setTimeout(r, 5000);
            })
        : new Promise<void>((r) => setTimeout(r, 0));

    (async () => {
      let sent = 0;
      while (sent < file.size) {
        await waitForWindow(sent);
        const chunk = new Uint8Array(await file.slice(sent, sent + UPLOAD_CHUNK).arrayBuffer());
        channel.send(chunk);
        sent += chunk.length;
        onProgress?.(Math.round((sent / file.size) * 100));
      }
      channel.control({ command: "done" });
    })().catch((err: unknown) => {
      channel.close({ problem: "internal-error", message: String(err) });
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

export async function discardStagingCockpit(dir: string): Promise<void> {
  if (!STAGING_PATTERN.test(dir)) throw new Error(`Refusing to remove ${dir}`);
  await run(["rm", "-rf", "--one-file-system", "--", dir], "require");
}

// ─── Images (rootfs / initrd) ─────────────────────────────────────────────

const IMAGE_KINDS: Array<{ test: RegExp; type: ImportedImage["type"] }> = [
  { test: /initrd|\.cpio(\.[a-z0-9]+)?$|\.cramfs$/i, type: "initrd" },
  { test: /\.tar(\.(gz|xz|zst))?$|\.tgz$|\.img$/i, type: "rootfs" },
];

export async function listImportedImagesCockpit(): Promise<ImportedImage[]> {
  const out = await run(["find", KATA_IMAGE_DIR, "-maxdepth", "1", "-type", "f", "-printf", "%f\\t%s\\t%T@\\n"]);
  return out
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      const [name, size, mtime] = line.split("\t");
      const kind = IMAGE_KINDS.find((k) => k.test.test(name));
      if (!kind) return [];
      return [{
        id: `img-${name}`,
        name,
        type: kind.type,
        path: `${KATA_IMAGE_DIR}/${name}`,
        sizeMB: Math.round(Number(size) / (1024 * 1024)),
        createdAt: new Date(Number(mtime) * 1000).toISOString(),
        hypervisorCompat: [],
        validated: null,
      } satisfies ImportedImage];
    });
}

async function fileSize(path: string): Promise<number> {
  return parseInt((await run(["stat", "--format=%s", path])).trim(), 10);
}

export type CheckStatus = "pass" | "fail" | "warn" | "skip";
export interface ImageCheck {
  id: string;          // IMPORT_VALIDATION_RULES id
  status: CheckStatus;
  detail: string;
}
export interface ImageValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  checks: ImageCheck[];
}

interface TarEntry {
  mode: string;
  name: string;
}

/** `tar -tvf` lines → mode + member name (link targets dropped). */
export function parseTarVerbose(text: string): TarEntry[] {
  return text.split("\n").flatMap((line) => {
    const m = line.match(/^(\S{10})\s+\S+\s+\d+\s+\S+\s+\S+\s+(.*)$/);
    if (!m) return [];
    const name = m[2].replace(/ (->|link to) .*$/, "").replace(/^\.\//, "");
    return [{ mode: m[1], name }];
  });
}

const MIB = 1024 * 1024;
const SIZE_LIMITS = { rootfs: { max: 2048 * MIB, min: 10 * MIB }, initrd: { max: 512 * MIB, min: 1 * MIB } };

function rootfsChecks(entries: TarEntry[] | null): ImageCheck[] {
  if (!entries) {
    return [
      { id: "vr-001", status: "fail", detail: "Not a readable tar archive (gzip, xz or zstd)" },
      ...["vr-002", "vr-003", "vr-004", "vr-007", "vr-008"].map((id) => ({ id, status: "skip" as const, detail: "archive unreadable" })),
    ];
  }
  const names = new Set(entries.map((e) => e.name.replace(/\/$/, "")));
  const setuid = entries.filter((e) => e.mode[0] === "-" && /[sS]/.test(e.mode[3] + e.mode[6])).map((e) => `/${e.name}`);
  const moduleVersions = [...new Set(entries.map((e) => e.name.match(/^(?:usr\/)?lib\/modules\/([^/]+)\//)?.[1]).filter(Boolean))];
  const init = ["sbin/init", "usr/sbin/init"].find((n) => names.has(n));
  const agent = ["usr/bin/kata-agent", "usr/local/bin/kata-agent"].find((n) => names.has(n));

  return [
    { id: "vr-001", status: "pass", detail: `${entries.length} entries` },
    init ? { id: "vr-002", status: "pass", detail: `/${init}` } : { id: "vr-002", status: "fail", detail: "Missing /sbin/init (or /usr/sbin/init)" },
    agent ? { id: "vr-003", status: "pass", detail: `/${agent}` } : { id: "vr-003", status: "fail", detail: "kata-agent not found in /usr/bin or /usr/local/bin" },
    names.has("etc/resolv.conf")
      ? { id: "vr-004", status: "pass", detail: "/etc/resolv.conf" }
      : { id: "vr-004", status: "warn", detail: "No /etc/resolv.conf: create an empty one for the runtime to fill" },
    setuid.length
      ? { id: "vr-007", status: "warn", detail: `setuid/setgid: ${setuid.slice(0, 8).join(", ")}${setuid.length > 8 ? ` (+${setuid.length - 8})` : ""}` }
      : { id: "vr-007", status: "pass", detail: "none found" },
    moduleVersions.length
      ? { id: "vr-008", status: moduleVersions.length > 1 ? "warn" : "pass", detail: `lib/modules: ${moduleVersions.join(", ")}: must match the guest kernel` }
      : { id: "vr-008", status: "skip", detail: "no kernel modules in the rootfs" },
  ];
}

async function initrdCheck(filePath: string): Promise<ImageCheck> {
  const info = (await run(["file", "-b", filePath]).catch(() => "")).trim();
  if (!info) return { id: "vr-005", status: "fail", detail: "Could not determine the file type" };
  return /(gzip|LZ4|XZ|Zstandard|cpio|cramfs)/i.test(info)
    ? { id: "vr-005", status: "pass", detail: info }
    : { id: "vr-005", status: "fail", detail: `Not an initramfs image (file reports: ${info})` };
}

function sizeCheck(size: number, type: "rootfs" | "initrd"): ImageCheck {
  const { max, min } = SIZE_LIMITS[type];
  const mib = `${Math.round(size / MIB)} MiB`;
  if (Number.isNaN(size)) return { id: "vr-006", status: "fail", detail: "Could not read the file size" };
  if (size < min) return { id: "vr-006", status: "fail", detail: `${mib}: too small to hold an init system and kata-agent` };
  if (size > max) return { id: "vr-006", status: "warn", detail: `${mib}: over ${max / MIB} MiB, boot will be slow` };
  return { id: "vr-006", status: "pass", detail: mib };
}

export async function validateImageCockpit(filePath: string, type: "rootfs" | "initrd"): Promise<ImageValidation> {
  const size = await fileSize(filePath).catch(() => NaN);
  const checks =
    type === "rootfs"
      ? rootfsChecks(await run(["tar", "-tvf", filePath]).then(parseTarVerbose, () => null))
      : [await initrdCheck(filePath)];
  checks.push(sizeCheck(size, type));
  const errors = checks.filter((c) => c.status === "fail").map((c) => c.detail);
  const warnings = checks.filter((c) => c.status === "warn").map((c) => c.detail);
  return { valid: errors.length === 0, errors, warnings, checks };
}

/** Copies a staged image into the Kata image directory; refuses to overwrite. */
export async function importImageCockpit(
  stagedPath: string,
  name: string,
  type: "rootfs" | "initrd",
  hypervisorCompat: string[]
): Promise<ImportedImage> {
  const extension = basename(stagedPath).match(/(\.tar\.(gz|xz|zst)|\.tgz|\.cpio(\.[a-z0-9]+)?|\.img|\.cramfs)$/i)?.[0] ?? "";
  const targetName = `${safeName(name).replace(/(\.tar\.(gz|xz|zst)|\.tgz|\.img)$/i, "")}${extension}`;
  const targetPath = `${KATA_IMAGE_DIR}/${targetName}`;
  const exists = await run(["test", "-e", targetPath]).then(() => true, () => false);
  if (exists) throw new Error(`${targetPath} already exists: choose another name or delete the old image first`);

  await run(["install", "-D", "-m", "0644", "-T", stagedPath, targetPath], "require");
  const validation = await validateImageCockpit(targetPath, type);
  return {
    id: `img-${targetName}`,
    name: targetName,
    type,
    path: targetPath,
    sizeMB: Math.round((await fileSize(targetPath)) / (1024 * 1024)),
    createdAt: new Date().toISOString(),
    hypervisorCompat,
    validated: validation.valid,
    validationErrors: validation.valid ? undefined : [...validation.errors, ...validation.warnings],
  };
}

export async function deleteImageCockpit(imagePath: string): Promise<void> {
  const name = basename(imagePath);
  if (imagePath !== `${KATA_IMAGE_DIR}/${name}` || !/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error(`Refusing to delete ${imagePath}`);
  }
  await run(["rm", "-f", "--", imagePath], "require");
}

// ─── QCrows archives ──────────────────────────────────────────────────────

async function listMembers(archive: string): Promise<string[]> {
  return (await run(["tar", "-tf", archive])).split("\n").filter(Boolean);
}

/** Finds a member by its path relative to the archive root ("x" or "./x"). */
const member = (members: string[], rel: string) => members.find((m) => m === rel || m === `./${rel}`);

async function readMember(archive: string, members: string[], rel: string): Promise<string | null> {
  const name = member(members, rel);
  return name ? run(["tar", "-xOf", archive, name]) : null;
}

async function readQCrows(archive: string, importedAt: string): Promise<QCrowsImage> {
  const members = await listMembers(archive);
  const metaText = await readMember(archive, members, "metadata.toml");
  if (!metaText) throw new Error(`${basename(archive)} has no metadata.toml`);
  const metadata = metadataFromToml(metaText);
  const [menuText, buildText, configText, bootText] = await Promise.all([
    readMember(archive, members, "menu.toml"),
    readMember(archive, members, "build.toml"),
    readMember(archive, members, metadata.kernelConfigPath || "kernel/config"),
    metadata.bootParamsIncluded ? readMember(archive, members, metadata.bootParamsPath) : Promise.resolve(null),
  ]);
  const kernelConfig = configText ? kernelConfigSummary(configText) : undefined;
  metadata.kernelConfigValid = !!kernelConfig && Object.values(kernelConfig.requiredOptions).every(Boolean);
  const menu = menuText
    ? menuFromToml(menuText)
    : { label: metadata.name, category: "custom" as const, icon: "box", priority: 0, initSystem: "", packageCount: 0, shell: "", workloads: [], environments: [] };

  return {
    id: basename(archive),
    filename: archive,
    metadata,
    menu,
    build: buildText ? buildFromToml(buildText) : undefined,
    kernelConfig,
    bootParams: bootText ? { params: bootParamsFromText(bootText), source: "bundled" } : undefined,
    hashVerified: null,
    importedAt,
  };
}

/** Archives kept in the QCrows library (copied there on import). */
export async function listQCrowsImagesCockpit(): Promise<QCrowsImage[]> {
  const out = await run(["find", QCROWS_LIBRARY, "-maxdepth", "1", "-type", "f", "-name", "*.qcrows*", "-printf", "%p\\t%T@\\n"])
    .catch(() => ""); // library not created yet
  const entries = out.split("\n").filter(Boolean).map((line) => line.split("\t"));
  const results = await Promise.allSettled(
    entries.map(([path, mtime]) => readQCrows(path, new Date(Number(mtime) * 1000).toISOString()))
  );
  return results
    .filter((r): r is PromiseFulfilledResult<QCrowsImage> => r.status === "fulfilled")
    .map((r) => r.value)
    .sort((a, b) => a.menu.priority - b.menu.priority);
}

export async function deleteQCrowsArchiveCockpit(archive: string): Promise<void> {
  const name = basename(archive);
  if (archive !== `${QCROWS_LIBRARY}/${name}` || !/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error(`Refusing to delete ${archive}`);
  }
  await run(["rm", "-f", "--", archive], "require");
}

export interface QCrowsInspection {
  image: QCrowsImage;
  verifyPassed: boolean;
  verifyOutput: string[];
  hostArch: string;
  rootfsChecks: ImageCheck[];   // init, kata-agent, ... from the archive's rootfs
  profiles: string[];           // listed hypervisors with a profile on this host
}

/** Arch names as metadata.toml and uname -m spell them. */
const ARCH_ALIASES: Record<string, string> = { amd64: "x86_64", arm64: "aarch64" };
const normArch = (a: string) => ARCH_ALIASES[a] ?? a;

/**
 * Pre-import checks from the spec (§3.3): qcrows-verify (hashes, metadata,
 * kernel), architecture against the host, init and kata-agent in the rootfs,
 * and which listed hypervisors have a profile here.
 */
export async function inspectQCrowsCockpit(archive: string): Promise<QCrowsInspection> {
  const verify = await runCapture(["qcrows-verify", archive], "try");
  const image = await readQCrows(archive, new Date().toISOString());
  image.hashVerified = verify.ok;
  const meta = image.metadata;

  const [hostArch, rootfsChecksResult, profiles] = await Promise.all([
    run(["uname", "-m"]).then((t) => t.trim()),
    archiveRootfsChecks(archive, meta.rootfsPath),
    Promise.all(
      RUNTIME_PROFILES.filter((p) => meta.hypervisors.includes(p.hypervisor)).map(async (p) =>
        (await readProfile(p.file)) ? p.hypervisor : null
      )
    ).then((found) => found.filter((h): h is string => h !== null)),
  ]);

  return {
    image,
    verifyPassed: verify.ok,
    verifyOutput: plain(verify.output).split("\n").map((l) => l.trimEnd()).filter(Boolean),
    hostArch,
    rootfsChecks: rootfsChecksResult,
    profiles,
  };
}

/** True when the archive's arch can run here. */
export function archMatches(imageArch: string, hostArch: string): boolean {
  return !imageArch || normArch(imageArch) === normArch(hostArch);
}

/**
 * Lists the rootfs inside a staged archive. Only archives in a staging
 * directory are unpacked (into that directory); library archives were
 * checked when they were imported.
 */
async function archiveRootfsChecks(archive: string, rootfsPath: string): Promise<ImageCheck[]> {
  const dir = archive.slice(0, archive.lastIndexOf("/"));
  if (!STAGING_PATTERN.test(dir) || !rootfsPath) return [];
  assertMemberPath(rootfsPath);
  const members = await listMembers(archive);
  const name = member(members, rootfsPath);
  if (!name) return [{ id: "vr-001", status: "fail", detail: `${rootfsPath} is not in the archive` }];
  const inspectDir = `${dir}/inspect`;
  await run(["mkdir", "-p", inspectDir], "require");
  await run(["tar", "-xf", archive, "-C", inspectDir, "--no-same-owner", name], "require");
  const listing = await run(["tar", "-tvf", `${inspectDir}/${name}`]).then(parseTarVerbose, () => null);
  await run(["rm", "-rf", "--one-file-system", "--", inspectDir], "require");
  return rootfsChecks(listing);
}

export interface QCrowsImportResult {
  kernelPath: string | null;
  kernelConfigPath: string | null;
  rootfsPath: string;
  initrdPath: string | null;
  bootParamsAppended: boolean;
  configsUpdated: string[];
  libraryPath: string;
  notes: string[];
}

/**
 * Registers a staged, verified archive: extracts it beside the upload,
 * installs kernel, kernel config, rootfs and initrd into the Kata image
 * directory, points each listed hypervisor's configuration at them, appends
 * boot-params.conf to kernel_params, and keeps the archive in the library.
 */
export async function importQCrowsArchiveCockpit(staged: StagedFile, metadata: QCrowsMetadata): Promise<QCrowsImportResult> {
  if (!STAGING_PATTERN.test(staged.dir)) throw new Error(`Not a staging directory: ${staged.dir}`);
  const names = installNames(metadata);
  const tree = `${staged.dir}/tree`;
  await run(["mkdir", "-p", tree], "require");
  await run(["tar", "-xf", staged.path, "-C", tree, "--no-same-owner", "--no-same-permissions"], "require");

  const install = async (rel: string, target: string) => {
    assertMemberPath(rel);
    await run(["install", "-D", "-m", "0644", "-T", `${tree}/${rel}`, `${KATA_IMAGE_DIR}/${target}`], "require");
    return `${KATA_IMAGE_DIR}/${target}`;
  };

  const kernelPath = metadata.kernelIncluded && metadata.kernelPath ? await install(metadata.kernelPath, names.kernel) : null;
  const kernelConfigPath = kernelPath && metadata.kernelConfigPath
    ? await install(metadata.kernelConfigPath, names.kernelConfig)
    : null;
  const rootfsPath = await install(metadata.rootfsPath, names.rootfs);
  const initrdPath = metadata.initrdIncluded && metadata.initrdPath ? await install(metadata.initrdPath, names.initrd) : null;

  let bootParams: string[] = [];
  if (metadata.bootParamsIncluded && metadata.bootParamsPath) {
    assertMemberPath(metadata.bootParamsPath);
    bootParams = bootParamsFromText((await readFile(`${tree}/${metadata.bootParamsPath}`, "require")) ?? "");
  }

  const profiles = RUNTIME_PROFILES.filter((p) => metadata.hypervisors.includes(p.hypervisor));
  const updated = await Promise.all(
    profiles.map(async ({ file }) => {
      const found = await readProfile(file);
      if (!found) return null; // hypervisor not installed
      const configPath = found.path;
      let changed = false;
      await modifyRuntimeConfigCockpit(configPath, (old) => {
        if (!old) return null; // hypervisor not installed: leave the file absent
        let text = old;
        if (kernelPath) text = text.replace(/^(\s*kernel\s*=\s*)"[^"]*"/m, `$1"${kernelPath}"`);
        // `image` takes a raw disk image, never a rootfs tarball: only an
        // initrd from the archive is wired in.
        if (initrdPath) text = text.replace(/^(\s*initrd\s*=\s*)"[^"]*"/m, `$1"${initrdPath}"`);
        if (bootParams.length) text = appendKernelParams(text, bootParams) ?? text;
        changed = text !== old;
        return text;
      });
      return changed ? configPath : null;
    })
  );
  const configsUpdated = updated.filter((p): p is string => p !== null);

  const libraryPath = `${QCROWS_LIBRARY}/${safeName(staged.name)}`;
  await run(["install", "-D", "-m", "0644", "-T", staged.path, libraryPath], "require");
  await discardStagingCockpit(staged.dir).catch(() => undefined);

  return {
    kernelPath,
    kernelConfigPath,
    rootfsPath,
    initrdPath,
    bootParamsAppended: bootParams.length > 0 && configsUpdated.length > 0,
    configsUpdated,
    libraryPath,
    notes: initrdPath
      ? []
      : ["The archive has no initrd, so the guest image setting was left alone: build one with Kernel → Regen Initrd (qcrows-initrd-regen, in place), then import the archive again."],
  };
}

// ─── Initrd regeneration ──────────────────────────────────────────────────

export async function regenInitrdCockpit(image: QCrowsImage, config: Partial<InitrdRegenConfig>): Promise<InitrdRegenResult> {
  const flags: Array<[string, string | boolean | undefined]> = [
    ["--vmm", config.vmm],
    ["--format", config.format],
    ["--init-style", config.initStyle],
    ["--agent", config.agentPath || undefined],
    ["--in-place", config.inPlace],
    ["--extra-modules", config.extraModules?.length ? config.extraModules.join(",") : undefined],
    ["--exclude-modules", config.excludeModules?.length ? config.excludeModules.join(",") : undefined],
    ["--no-strip-locales", config.stripLocales === false],
    ["--no-strip-docs", config.stripDocs === false],
    ["--no-strip-man", config.stripMan === false],
  ];
  const args = flags.flatMap(([flag, value]) =>
    value === undefined || value === false ? [] : value === true ? [flag] : [flag, value]
  );

  const { ok, output } = await runCapture(["qcrows-initrd-regen", ...args, image.filename]);
  const text = plain(output);
  const lines = text.split("\n");
  return {
    success: ok,
    output: field(text, "Output") ?? (config.inPlace ? image.filename : ""),
    sizeMB: parseInt(field(text, "Size") ?? "0", 10) || 0,
    vmm: field(text, "VMM") ?? config.vmm ?? "",
    format: field(text, "Format") ?? config.format ?? "",
    initStyle: field(text, "Init style") ?? config.initStyle ?? "",
    kernelVersion: field(text, "Kernel") ?? image.metadata.kernelVersion,
    moduleCount: parseInt(field(text, "Modules") ?? "0", 10) || 0,
    messages: lines.filter((l) => l.includes("[initrd-regen]") || l.includes("PASS")),
    errors: ok ? [] : lines.filter((l) => /ERROR|FAIL/.test(l)).concat(lines.length ? [] : ["qcrows-initrd-regen failed"]),
  };
}

// ─── Export (qcow2 / ISO / PXE) ───────────────────────────────────────────

export async function exportQCrowsCockpit(image: QCrowsImage, config: ExportConfig): Promise<ExportResult> {
  const started = Date.now();
  const flags: Array<[string, string | boolean | undefined]> = [
    ["--format", config.format],
    ["--output", config.outputPath || undefined],
    ["--disk-size", config.diskSize || undefined],
    ["--efi", config.efi],
    ["--boot-label", config.bootLabel || undefined],
    ["--root-label", config.rootLabel || undefined],
    ["--server-ip", config.format === "pxe" ? config.serverIP || undefined : undefined],
    ["--append-cmdline", config.appendCmdline || undefined],
  ];
  const args = flags.flatMap(([flag, value]) =>
    value === undefined || value === false ? [] : value === true ? [flag] : [flag, value]
  );

  const { ok, output } = await runCapture(["qcrows-export", ...args, image.filename]);
  const text = plain(output);
  const lines = text.split("\n");
  return {
    success: ok,
    format: config.format,
    outputPath: field(text, "Output") ?? field(text, "Image Dir") ?? config.outputPath,
    sizeMB: parseInt(field(text, "Size") ?? "0", 10) || 0,
    duration: Math.round((Date.now() - started) / 1000),
    messages: lines.filter((l) => l.includes("[qcrows-export]") || l.includes("PASS")),
    errors: ok ? [] : lines.filter((l) => /ERROR|FAIL|rror:/.test(l)),
  };
}

// ─── PXE ──────────────────────────────────────────────────────────────────

export async function checkPXEStatusCockpit(): Promise<PXEStatus> {
  const [dnsmasq, tftpDir, entries] = await Promise.allSettled([
    run(["systemctl", "is-active", "dnsmasq"]),
    run(["test", "-d", "/srv/tftp"]),
    run(["find", "/srv/tftp/pxelinux.cfg", "-maxdepth", "1", "-type", "f", "-printf", "%f\\n"]),
  ]);
  return {
    dnsmasqRunning: dnsmasq.status === "fulfilled" && dnsmasq.value.trim() === "active",
    tftpDirExists: tftpDir.status === "fulfilled",
    existingEntries: entries.status === "fulfilled" ? entries.value.split("\n").filter(Boolean) : [],
  };
}

/** PXE push = `qcrows-export --format pxe` into the TFTP root. */
export async function pushViaPXECockpit(image: QCrowsImage, config: PXEConfig): Promise<PXEPushResult> {
  const range = [config.rangeStart, config.rangeEnd, config.subnetMask].every(Boolean)
    ? `${config.rangeStart},${config.rangeEnd},${config.subnetMask}`
    : undefined;
  const flags: Array<[string, string | boolean | undefined]> = [
    ["--format", "pxe"],
    ["--output", config.tftpDir],
    ["--server-ip", config.serverIP || undefined],
    ["--pxe-label", config.label || undefined],
    ["--no-default", !config.defaultBoot],
    ["--append-cmdline", config.appendCmdline || undefined],
    ["--dhcp-range", range],
    ["--gateway", range ? config.gateway || undefined : undefined],
    ["--dns", range ? config.dns || undefined : undefined],
  ];
  const args = flags.flatMap(([flag, value]) =>
    value === undefined || value === false ? [] : value === true ? [flag] : [flag, value]
  );

  const { ok, output } = await runCapture(["qcrows-export", ...args, image.filename]);
  const text = plain(output);
  const lines = text.split("\n");
  return {
    success: ok,
    tftpDir: config.tftpDir,
    pxeConfigPath: field(text, "PXE Config") ?? "",
    kernelDest: field(text, "Kernel") ?? "",
    initrdDest: field(text, "Initrd") ?? null,
    rootfsDest: field(text, "Rootfs") ?? null,
    messages: lines.filter((l) => l.includes("[qcrows-export]")),
    errors: ok ? [] : lines.filter((l) => /ERROR|rror:|WARN/.test(l)),
  };
}
