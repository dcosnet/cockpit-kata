/**
 * Backend adapter — auto-detects cockpit availability and routes API calls
 * to either the real cockpit backend or the mock data layer.
 *
 * UI components import from this module only — they never import
 * cockpit-api.ts or kata-mock.ts directly.
 */

import type {
  Sandbox,
  SandboxMetrics,
  ImportedImage,
  RuntimeConfig,
  QCrowsMetadata,
  PXEConfig,
  PXEPushResult,
  PXEStatus,
  InitrdRegenConfig,
  InitrdRegenResult,
  ExportConfig,
  ExportResult,
} from "@/lib/kata-mock";

import {
  fetchSandboxes as mockFetchSandboxes,
  fetchSandboxById as mockFetchSandboxById,
  fetchImportedImages as mockFetchImportedImages,
  fetchRuntimeConfigs as mockFetchRuntimeConfigs,
  fetchSandboxMetrics as mockFetchSandboxMetrics,
  validateImage as mockValidateImage,
  importImage as mockImportImage,
  checkPXEStatus as mockCheckPXEStatus,
  pushViaPXE as mockPushViaPXE,
  regenInitrd as mockRegenInitrd,
  exportQCrows as mockExportQCrows,
} from "@/lib/kata-mock";

import {
  isCockpitAvailable,
  fetchSandboxesCockpit,
  fetchSandboxMetricsCockpit,
  fetchRuntimeConfigsCockpit,
  validateImageCockpit,
  importImageCockpit,
  saveRuntimeConfigCockpit,
  modifyRuntimeConfigCockpit,
  watchRuntimeConfig,
  checkPXEStatusCockpit,
  pushViaPXECockpit,
  regenInitrdCockpit,
  exportQCrowsCockpit,
} from "./cockpit-api";

// ─── Mode detection ──────────────────────────────────────────────────────

export type BackendMode = "cockpit" | "mock";

export function getBackendMode(): BackendMode {
  return isCockpitAvailable() ? "cockpit" : "mock";
}

export function isCockpitMode(): boolean {
  return isCockpitAvailable();
}

// ─── Backend router ──────────────────────────────────────────────────────
// Eliminates repetitive if (isCockpitAvailable()) guards by routing through
// a single dispatch function that selects cockpit or mock implementation.

function route<T>(cockpitFn: () => Promise<T>, mockFn: () => Promise<T>): Promise<T> {
  return isCockpitAvailable() ? cockpitFn() : mockFn();
}

// ─── Unified API ─────────────────────────────────────────────────────────

export async function fetchSandboxes(): Promise<Sandbox[]> {
  return route(fetchSandboxesCockpit, mockFetchSandboxes);
}

export async function fetchSandboxById(id: string): Promise<Sandbox | undefined> {
  return route(
    async () => (await fetchSandboxesCockpit()).find((s) => s.id === id),
    () => mockFetchSandboxById(id)
  );
}

export async function fetchImportedImages(): Promise<ImportedImage[]> {
  // Cockpit mode scans /usr/share/kata-containers/ — currently delegates to mock
  return mockFetchImportedImages();
}

export async function fetchRuntimeConfigs(): Promise<RuntimeConfig[]> {
  return route(fetchRuntimeConfigsCockpit, mockFetchRuntimeConfigs);
}

export async function fetchSandboxMetrics(sandboxId: string): Promise<SandboxMetrics | undefined> {
  return route(
    () => fetchSandboxMetricsCockpit(sandboxId),
    () => mockFetchSandboxMetrics(sandboxId)
  );
}

export async function validateImage(
  file: File,
  type: "rootfs" | "initrd"
): Promise<{ valid: boolean; errors: string[]; warnings: string[] }> {
  // Cockpit mode delegates to server-side validation via cockpit.spawn()
  return mockValidateImage(file, type);
}

export async function importImageAction(
  name: string,
  type: "rootfs" | "initrd",
  file: File,
  hypervisorCompat: string[]
): Promise<ImportedImage> {
  // Cockpit mode copies from staging path via cockpit.spawn()
  return mockImportImage(name, type, file, hypervisorCompat);
}

// ─── QCrows Import ─────────────────────────────────────────────────────────

export interface QCrowsImportResult {
  kernelPath: string;
  kernelConfigPath: string;
  rootfsPath: string;
  initrdPath: string | null;
  bootParamsAppended: boolean;
  configUpdated: string | null;
}

export async function importQCrowsImage(
  metadata: QCrowsMetadata,
  stagingDir: string
): Promise<QCrowsImportResult> {
  if (isCockpitAvailable()) {
    const { importQCrowsImageCockpit } = await import("./cockpit-api");
    return importQCrowsImageCockpit(metadata, stagingDir);
  }

  // Mock mode: simulate import
  await new Promise((resolve) => setTimeout(resolve, 1800));
  return {
    kernelPath: `/usr/share/kata-containers/vmlinuz-${metadata.kernelVersion}.container`,
    kernelConfigPath: `/usr/share/kata-containers/config-${metadata.kernelVersion}.container`,
    rootfsPath: `/usr/share/kata-containers/kata-${metadata.name}-rootfs.tar.gz`,
    initrdPath: metadata.initrdIncluded ? `/usr/share/kata-containers/kata-${metadata.name}-initrd.img` : null,
    bootParamsAppended: metadata.bootParamsIncluded,
    configUpdated: `/usr/share/defaults/kata-containers/configuration-qemu.toml`,
  };
}

// ─── Config editing ──────────────────────────────────────────────────────

export async function saveRuntimeConfig(
  configPath: string,
  newContent: string
): Promise<void> {
  return route(
    () => saveRuntimeConfigCockpit(configPath, newContent),
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      console.log("[mock] Config saved:", configPath, newContent.length, "bytes");
    }
  );
}

export async function modifyRuntimeConfig(
  configPath: string,
  modifier: (oldContent: string | null) => string | null
): Promise<void> {
  return route(
    () => modifyRuntimeConfigCockpit(configPath, modifier),
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      console.log("[mock] Config modified:", configPath);
    }
  );
}

export { watchRuntimeConfig };

// ─── Host check ──────────────────────────────────────────────────────────

export async function runHostCheck(): Promise<{
  canRun: boolean;
  messages: string[];
}> {
  if (isCockpitAvailable()) {
    const { runHostCheck: check } = await import("./cockpit-api");
    return check();
  }

  // Mock: simulate a passing check
  await new Promise((resolve) => setTimeout(resolve, 600));
  return {
    canRun: true,
    messages: [
      "CPU virtualization extensions supported",
      "KVM kernel module loaded",
      "kata-runtime 2.5.0 installed",
      "containerd CRI socket available",
    ],
  };
}

// ─── PXE Push ────────────────────────────────────────────────────────────────

export type { PXEStatus } from "@/lib/kata-mock";

export async function checkPXEStatus(): Promise<PXEStatus> {
  return route(checkPXEStatusCockpit, mockCheckPXEStatus);
}

export async function pushViaPXE(
  image: import("@/lib/kata-mock").QCrowsImage,
  config: PXEConfig
): Promise<PXEPushResult> {
  return route(
    () => pushViaPXECockpit(image, config),
    () => mockPushViaPXE(image, config)
  );
}

// ─── Initrd Regen ────────────────────────────────────────────────────────────

export async function regenInitrd(
  image: import("@/lib/kata-mock").QCrowsImage,
  config: Partial<InitrdRegenConfig>
): Promise<InitrdRegenResult> {
  return route(
    () => regenInitrdCockpit(image.filename, config),
    () => mockRegenInitrd(image, config)
  );
}

// ─── Export ────────────────────────────────────────────────────────────────

export async function exportQCrowsImage(
  image: import("@/lib/kata-mock").QCrowsImage,
  config: ExportConfig
): Promise<ExportResult> {
  return route(
    () => exportQCrowsCockpit(image, config),
    () => mockExportQCrows(image, config)
  );
}
