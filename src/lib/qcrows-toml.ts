/**
 * Reader for the TOML subset used by QCrows archives (qcrows-spec.md §2.3):
 * [section] / [ dotted.section ] / [ "quoted" ] headers, key = value lines,
 * basic strings, integers, floats, booleans and single-line arrays.
 * Inline tables and multi-line values are not part of the format.
 *
 * Pure functions, no host access: the backend reads the archive members and
 * hands their text to these helpers.
 */

import type {
  QCrowsBuildInfo,
  QCrowsKernelConfig,
  QCrowsMenuEntry,
  QCrowsMetadata,
} from "./kata-types";
import { KATA_RECOMMENDED_KERNEL_OPTIONS, KATA_REQUIRED_KERNEL_OPTIONS } from "./kata-types";

export type TomlValue = string | number | boolean | TomlValue[];
export type TomlDoc = Record<string, Record<string, TomlValue>>;

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\" };

/** Drops a trailing # comment that is not inside a string. */
function stripComment(line: string): string {
  let inString = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "\\" && inString) {
      i += 1;
    } else if (ch === '"') {
      inString = !inString;
    } else if (ch === "#" && !inString) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseString(raw: string): string {
  return raw.slice(1, -1).replace(/\\(.)/g, (_m, c: string) => ESCAPES[c] ?? c);
}

/** Splits an array body on commas that are outside strings. */
function splitArray(body: string): string[] {
  const parts: string[] = [];
  let current = "";
  let inString = false;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === "\\" && inString) {
      current += ch + (body[i + 1] ?? "");
      i += 1;
    } else if (ch === '"') {
      inString = !inString;
      current += ch;
    } else if (ch === "," && !inString) {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function parseValue(raw: string): TomlValue {
  const v = raw.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) return parseString(v);
  if (v.startsWith("[") && v.endsWith("]")) return splitArray(v.slice(1, -1)).map(parseValue);
  if (v === "true" || v === "false") return v === "true";
  if (/^[+-]?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

/** Normalises "[ image.compatibility ]" and '[ "suitable-for" ]' to a key. */
function sectionName(header: string): string {
  return header
    .slice(1, -1)
    .split(".")
    .map((part) => part.trim().replace(/^"(.*)"$/, "$1"))
    .join(".");
}

export function parseToml(text: string): TomlDoc {
  const doc: TomlDoc = { "": {} };
  let section = "";
  text.split(/\r?\n/).forEach((rawLine) => {
    const line = stripComment(rawLine).trim();
    if (!line) return;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = sectionName(line);
      doc[section] = doc[section] ?? {};
      return;
    }
    const eq = line.indexOf("=");
    if (eq <= 0) return;
    const key = line.slice(0, eq).trim().replace(/^"(.*)"$/, "$1");
    doc[section][key] = parseValue(line.slice(eq + 1));
  });
  return doc;
}

// ─── Typed accessors ──────────────────────────────────────────────────────

function get(doc: TomlDoc, section: string, key: string): TomlValue | undefined {
  return doc[section]?.[key];
}

function str(doc: TomlDoc, section: string, key: string, fallback = ""): string {
  const v = get(doc, section, key);
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : fallback;
}

function num(doc: TomlDoc, section: string, key: string): number {
  const v = get(doc, section, key);
  return typeof v === "number" ? v : 0;
}

function bool(doc: TomlDoc, section: string, key: string): boolean {
  return get(doc, section, key) === true;
}

function strList(doc: TomlDoc, section: string, key: string): string[] {
  const v = get(doc, section, key);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

const KERNEL_FORMATS = new Set(["vmlinuz", "vmlinux"]);
const MENU_CATEGORIES = new Set(["minimal", "server", "development", "embedded", "hardened", "custom"]);

/** metadata.toml text → QCrowsMetadata. Missing optional fields stay empty or 0. */
export function metadataFromToml(text: string): QCrowsMetadata {
  const doc = parseToml(text);
  const kernelPath = str(doc, "kernel", "path");
  const declaredFormat = str(doc, "kernel", "format");
  const kernelFormat = (KERNEL_FORMATS.has(declaredFormat)
    ? declaredFormat
    : kernelPath.endsWith("vmlinux") ? "vmlinux" : "vmlinuz") as QCrowsMetadata["kernelFormat"];
  const bootParamsIncluded = bool(doc, "boot_params", "included");

  return {
    formatVersion: str(doc, "qcrows", "format_version"),
    name: str(doc, "image", "name"),
    version: str(doc, "image", "version"),
    description: str(doc, "image", "description"),
    arch: str(doc, "image", "arch"),
    os: str(doc, "image", "os"),
    createdAt: str(doc, "image", "created_at"),
    hypervisors: strList(doc, "image.compatibility", "hypervisors"),
    kataRuntimeMin: str(doc, "image.compatibility", "kata_runtime_min"),
    minVcpus: num(doc, "image.resources", "min_vcpus"),
    minMemoryMB: num(doc, "image.resources", "min_memory_mb"),
    recommendedVcpus: num(doc, "image.resources", "recommended_vcpus"),
    recommendedMemoryMB: num(doc, "image.resources", "recommended_memory_mb"),
    kernelVersion: str(doc, "kernel", "version"),
    kernelIncluded: bool(doc, "kernel", "included"),
    kernelPath,
    kernelFormat,
    kernelConfigPath: str(doc, "kernel", "config_path", "kernel/config"),
    kernelSizeMB: num(doc, "kernel", "size_mb"),
    kernelConfigValid: false,
    initrdIncluded: bool(doc, "initrd", "included"),
    initrdType: str(doc, "initrd", "type"),
    initrdPath: str(doc, "initrd", "path"),
    rootfsType: str(doc, "rootfs", "type"),
    rootfsPath: str(doc, "rootfs", "path"),
    rootfsSizeMB: num(doc, "rootfs", "size_mb"),
    agentName: str(doc, "agent", "name"),
    agentVersion: str(doc, "agent", "version"),
    bootParamsIncluded,
    bootParamsPath: bootParamsIncluded ? str(doc, "boot_params", "path", "boot-params.conf") : "",
  };
}

/**
 * Tag lists live in [ menu.tags.suitable-for ]; qcrows-pack and the spec
 * example write it as [ menu.tags ] followed by [ "suitable-for" ], which
 * TOML reads as a top-level table, so both are accepted.
 */
function tagList(doc: TomlDoc, key: string): string[] {
  const nested = strList(doc, "menu.tags.suitable-for", key);
  return nested.length ? nested : strList(doc, "suitable-for", key);
}

/** menu.toml text → QCrowsMenuEntry. */
export function menuFromToml(text: string): QCrowsMenuEntry {
  const doc = parseToml(text);
  const category = str(doc, "menu", "category", "custom");
  return {
    label: str(doc, "menu", "label"),
    category: (MENU_CATEGORIES.has(category) ? category : "custom") as QCrowsMenuEntry["category"],
    icon: str(doc, "menu", "icon", "box"),
    priority: num(doc, "menu", "priority"),
    initSystem: str(doc, "menu.details", "init_system"),
    packageCount: num(doc, "menu.details", "package_count"),
    shell: str(doc, "menu.details", "shell"),
    workloads: tagList(doc, "workloads"),
    environments: tagList(doc, "environments"),
  };
}

/** build.toml text → QCrowsBuildInfo, or undefined without a [build] section. */
export function buildFromToml(text: string): QCrowsBuildInfo | undefined {
  const doc = parseToml(text);
  if (!doc.build) return undefined;
  return {
    system: str(doc, "build", "system"),
    timestamp: str(doc, "build", "timestamp"),
    hostArch: str(doc, "build", "host_arch"),
    targetArch: str(doc, "build", "target_arch"),
    reproducible: bool(doc, "build.reproducibility", "reproducible"),
    buildId: str(doc, "build.reproducibility", "build_id"),
    kernelCompiler: str(doc, "build.options", "kernel_compiler") || undefined,
    kernelDefconfig: str(doc, "build.options", "defconfig") || undefined,
  };
}

/** Kernel .config text → which required/recommended Kata options are set (y or m). */
export function kernelConfigSummary(text: string): QCrowsKernelConfig {
  const settings = new Map<string, string>();
  text.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^(CONFIG_[A-Z0-9_]+)=(.*)$/);
    if (m) settings.set(m[1], m[2]);
  });
  const enabled = (opt: string) => settings.get(opt) === "y" || settings.get(opt) === "m";
  const check = (opts: Record<string, string>) =>
    Object.fromEntries(Object.keys(opts).map((opt) => [opt, enabled(opt)]));
  const values = [...settings.values()];
  return {
    requiredOptions: check(KATA_REQUIRED_KERNEL_OPTIONS),
    optionalOptions: check(KATA_RECOMMENDED_KERNEL_OPTIONS),
    totalOptions: settings.size,
    moduleCount: values.filter((v) => v === "m").length,
    builtInCount: values.filter((v) => v === "y").length,
  };
}

/** boot-params.conf text → parameters, one per non-comment line. */
export function bootParamsFromText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, "").trim())
    .filter(Boolean)
    .flatMap((line) => line.split(/\s+/));
}

/**
 * Appends parameters to kernel_params in the [hypervisor.*] section of a
 * Kata configuration.toml, skipping ones already present. Returns the new
 * text, or null when the file has no kernel_params line to extend.
 */
export function appendKernelParams(configText: string, params: string[]): string | null {
  const re = /^(\s*kernel_params\s*=\s*")([^"]*)(".*)$/m;
  const m = configText.match(re);
  if (!m) return null;
  const existing = m[2].split(/\s+/).filter(Boolean);
  const added = params.filter((p) => !existing.includes(p));
  const merged = [...existing, ...added].join(" ").replace(/["\\]/g, "");
  return configText.replace(re, `$1${merged}$3`);
}

// ─── Install names ────────────────────────────────────────────────────────

/** Reduces a name to [A-Za-z0-9._-], without a leading dot. */
export function safeFileName(name: string): string {
  const base = name.split("/").pop() ?? name;
  return base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "") || "image";
}

const ROOTFS_EXT: Record<string, string> = { "tar-gzip": ".tar.gz", "tar-xz": ".tar.xz", "tar-zst": ".tar.zst" };

/**
 * File names an imported archive's parts get in the Kata image directory.
 * Used by the import and by the screens that show where things went.
 */
export function installNames(meta: QCrowsMetadata): { kernel: string; kernelConfig: string; rootfs: string; initrd: string } {
  const slug = safeFileName(meta.name || "qcrows-image");
  const kver = safeFileName(meta.kernelVersion || "unknown");
  return {
    kernel: `${meta.kernelFormat === "vmlinux" ? "vmlinux" : "vmlinuz"}-${kver}-${slug}.container`,
    kernelConfig: `config-${kver}-${slug}.container`,
    rootfs: `kata-${slug}-rootfs${ROOTFS_EXT[meta.rootfsType] ?? ".tar.gz"}`,
    initrd: `kata-${slug}-initrd.img`,
  };
}
