/**
 * Kata Containers module types and reference tables.
 *
 * Shared by the Cockpit backend (lib/backend/cockpit-api.ts) and the UI.
 * Every value shown to the operator comes from the host through that
 * backend; this file holds shapes, defaults and static reference data only.
 */

export interface Sandbox {
  id: string;
  name: string;
  namespace: string;
  uid: string;
  runtimeClass: string;
  vmm: "qemu" | "cloud-hypervisor" | "firecracker" | "dragonball";
  status: "running" | "stopped" | "creating" | "error";
  // Values the host does not report stay null and show as "—".
  guestKernel: string | null;
  agentConnected: boolean;   // kata-monitor lists the sandbox (its shim answers)
  createdAt: string | null;
  cpuCores: number | null;
  memoryMB: number | null;   // guest MemTotal from kata-monitor
  bootTimeMs: number | null;
  vsockPort: number | null;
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
  validated: boolean | null;   // null: not checked yet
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
  content: string;            // the file as read from the host
}

// ─── QCrows Types ──────────────────────────────────────────────────────────

export interface QCrowsKernelConfig {
  requiredOptions: Record<string, boolean>;
  optionalOptions: Record<string, boolean>;
  totalOptions: number;
  moduleCount: number;
  builtInCount: number;
}

export interface QCrowsBootParams {
  params: string[];
  source: string; // "bundled" | "default" | "custom"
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
  kernelIncluded: boolean; // always true in v0.2+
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

// Required Kata kernel config options — v0.2 spec
export const KATA_REQUIRED_KERNEL_OPTIONS: Record<string, string> = {
  CONFIG_VSOCKETS: "vsock communication for kata-agent",
  CONFIG_VIRTIO: "virtio device support",
  CONFIG_VIRTIO_PCI: "virtio PCI transport (or VIRTIO_MMIO)",
  CONFIG_DEVTMPFS: "device tmpfs for /dev",
  CONFIG_DEVTMPFS_MOUNT: "auto-mount devtmpfs",
};

export const KATA_RECOMMENDED_KERNEL_OPTIONS: Record<string, string> = {
  CONFIG_VIRTIO_NET: "virtio network device",
  CONFIG_VIRTIO_BLK: "virtio block device",
  CONFIG_VIRTIO_CONSOLE: "virtio console for guest communication",
  CONFIG_VIRTIO_RNG: "virtio RNG for entropy",
  CONFIG_9P_FS: "9p filesystem for shared directories",
  CONFIG_NET_9P_VIRTIO: "9p virtio transport",
  CONFIG_MODULES: "loadable kernel module support",
  CONFIG_SIGNALFD: "signalfd for kata-agent event loop",
  CONFIG_TIMERFD: "timerfd for kata-agent timers",
  CONFIG_EPOLL: "epoll for kata-agent I/O multiplexing",
};

export const HYPERVISOR_KERNEL_FORMAT: Record<string, { format: "vmlinuz" | "vmlinux"; arches: string[] }> = {
  qemu: { format: "vmlinuz", arches: ["x86_64"] },
  "cloud-hypervisor": { format: "vmlinux", arches: ["x86_64", "aarch64"] },
  firecracker: { format: "vmlinux", arches: ["x86_64", "aarch64"] },
  dragonball: { format: "vmlinux", arches: ["x86_64"] },
};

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
  hashVerified: boolean | null; // null: qcrows-verify not run yet
  importedAt: string;
}

export interface MetricPoint {
  timestamp: number;
  value: number;
}

export interface SandboxMetrics {
  sandboxId: string;
  cpuUsagePercent: number | null; // null until two samples exist
  memoryUsageMB: number;          // hypervisor VmRSS
  memoryLimitMB: number | null;   // guest MemTotal
  networkRxBytes: number;
  networkTxBytes: number;
  vmmThreads: number;
  vmmOpenFds: number;
  historyCpu: MetricPoint[];
  historyMemory: MetricPoint[];
}

// ─── PXE Push Types ────────────────────────────────────────────────────────

export interface PXEConfig {
  tftpDir: string;          // TFTP root, e.g. /srv/tftp
  serverIP: string;         // PXE/DHCP server IP
  subnetPrefix: string;     // e.g. 192.0.2.0
  subnetMask: string;       // e.g. 255.255.255.0
  rangeStart: string;       // DHCP range start
  rangeEnd: string;         // DHCP range end
  gateway: string;          // Default gateway
  dns: string;              // DNS server
  label: string;            // PXE menu label
  defaultBoot: boolean;     // Set as default PXE entry
  appendCmdline: string;    // Extra kernel command-line params
}

export const PXE_DEFAULTS: PXEConfig = {
  tftpDir: "/srv/tftp",
  serverIP: "",
  subnetPrefix: "",
  subnetMask: "",
  rangeStart: "",
  rangeEnd: "",
  gateway: "",
  dns: "",
  label: "Kata QCrows VM",
  defaultBoot: true,
  appendCmdline: "",
};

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
  existingEntries: string[];
}

// ─── Initrd Regen Types ────────────────────────────────────────────────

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

export const INITRD_REGEN_DEFAULTS: Partial<InitrdRegenConfig> = {
  vmm: undefined, // auto-detect
  format: undefined, // auto-detect from kernel config
  initStyle: undefined, // auto-detect from rootfs
  extraModules: [],
  excludeModules: [],
  inPlace: true,
  agentPath: "",
  stripLocales: true,
  stripDocs: true,
  stripMan: true,
};

// VMM kernel module matrix — mirrors the shell script's table
export const VMM_MODULE_MATRIX: Record<string, { required: string[]; optional: string[] }> = {
  qemu: {
    required: ["virtio_pci", "virtio_blk", "virtio_net", "virtio_rng", "virtio_balloon", "virtio_console", "virtio_gpu"],
    optional: ["virtio_scsi", "virtio_input", "virtio_crypto", "virtio_mem", "virtio_pmem", "9pnet_virtio"],
  },
  "cloud-hypervisor": {
    required: ["virtio_mmio", "virtio_blk", "virtio_net", "virtio_rng", "virtio_console", "virtio_balloon"],
    optional: ["virtio_gpu", "virtio_scsi", "9pnet_virtio"],
  },
  firecracker: {
    required: ["virtio_mmio", "virtio_blk", "virtio_net", "virtio_rng"],
    optional: ["virtio_console"],
  },
  dragonball: {
    required: ["virtio_blk", "virtio_net", "virtio_rng", "virtio_console"],
    optional: ["virtio_balloon", "virtio_gpu", "9pnet_virtio"],
  },
};

export const CORE_INITRD_MODULES = [
  "ext4", "vfat", "nls_cp437", "nls_iso8859_1",
  "dm_mod", "dm_bufio", "loop", "squashfs", "overlay",
];

export const COMPRESS_PRIORITY: { algo: string; configKey: string; bootSpeed: string }[] = [
  { algo: "cpio-lz4", configKey: "CONFIG_RD_LZ4", bootSpeed: "Fastest" },
  { algo: "cpio-zstd", configKey: "CONFIG_RD_ZSTD", bootSpeed: "Fast" },
  { algo: "cpio-gzip", configKey: "CONFIG_RD_GZIP", bootSpeed: "Moderate" },
  { algo: "cpio-xz", configKey: "CONFIG_RD_XZ", bootSpeed: "Slowest" },
];


// ─── QCrows import phases ─────────────────────────────────────────────────
// The steps the import screen walks through, in order; each one is a real
// operation in cockpit-api.ts (stageUpload, inspectQCrows, importQCrowsArchive).

export const QCROWS_VALIDATION_STEPS = [
  { id: "qvs-upload", label: "Upload to host", description: "Copy the archive into a private staging directory on the host" },
  { id: "qvs-verify", label: "Verify archive", description: "qcrows-verify: hashes.sha256, required files, metadata fields, kernel config" },
  { id: "qvs-metadata", label: "Read metadata.toml", description: "Image manifest: name, versions, components, compatibility" },
  { id: "qvs-menu", label: "Read menu.toml", description: "Menu entry shown in this module" },
  { id: "qvs-kernel", label: "Check kernel config", description: "Required Kata options (VSOCKETS, VIRTIO, DEVTMPFS) in kernel/config" },
];

// ─── Import Validation Rules ─────────────────────────────────────────────

export interface ValidationRule {
  id: string;
  label: string;
  description: string;
  appliesTo: ("rootfs" | "initrd")[];
  severity: "error" | "warning";
  check: string;
}

export const IMPORT_VALIDATION_RULES: ValidationRule[] = [
  {
    id: "vr-001",
    label: "Valid tar archive",
    description: "File must be a readable tar archive (gzip, xz or zstd compressed)",
    appliesTo: ["rootfs"],
    severity: "error",
    check: "tar -tvf <file>",
  },
  {
    id: "vr-002",
    label: "Init system present",
    description: "Rootfs must contain /sbin/init or /usr/sbin/init for VM boot",
    appliesTo: ["rootfs"],
    severity: "error",
    check: "member sbin/init or usr/sbin/init",
  },
  {
    id: "vr-003",
    label: "kata-agent binary",
    description: "Must contain /usr/bin/kata-agent or /usr/local/bin/kata-agent for host-guest communication",
    appliesTo: ["rootfs"],
    severity: "error",
    check: "member usr/bin/kata-agent or usr/local/bin/kata-agent",
  },
  {
    id: "vr-004",
    label: "Resolv.conf present",
    description: "Should contain /etc/resolv.conf (may be empty) for the runtime to write the pod's DNS settings into",
    appliesTo: ["rootfs"],
    severity: "warning",
    check: "member etc/resolv.conf",
  },
  {
    id: "vr-005",
    label: "Valid initrd image",
    description: "File must be an initramfs/initrd image (cpio, optionally gzip/lz4/xz/zstd compressed, or cramfs)",
    appliesTo: ["initrd"],
    severity: "error",
    check: "file -b <file>",
  },
  {
    id: "vr-006",
    label: "Size limit",
    description: "Rootfs 10 MiB–2 GiB, initrd 1–512 MiB: smaller cannot hold init and the agent, larger boots slowly",
    appliesTo: ["rootfs", "initrd"],
    severity: "warning",
    check: "stat --format='%s' <file>",
  },
  {
    id: "vr-007",
    label: "No setuid binaries",
    description: "Lists setuid/setgid regular files in the rootfs (a concern in untrusted images)",
    appliesTo: ["rootfs"],
    severity: "warning",
    check: "mode bits from tar -tvf <file>",
  },
  {
    id: "vr-008",
    label: "Kernel modules compatible",
    description: "Lists the lib/modules versions in the rootfs; they must match the guest kernel (more than one is flagged)",
    appliesTo: ["rootfs"],
    severity: "warning",
    check: "members under lib/modules/<version>/",
  },
];

// ─── Export Types ──────────────────────────────────────────────────────────

export type ExportFormat = "qcow2" | "iso" | "pxe";

export interface ExportConfig {
  format: ExportFormat;
  outputPath: string;
  diskSize: string;           // e.g. "2G", "" for auto-size
  efi: boolean;               // EFI partition layout (GPT+ESP / GRUB EFI)
  bootLabel: string;          // Boot partition label
  rootLabel: string;          // Root partition label
  // PXE-specific
  serverIP: string;
  appendCmdline: string;
}

export const EXPORT_DEFAULTS: ExportConfig = {
  format: "qcow2",
  outputPath: "",
  diskSize: "",
  efi: false,
  bootLabel: "QCROWS",
  rootLabel: "ROOTFS",
  serverIP: "",
  appendCmdline: "",
};

export const EXPORT_FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  label: string;
  description: string;
  icon: string;
  prerequisites: string[];
}> = [
  {
    id: "qcow2",
    label: "QEMU Disk (qcow2)",
    description: "Partitioned disk image with rootfs installed, kernel in /boot, and bootloader configured",
    icon: "hard-drive",
    prerequisites: ["qemu-img", "parted", "mkfs.ext4"],
  },
  {
    id: "iso",
    label: "Live ISO",
    description: "Bootable ISO for USB media with hybrid MBR/EFI support, includes /kata/ for host deployment",
    icon: "disc",
    prerequisites: ["xorriso", "syslinux"],
  },
  {
    id: "pxe",
    label: "PXE Network Boot",
    description: "TFTP directory with kernel, the rootfs as a gzip cpio initramfs, and a pxelinux menu entry; dnsmasq DHCP only on request",
    icon: "radio",
    prerequisites: ["cpio", "gzip", "pxelinux.0 (syslinux)"],
  },
];

export interface ExportResult {
  success: boolean;
  format: ExportFormat;
  outputPath: string;
  sizeMB: number;
  duration: number;
  messages: string[];
  errors: string[];
}
