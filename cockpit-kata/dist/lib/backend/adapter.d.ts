/**
 * Backend adapter — auto-detects cockpit availability and routes API calls
 * to either the real cockpit backend or the mock data layer.
 *
 * UI components import from this module only — they never import
 * cockpit-api.ts or kata-mock.ts directly.
 */
import type { Sandbox, SandboxMetrics, ImportedImage, RuntimeConfig, QCrowsMetadata, PXEConfig, PXEPushResult, PXEStatus, InitrdRegenConfig, InitrdRegenResult, ExportConfig, ExportResult } from "@/lib/kata-mock";
import { watchRuntimeConfig } from "./cockpit-api";
export type BackendMode = "cockpit" | "mock";
export declare function getBackendMode(): BackendMode;
export declare function isCockpitMode(): boolean;
export declare function fetchSandboxes(): Promise<Sandbox[]>;
export declare function fetchSandboxById(id: string): Promise<Sandbox | undefined>;
export declare function fetchImportedImages(): Promise<ImportedImage[]>;
export declare function fetchRuntimeConfigs(): Promise<RuntimeConfig[]>;
export declare function fetchSandboxMetrics(sandboxId: string): Promise<SandboxMetrics | undefined>;
export declare function validateImage(file: File, type: "rootfs" | "initrd"): Promise<{
    valid: boolean;
    errors: string[];
    warnings: string[];
}>;
export declare function importImageAction(name: string, type: "rootfs" | "initrd", file: File, hypervisorCompat: string[]): Promise<ImportedImage>;
export interface QCrowsImportResult {
    kernelPath: string;
    kernelConfigPath: string;
    rootfsPath: string;
    initrdPath: string | null;
    bootParamsAppended: boolean;
    configUpdated: string | null;
}
export declare function importQCrowsImage(metadata: QCrowsMetadata, stagingDir: string): Promise<QCrowsImportResult>;
export declare function saveRuntimeConfig(configPath: string, newContent: string): Promise<void>;
export declare function modifyRuntimeConfig(configPath: string, modifier: (oldContent: string | null) => string | null): Promise<void>;
export { watchRuntimeConfig };
export declare function runHostCheck(): Promise<{
    canRun: boolean;
    messages: string[];
}>;
export type { PXEStatus } from "@/lib/kata-mock";
export declare function checkPXEStatus(): Promise<PXEStatus>;
export declare function pushViaPXE(image: import("@/lib/kata-mock").QCrowsImage, config: PXEConfig): Promise<PXEPushResult>;
export declare function regenInitrd(image: import("@/lib/kata-mock").QCrowsImage, config: Partial<InitrdRegenConfig>): Promise<InitrdRegenResult>;
export declare function exportQCrowsImage(image: import("@/lib/kata-mock").QCrowsImage, config: ExportConfig): Promise<ExportResult>;
//# sourceMappingURL=adapter.d.ts.map