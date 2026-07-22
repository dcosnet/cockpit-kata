/**
 * Mock data layer for Kata Containers Cockpit Module
 * Simulates kata-runtime, crictl, kata-monitor, and configuration.toml outputs
 * In a real Cockpit module, these would be cockpit.spawn() / cockpit.http() calls
 */
export interface Sandbox {
    id: string;
    name: string;
    namespace: string;
    uid: string;
    runtimeClass: string;
    vmm: "qemu" | "cloud-hypervisor" | "firecracker" | "dragonball";
    status: "running" | "stopped" | "creating" | "error";
    guestKernel: string;
    agentConnected: boolean;
    createdAt: string;
    cpuCores: number;
    memoryMB: number;
    bootTimeMs: number;
    vsockPort: number;
    pods: PodInfo[];
}
export interface PodInfo {
    name: string;
    namespace: string;
    uid: string;
    runtimeClass: string;
}
export interface ImportedImage {
    id: string;
    name: string;
    type: "rootfs" | "initrd";
    path: string;
    sizeMB: number;
    createdAt: string;
    kernelVersion?: string;
    agentVersion?: string;
    hypervisorCompat: string[];
    validated: boolean;
    validationErrors?: string[];
}
export interface RuntimeConfig {
    id: string;
    name: string;
    hypervisor: string;
    configPath: string;
    active: boolean;
    kernelPath: string;
    initrdPath: string;
    imagePath: string;
    defaultVCPUs: number;
    defaultMemoryMB: number;
    defaultBootCpuWeight: number;
}
export interface QCrowsKernelConfig {
    requiredOptions: Record<string, boolean>;
    optionalOptions: Record<string, boolean>;
    totalOptions: number;
    moduleCount: number;
    builtInCount: number;
}
export interface QCrowsBootParams {
    params: string[];
    source: string;
}
export interface QCrowsMetadata {
    formatVersion: string;
    name: string;
    version: string;
    description: string;
    arch: string;
    os: string;
    createdAt: string;
    hypervisors: string[];
    kataRuntimeMin: string;
    minVcpus: number;
    minMemoryMB: number;
    recommendedVcpus: number;
    recommendedMemoryMB: number;
    kernelVersion: string;
    kernelIncluded: boolean;
    kernelPath: string;
    kernelFormat: "vmlinuz" | "vmlinux";
    kernelConfigPath: string;
    kernelSizeMB: number;
    kernelConfigValid: boolean;
    initrdIncluded: boolean;
    initrdType: string;
    initrdPath: string;
    rootfsType: string;
    rootfsPath: string;
    rootfsSizeMB: number;
    agentName: string;
    agentVersion: string;
    bootParamsIncluded: boolean;
    bootParamsPath: string;
}
export interface QCrowsMenuEntry {
    label: string;
    category: "minimal" | "server" | "development" | "embedded" | "hardened" | "custom";
    icon: string;
    priority: number;
    initSystem: string;
    packageCount: number;
    shell: string;
    workloads: string[];
    environments: string[];
}
export declare const KATA_REQUIRED_KERNEL_OPTIONS: Record<string, string>;
export declare const KATA_RECOMMENDED_KERNEL_OPTIONS: Record<string, string>;
export declare const HYPERVISOR_KERNEL_FORMAT: Record<string, {
    format: "vmlinuz" | "vmlinux";
    arches: string[];
}>;
export interface QCrowsBuildInfo {
    system: string;
    timestamp: string;
    hostArch: string;
    targetArch: string;
    reproducible: boolean;
    buildId: string;
    kernelCompiler?: string;
    kernelDefconfig?: string;
}
export interface QCrowsImage {
    id: string;
    filename: string;
    metadata: QCrowsMetadata;
    menu: QCrowsMenuEntry;
    build?: QCrowsBuildInfo;
    kernelConfig?: QCrowsKernelConfig;
    bootParams?: QCrowsBootParams;
    hashVerified: boolean;
    importedAt: string;
}
export interface MetricPoint {
    timestamp: number;
    value: number;
}
export interface SandboxMetrics {
    sandboxId: string;
    cpuUsagePercent: number;
    memoryUsageMB: number;
    memoryLimitMB: number;
    networkRxBytes: number;
    networkTxBytes: number;
    vmmApiCalls: number;
    vmmApiErrors: number;
    historyCpu: MetricPoint[];
    historyMemory: MetricPoint[];
}
export interface PXEConfig {
    tftpDir: string;
    serverIP: string;
    subnetPrefix: string;
    subnetMask: string;
    rangeStart: string;
    rangeEnd: string;
    gateway: string;
    dns: string;
    label: string;
    defaultBoot: boolean;
    appendCmdline: string;
}
export declare const PXE_DEFAULTS: PXEConfig;
export interface PXEPushResult {
    success: boolean;
    tftpDir: string;
    pxeConfigPath: string;
    kernelDest: string;
    initrdDest: string | null;
    rootfsDest: string | null;
    messages: string[];
    errors: string[];
}
export interface PXEStatus {
    dnsmasqRunning: boolean;
    tftpDirExists: boolean;
    tftpDirWritable: boolean;
    existingEntries: string[];
}
export interface InitrdRegenConfig {
    vmm: "qemu" | "cloud-hypervisor" | "firecracker" | "dragonball";
    format: "cpio-gzip" | "cpio-lz4" | "cpio-xz" | "cpio-zstd" | "cramfs";
    initStyle: "systemd" | "openrc" | "busybox";
    extraModules: string[];
    excludeModules: string[];
    inPlace: boolean;
    agentPath: string;
    stripLocales: boolean;
    stripDocs: boolean;
    stripMan: boolean;
}
export interface InitrdRegenResult {
    success: boolean;
    output: string;
    sizeMB: number;
    vmm: string;
    format: string;
    initStyle: string;
    kernelVersion: string;
    moduleCount: number;
    messages: string[];
    errors: string[];
}
export declare const INITRD_REGEN_DEFAULTS: Partial<InitrdRegenConfig>;
export declare const VMM_MODULE_MATRIX: Record<string, {
    required: string[];
    optional: string[];
}>;
export declare const CORE_INITRD_MODULES: string[];
export declare const COMPRESS_PRIORITY: {
    algo: string;
    configKey: string;
    bootSpeed: string;
}[];
export declare const MOCK_SANDBOXES: Sandbox[];
export declare const MOCK_IMPORTED_IMAGES: ImportedImage[];
export declare const MOCK_RUNTIME_CONFIGS: RuntimeConfig[];
export declare const MOCK_METRICS: Record<string, SandboxMetrics>;
export declare const MOCK_QCROWS_IMAGES: QCrowsImage[];
export declare const QCROWS_VALIDATION_STEPS: {
    id: string;
    label: string;
    description: string;
}[];
export declare function fetchQCrowsImages(): Promise<QCrowsImage[]>;
export declare function validateQCrowsImage(_file: File): Promise<{
    valid: boolean;
    errors: string[];
    warnings: string[];
    metadata?: QCrowsMetadata;
    menu?: QCrowsMenuEntry;
}>;
export interface ValidationRule {
    id: string;
    label: string;
    description: string;
    appliesTo: ("rootfs" | "initrd")[];
    severity: "error" | "warning";
    check: string;
}
export declare const IMPORT_VALIDATION_RULES: ValidationRule[];
export declare function simulateDelay(ms?: number): Promise<void>;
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
export declare function importImage(name: string, type: "rootfs" | "initrd", file: File, hypervisorCompat: string[]): Promise<ImportedImage>;
export declare function checkPXEStatus(): Promise<PXEStatus>;
export declare function pushViaPXE(image: QCrowsImage, config: PXEConfig): Promise<PXEPushResult>;
export declare function regenInitrd(image: QCrowsImage, config: Partial<InitrdRegenConfig>): Promise<InitrdRegenResult>;
export type ExportFormat = "qcow2" | "iso" | "pxe";
export interface ExportConfig {
    format: ExportFormat;
    outputPath: string;
    diskSize: string;
    efi: boolean;
    bootLabel: string;
    rootLabel: string;
    serverIP: string;
    appendCmdline: string;
}
export declare const EXPORT_DEFAULTS: ExportConfig;
export declare const EXPORT_FORMAT_OPTIONS: Array<{
    id: ExportFormat;
    label: string;
    description: string;
    icon: string;
    prerequisites: string[];
}>;
export interface ExportResult {
    success: boolean;
    format: ExportFormat;
    outputPath: string;
    sizeMB: number;
    duration: number;
    messages: string[];
    errors: string[];
}
export declare function exportQCrows(image: QCrowsImage, config: ExportConfig): Promise<ExportResult>;
//# sourceMappingURL=kata-mock.d.ts.map