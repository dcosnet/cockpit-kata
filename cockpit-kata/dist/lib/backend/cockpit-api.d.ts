/**
 * Cockpit API adapter — real backend for production Cockpit deployment
 *
 * Uses cockpit.spawn() for CLI commands, cockpit.http() for kata-monitor,
 * and cockpit.file() for configuration.toml access.
 *
 * All functions return the same TypeScript types as the mock layer,
 * so the UI components don't need to know which backend is active.
 */
import type { Sandbox, SandboxMetrics, ImportedImage, RuntimeConfig, QCrowsMetadata, QCrowsImage, PXEConfig, PXEPushResult, PXEStatus, InitrdRegenConfig, InitrdRegenResult, ExportConfig, ExportResult } from "@/lib/kata-mock";
declare global {
    interface Window {
        cockpit?: typeof import("cockpit");
    }
}
export declare function isCockpitAvailable(): boolean;
export declare function fetchSandboxesCockpit(): Promise<Sandbox[]>;
export declare function fetchSandboxMetricsCockpit(sandboxId: string): Promise<SandboxMetrics | undefined>;
export declare function fetchRuntimeConfigsCockpit(): Promise<RuntimeConfig[]>;
export declare function saveRuntimeConfigCockpit(configPath: string, newContent: string): Promise<void>;
export declare function modifyRuntimeConfigCockpit(configPath: string, modifier: (oldContent: string | null) => string | null): Promise<void>;
export declare function watchRuntimeConfig(configPath: string, callback: (content: string | null) => void): () => void;
export declare function validateImageCockpit(filePath: string, type: "rootfs" | "initrd"): Promise<{
    valid: boolean;
    errors: string[];
    warnings: string[];
}>;
export declare function importImageCockpit(sourcePath: string, name: string, type: "rootfs" | "initrd", hypervisorCompat: string[], targetDir?: string): Promise<ImportedImage>;
export declare function deleteImageCockpit(imagePath: string): Promise<void>;
export declare function runHostCheck(): Promise<{
    canRun: boolean;
    messages: string[];
}>;
export interface QCrowsImportResult {
    kernelPath: string;
    kernelConfigPath: string;
    rootfsPath: string;
    initrdPath: string | null;
    bootParamsAppended: boolean;
    configUpdated: string | null;
}
export declare function importQCrowsImageCockpit(metadata: QCrowsMetadata, stagingDir: string): Promise<QCrowsImportResult>;
export declare function checkPXEStatusCockpit(): Promise<PXEStatus>;
export declare function pushViaPXECockpit(image: QCrowsImage, config: PXEConfig): Promise<PXEPushResult>;
export declare function regenInitrdCockpit(qcrowsPath: string, config: Partial<InitrdRegenConfig>): Promise<InitrdRegenResult>;
export declare function exportQCrowsCockpit(image: QCrowsImage, config: ExportConfig): Promise<ExportResult>;
//# sourceMappingURL=cockpit-api.d.ts.map