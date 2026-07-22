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

// ─── PXE Push Types ────────────────────────────────────────────────────────

export interface PXEConfig {
  tftpDir: string;          // TFTP root, e.g. /srv/tftp
  serverIP: string;         // PXE/DHCP server IP
  subnetPrefix: string;     // e.g. 192.168.1.0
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
  serverIP: "192.168.1.1",
  subnetPrefix: "192.168.1.0",
  subnetMask: "255.255.255.0",
  rangeStart: "192.168.1.100",
  rangeEnd: "192.168.1.200",
  gateway: "192.168.1.1",
  dns: "8.8.8.8",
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
  tftpDirWritable: boolean;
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

// ─── Mock Sandboxes ──────────────────────────────────────────────────────

export const MOCK_SANDBOXES: Sandbox[] = [
  {
    id: "kata-sbx-a1b2c3",
    name: "web-frontend-prod",
    namespace: "production",
    uid: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    runtimeClass: "kata-clh",
    vmm: "cloud-hypervisor",
    status: "running",
    guestKernel: "6.1.62",
    agentConnected: true,
    createdAt: "2026-07-15T08:30:00Z",
    cpuCores: 2,
    memoryMB: 2048,
    bootTimeMs: 187,
    vsockPort: 1024,
    pods: [
      { name: "web-frontend-prod", namespace: "production", uid: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", runtimeClass: "kata-clh" },
    ],
  },
  {
    id: "kata-sbx-d4e5f6",
    name: "api-gateway-staging",
    namespace: "staging",
    uid: "d4e5f6a1-b2c3-4567-89ab-cdef01234567",
    runtimeClass: "kata-fc",
    vmm: "firecracker",
    status: "running",
    guestKernel: "6.1.62",
    agentConnected: true,
    createdAt: "2026-07-15T09:15:00Z",
    cpuCores: 1,
    memoryMB: 1024,
    bootTimeMs: 124,
    vsockPort: 1025,
    pods: [
      { name: "api-gateway-staging", namespace: "staging", uid: "d4e5f6a1-b2c3-4567-89ab-cdef01234567", runtimeClass: "kata-fc" },
    ],
  },
  {
    id: "kata-sbx-g7h8i9",
    name: "data-pipeline-etl",
    namespace: "data-team",
    uid: "g7h8i9j0-k1l2-3456-7890-abcdefghijkl",
    runtimeClass: "kata-qemu",
    vmm: "qemu",
    status: "running",
    guestKernel: "6.1.62",
    agentConnected: true,
    createdAt: "2026-07-14T22:00:00Z",
    cpuCores: 4,
    memoryMB: 8192,
    bootTimeMs: 340,
    vsockPort: 1026,
    pods: [
      { name: "data-pipeline-etl", namespace: "data-team", uid: "g7h8i9j0-k1l2-3456-7890-abcdefghijkl", runtimeClass: "kata-qemu" },
      { name: "data-pipeline-sidecar", namespace: "data-team", uid: "g7h8i9j0-k1l2-3456-7890-abcdefghijkl", runtimeClass: "kata-qemu" },
    ],
  },
  {
    id: "kata-sbx-j0k1l2",
    name: "secrets-vault",
    namespace: "security",
    uid: "j0k1l2m3-n4o5-6789-0abc-def012345678",
    runtimeClass: "kata-clh",
    vmm: "cloud-hypervisor",
    status: "stopped",
    guestKernel: "6.1.62",
    agentConnected: false,
    createdAt: "2026-07-13T14:00:00Z",
    cpuCores: 2,
    memoryMB: 2048,
    bootTimeMs: 0,
    vsockPort: 0,
    pods: [
      { name: "secrets-vault", namespace: "security", uid: "j0k1l2m3-n4o5-6789-0abc-def012345678", runtimeClass: "kata-clh" },
    ],
  },
  {
    id: "kata-sbx-m3n4o5",
    name: "ml-inference-server",
    namespace: "ml-platform",
    uid: "m3n4o5p6-q7r8-9012-3456-789012345678",
    runtimeClass: "kata-qemu",
    vmm: "qemu",
    status: "error",
    guestKernel: "6.1.62",
    agentConnected: false,
    createdAt: "2026-07-15T11:00:00Z",
    cpuCores: 8,
    memoryMB: 16384,
    bootTimeMs: 0,
    vsockPort: 0,
    pods: [
      { name: "ml-inference-server", namespace: "ml-platform", uid: "m3n4o5p6-q7r8-9012-3456-789012345678", runtimeClass: "kata-qemu" },
    ],
  },
];

// ─── Mock Imported Images ────────────────────────────────────────────────

export const MOCK_IMPORTED_IMAGES: ImportedImage[] = [
  {
    id: "img-001",
    name: "ubuntu-22.04-kata-rootfs",
    type: "rootfs",
    path: "/usr/share/kata-containers/ubuntu-22.04-rootfs.tar.gz",
    sizeMB: 142,
    createdAt: "2026-07-10T10:00:00Z",
    kernelVersion: "6.1.62",
    agentVersion: "2.5.0",
    hypervisorCompat: ["qemu", "cloud-hypervisor", "firecracker", "dragonball"],
    validated: true,
  },
  {
    id: "img-002",
    name: "alpine-3.18-kata-initrd",
    type: "initrd",
    path: "/usr/share/kata-containers/alpine-3.18-initrd.img",
    sizeMB: 38,
    createdAt: "2026-07-08T15:30:00Z",
    kernelVersion: "6.1.62",
    agentVersion: "2.5.0",
    hypervisorCompat: ["qemu", "cloud-hypervisor", "firecracker"],
    validated: true,
  },
  {
    id: "img-003",
    name: "custom-hardened-rootfs",
    type: "rootfs",
    path: "/opt/kata-images/hardened-rootfs.tar.gz",
    sizeMB: 210,
    createdAt: "2026-07-12T09:00:00Z",
    kernelVersion: "6.1.62",
    agentVersion: "2.4.1",
    hypervisorCompat: ["qemu", "cloud-hypervisor"],
    validated: true,
  },
  {
    id: "img-004",
    name: "broken-test-image",
    type: "rootfs",
    path: "/tmp/broken-image.tar.gz",
    sizeMB: 15,
    createdAt: "2026-07-14T16:00:00Z",
    validated: false,
    validationErrors: [
      "Missing /sbin/init in rootfs",
      "kata-agent binary not found at /usr/bin/kata-agent",
      "No /etc/resolv.conf present",
    ],
    hypervisorCompat: [],
  },
];

// ─── Mock Runtime Configs ────────────────────────────────────────────────

export const MOCK_RUNTIME_CONFIGS: RuntimeConfig[] = [
  {
    id: "cfg-qemu",
    name: "kata-qemu",
    hypervisor: "qemu",
    configPath: "/usr/share/defaults/kata-containers/configuration-qemu.toml",
    active: true,
    kernelPath: "/usr/share/kata-containers/vmlinuz.container",
    initrdPath: "/usr/share/kata-containers/kata-containers-initrd.img",
    imagePath: "",
    defaultVCPUs: 1,
    defaultMemoryMB: 2048,
    defaultBootCpuWeight: 0,
  },
  {
    id: "cfg-clh",
    name: "kata-clh",
    hypervisor: "cloud-hypervisor",
    configPath: "/usr/share/defaults/kata-containers/configuration-clh.toml",
    active: true,
    kernelPath: "/usr/share/kata-containers/vmlinuz.container",
    initrdPath: "",
    imagePath: "/usr/share/kata-containers/kata-ubuntu-22.04.rootfs.tar.gz",
    defaultVCPUs: 1,
    defaultMemoryMB: 2048,
    defaultBootCpuWeight: 0,
  },
  {
    id: "cfg-fc",
    name: "kata-fc",
    hypervisor: "firecracker",
    configPath: "/usr/share/defaults/kata-containers/configuration-fc.toml",
    active: true,
    kernelPath: "/usr/share/kata-containers/vmlinux.container",
    initrdPath: "",
    imagePath: "/usr/share/kata-containers/kata-alpine-3.18.rootfs.tar.gz",
    defaultVCPUs: 1,
    defaultMemoryMB: 1024,
    defaultBootCpuWeight: 0,
  },
  {
    id: "cfg-dragonball",
    name: "kata-dragonball",
    hypervisor: "dragonball",
    configPath: "/usr/share/defaults/kata-containers/configuration-dragonball.toml",
    active: false,
    kernelPath: "/usr/share/kata-containers/vmlinux.container",
    initrdPath: "/usr/share/kata-containers/kata-containers-initrd.img",
    imagePath: "",
    defaultVCPUs: 1,
    defaultMemoryMB: 2048,
    defaultBootCpuWeight: 0,
  },
];

// ─── Mock Metrics ────────────────────────────────────────────────────────

function generateHistory(minutes: number, baseValue: number, variance: number): MetricPoint[] {
  const now = Date.now();
  return Array.from({ length: minutes }, (_, i) => ({
    timestamp: now - (minutes - i) * 60 * 1000,
    value: Math.max(0, baseValue + (Math.random() - 0.5) * variance * 2),
  }));
}

export const MOCK_METRICS: Record<string, SandboxMetrics> = {
  "kata-sbx-a1b2c3": {
    sandboxId: "kata-sbx-a1b2c3",
    cpuUsagePercent: 23.4,
    memoryUsageMB: 892,
    memoryLimitMB: 2048,
    networkRxBytes: 1024 * 1024 * 47,
    networkTxBytes: 1024 * 1024 * 128,
    vmmApiCalls: 1847,
    vmmApiErrors: 0,
    historyCpu: generateHistory(30, 23, 8),
    historyMemory: generateHistory(30, 892, 50),
  },
  "kata-sbx-d4e5f6": {
    sandboxId: "kata-sbx-d4e5f6",
    cpuUsagePercent: 8.1,
    memoryUsageMB: 312,
    memoryLimitMB: 1024,
    networkRxBytes: 1024 * 1024 * 12,
    networkTxBytes: 1024 * 1024 * 89,
    vmmApiCalls: 423,
    vmmApiErrors: 0,
    historyCpu: generateHistory(30, 8, 4),
    historyMemory: generateHistory(30, 312, 20),
  },
  "kata-sbx-g7h8i9": {
    sandboxId: "kata-sbx-g7h8i9",
    cpuUsagePercent: 67.2,
    memoryUsageMB: 5420,
    memoryLimitMB: 8192,
    networkRxBytes: 1024 * 1024 * 1024 * 2.3,
    networkTxBytes: 1024 * 1024 * 1024 * 1.1,
    vmmApiCalls: 8921,
    vmmApiErrors: 3,
    historyCpu: generateHistory(30, 67, 15),
    historyMemory: generateHistory(30, 5420, 200),
  },
};

// ─── Mock QCrows Images ──────────────────────────────────────────────────

export const MOCK_QCROWS_IMAGES: QCrowsImage[] = [
  {
    id: "qcr-001",
    filename: "alpine-3.20-kata.qcrows",
    metadata: {
      formatVersion: "0.2.0",
      name: "alpine-3.20-kata",
      version: "3.20.1",
      description: "Minimal Alpine Linux with kata-agent for Cloud Hypervisor and QEMU",
      arch: "x86_64",
      os: "linux",
      createdAt: "2026-07-14T08:00:00Z",
      hypervisors: ["qemu", "cloud-hypervisor"],
      kataRuntimeMin: "2.5",
      minVcpus: 1,
      minMemoryMB: 256,
      recommendedVcpus: 2,
      recommendedMemoryMB: 1024,
      kernelVersion: "6.6.32",
      kernelIncluded: true,
      kernelPath: "kernel/vmlinuz",
      kernelFormat: "vmlinuz",
      kernelConfigPath: "kernel/config",
      kernelSizeMB: 12,
      kernelConfigValid: true,
      initrdIncluded: true,
      initrdType: "cpio-gzip",
      initrdPath: "initrd.img",
      rootfsType: "tar-gzip",
      rootfsPath: "rootfs.tar.gz",
      rootfsSizeMB: 42,
      agentName: "kata-agent",
      agentVersion: "2.5.0",
      bootParamsIncluded: true,
      bootParamsPath: "boot-params.conf",
    },
    menu: {
      label: "Alpine 3.20 Kata",
      category: "minimal",
      icon: "box",
      priority: 10,
      initSystem: "OpenRC",
      packageCount: 42,
      shell: "/bin/ash",
      workloads: ["microservice", "api-gateway", "sidecar"],
      environments: ["production", "staging"],
    },
    build: {
      system: "buildroot",
      timestamp: "2026-07-14T08:00:00Z",
      hostArch: "x86_64",
      targetArch: "x86_64",
      reproducible: true,
      buildId: "20260714-alpine-kata-v1",
      kernelCompiler: "gcc 13.2.0",
      kernelDefconfig: "kata_x86_64_defconfig",
    },
    kernelConfig: {
      requiredOptions: {
        CONFIG_VSOCKETS: true,
        CONFIG_VIRTIO: true,
        CONFIG_VIRTIO_PCI: true,
        CONFIG_DEVTMPFS: true,
        CONFIG_DEVTMPFS_MOUNT: true,
      },
      optionalOptions: {
        CONFIG_VIRTIO_NET: true,
        CONFIG_VIRTIO_BLK: true,
        CONFIG_VIRTIO_CONSOLE: true,
        CONFIG_VIRTIO_RNG: true,
        CONFIG_9P_FS: true,
        CONFIG_NET_9P_VIRTIO: true,
        CONFIG_MODULES: false,
        CONFIG_SIGNALFD: true,
        CONFIG_TIMERFD: true,
        CONFIG_EPOLL: true,
      },
      totalOptions: 2847,
      moduleCount: 142,
      builtInCount: 2705,
    },
    bootParams: {
      params: ["console=ttyS0", "root=/dev/vda1", "rw", "agent.vsock_port=1024"],
      source: "bundled",
    },
    hashVerified: true,
    importedAt: "2026-07-14T10:30:00Z",
  },
  {
    id: "qcr-002",
    filename: "gentoo-hardened-kata.qcrows",
    metadata: {
      formatVersion: "0.2.0",
      name: "gentoo-hardened-kata",
      version: "17.1",
      description: "Gentoo hardened profile with PaX, SELinux, and musl for security-critical workloads",
      arch: "x86_64",
      os: "linux",
      createdAt: "2026-07-12T22:00:00Z",
      hypervisors: ["qemu"],
      kataRuntimeMin: "2.5",
      minVcpus: 2,
      minMemoryMB: 512,
      recommendedVcpus: 4,
      recommendedMemoryMB: 2048,
      kernelVersion: "6.6.32-hardened",
      kernelIncluded: true,
      kernelPath: "kernel/vmlinuz",
      kernelFormat: "vmlinuz",
      kernelConfigPath: "kernel/config",
      kernelSizeMB: 18,
      kernelConfigValid: true,
      initrdIncluded: false,
      initrdType: "",
      initrdPath: "",
      rootfsType: "tar-xz",
      rootfsPath: "rootfs.tar.xz",
      rootfsSizeMB: 186,
      agentName: "kata-agent",
      agentVersion: "2.5.0",
      bootParamsIncluded: true,
      bootParamsPath: "boot-params.conf",
    },
    menu: {
      label: "Gentoo Hardened",
      category: "hardened",
      icon: "shield",
      priority: 30,
      initSystem: "OpenRC",
      packageCount: 214,
      shell: "/bin/bash",
      workloads: ["secrets-vault", "certificate-authority", "compliance"],
      environments: ["production"],
    },
    build: {
      system: "gentoo",
      timestamp: "2026-07-12T22:00:00Z",
      hostArch: "x86_64",
      targetArch: "x86_64",
      reproducible: false,
      buildId: "20260712-gentoo-hardened-v2",
      kernelCompiler: "gcc 14.1.0 (hardened)",
      kernelDefconfig: "hardened-amd64-6.6-kata",
    },
    kernelConfig: {
      requiredOptions: {
        CONFIG_VSOCKETS: true,
        CONFIG_VIRTIO: true,
        CONFIG_VIRTIO_PCI: true,
        CONFIG_DEVTMPFS: true,
        CONFIG_DEVTMPFS_MOUNT: true,
      },
      optionalOptions: {
        CONFIG_VIRTIO_NET: true,
        CONFIG_VIRTIO_BLK: true,
        CONFIG_VIRTIO_CONSOLE: true,
        CONFIG_VIRTIO_RNG: true,
        CONFIG_9P_FS: true,
        CONFIG_NET_9P_VIRTIO: true,
        CONFIG_MODULES: true,
        CONFIG_SIGNALFD: true,
        CONFIG_TIMERFD: true,
        CONFIG_EPOLL: true,
      },
      totalOptions: 4210,
      moduleCount: 380,
      builtInCount: 3830,
    },
    bootParams: {
      params: ["console=ttyS0", "root=/dev/vda2", "rw", "security=selinux", "pax_nouderef"],
      source: "bundled",
    },
    hashVerified: true,
    importedAt: "2026-07-13T01:00:00Z",
  },
  {
    id: "qcr-003",
    filename: "lede-x86-kata.qcrows",
    metadata: {
      formatVersion: "0.2.0",
      name: "lede-x86-kata",
      version: "23.05",
      description: "LEDE/OpenWrt based image for network function virtualization and edge compute",
      arch: "x86_64",
      os: "linux",
      createdAt: "2026-07-10T14:00:00Z",
      hypervisors: ["firecracker", "cloud-hypervisor"],
      kataRuntimeMin: "2.5",
      minVcpus: 1,
      minMemoryMB: 128,
      recommendedVcpus: 1,
      recommendedMemoryMB: 512,
      kernelVersion: "6.1.73",
      kernelIncluded: true,
      kernelPath: "kernel/vmlinux",
      kernelFormat: "vmlinux",
      kernelConfigPath: "kernel/config",
      kernelSizeMB: 24,
      kernelConfigValid: true,
      initrdIncluded: true,
      initrdType: "cramfs",
      initrdPath: "initrd.cramfs",
      rootfsType: "tar-gzip",
      rootfsPath: "rootfs.tar.gz",
      rootfsSizeMB: 18,
      agentName: "kata-agent",
      agentVersion: "2.4.1",
      bootParamsIncluded: false,
      bootParamsPath: "",
    },
    menu: {
      label: "LEDE NFV Edge",
      category: "embedded",
      icon: "router",
      priority: 20,
      initSystem: "procd",
      packageCount: 28,
      shell: "/bin/ash",
      workloads: ["network-function", "dns-proxy", "load-balancer"],
      environments: ["production", "edge"],
    },
    build: {
      system: "lede",
      timestamp: "2026-07-10T14:00:00Z",
      hostArch: "x86_64",
      targetArch: "x86_64",
      reproducible: true,
      buildId: "20260710-lede-kata-v3",
      kernelCompiler: "gcc 12.3.0 (musl)",
      kernelDefconfig: "x86_64_kata_defconfig",
    },
    kernelConfig: {
      requiredOptions: {
        CONFIG_VSOCKETS: true,
        CONFIG_VIRTIO: true,
        CONFIG_VIRTIO_PCI: true,
        CONFIG_DEVTMPFS: true,
        CONFIG_DEVTMPFS_MOUNT: true,
      },
      optionalOptions: {
        CONFIG_VIRTIO_NET: true,
        CONFIG_VIRTIO_BLK: true,
        CONFIG_VIRTIO_CONSOLE: false,
        CONFIG_VIRTIO_RNG: true,
        CONFIG_9P_FS: false,
        CONFIG_NET_9P_VIRTIO: false,
        CONFIG_MODULES: true,
        CONFIG_SIGNALFD: true,
        CONFIG_TIMERFD: true,
        CONFIG_EPOLL: true,
      },
      totalOptions: 1890,
      moduleCount: 68,
      builtInCount: 1822,
    },
    hashVerified: true,
    importedAt: "2026-07-10T16:00:00Z",
  },
  {
    id: "qcr-004",
    filename: "sourcemage-minimal.qcrows",
    metadata: {
      formatVersion: "0.2.0",
      name: "sourcemage-minimal",
      version: "0.62",
      description: "Source Mage GNU/Linux minimal rootfs built with Sorcery for experimental Kata deployments",
      arch: "x86_64",
      os: "linux",
      createdAt: "2026-07-09T20:00:00Z",
      hypervisors: ["qemu", "cloud-hypervisor", "dragonball"],
      kataRuntimeMin: "2.5",
      minVcpus: 1,
      minMemoryMB: 256,
      recommendedVcpus: 2,
      recommendedMemoryMB: 1024,
      kernelVersion: "6.6.32",
      kernelIncluded: true,
      kernelPath: "kernel/vmlinux",
      kernelFormat: "vmlinux",
      kernelConfigPath: "kernel/config",
      kernelSizeMB: 31,
      kernelConfigValid: true,
      initrdIncluded: true,
      initrdType: "cpio-gzip",
      initrdPath: "initrd.img",
      rootfsType: "tar-gzip",
      rootfsPath: "rootfs.tar.gz",
      rootfsSizeMB: 68,
      agentName: "kata-agent",
      agentVersion: "2.5.0",
      bootParamsIncluded: true,
      bootParamsPath: "boot-params.conf",
    },
    menu: {
      label: "Source Mage Minimal",
      category: "minimal",
      icon: "flask-conical",
      priority: 40,
      initSystem: "sinit",
      packageCount: 56,
      shell: "/bin/bash",
      workloads: ["experimental", "testing", "development"],
      environments: ["staging", "development"],
    },
    build: {
      system: "sourcemage",
      timestamp: "2026-07-09T20:00:00Z",
      hostArch: "x86_64",
      targetArch: "x86_64",
      reproducible: false,
      buildId: "20260709-smgl-kata-v1",
      kernelCompiler: "gcc 13.3.0",
      kernelDefconfig: "x86_64_kata_sinit",
    },
    kernelConfig: {
      requiredOptions: {
        CONFIG_VSOCKETS: true,
        CONFIG_VIRTIO: true,
        CONFIG_VIRTIO_PCI: true,
        CONFIG_DEVTMPFS: true,
        CONFIG_DEVTMPFS_MOUNT: true,
      },
      optionalOptions: {
        CONFIG_VIRTIO_NET: true,
        CONFIG_VIRTIO_BLK: true,
        CONFIG_VIRTIO_CONSOLE: true,
        CONFIG_VIRTIO_RNG: false,
        CONFIG_9P_FS: true,
        CONFIG_NET_9P_VIRTIO: true,
        CONFIG_MODULES: true,
        CONFIG_SIGNALFD: true,
        CONFIG_TIMERFD: true,
        CONFIG_EPOLL: true,
      },
      totalOptions: 3120,
      moduleCount: 245,
      builtInCount: 2875,
    },
    bootParams: {
      params: ["console=ttyS0", "root=/dev/vda1", "rw", "init=/sbin/sinit"],
      source: "bundled",
    },
    hashVerified: true,
    importedAt: "2026-07-09T22:30:00Z",
  },
];

// ─── QCrows Validation Rules ────────────────────────────────────────────

export const QCROWS_VALIDATION_STEPS = [
  { id: "qvs-001", label: "Extract archive", description: "Extract .qcrows tar to staging directory" },
  { id: "qvs-002", label: "Verify hashes", description: "Validate hashes.sha256 against all files" },
  { id: "qvs-003", label: "Parse metadata.toml", description: "Read and validate metadata manifest" },
  { id: "qvs-004", label: "Parse menu.toml", description: "Read Cockpit UI menu entry" },
  { id: "qvs-005", label: "Check compatibility", description: "Verify arch and hypervisor compatibility" },
  { id: "qvs-006", label: "Validate kernel binary", description: "Verify kernel binary exists, format is valid (ELF/bzImage), version matches metadata" },
  { id: "qvs-007", label: "Validate kernel config", description: "Verify kernel/config exists, check required Kata options (VSOCKETS, VIRTIO, DEVTMPFS)" },
  { id: "qvs-008", label: "Validate rootfs", description: "Check init, kata-agent, resolv.conf in rootfs" },
  { id: "qvs-009", label: "Validate initrd", description: "Check initrd format matches declaration" },
  { id: "qvs-010", label: "Validate boot-params", description: "Check boot-params.conf for dangerous kernel parameters" },
  { id: "qvs-011", label: "Register image", description: "Copy kernel, rootfs, initrd to /usr/share/kata-containers/ and update configuration.toml" },
];

export async function fetchQCrowsImages(): Promise<QCrowsImage[]> {
  await simulateDelay(400);
  return MOCK_QCROWS_IMAGES;
}

export async function validateQCrowsImage(
  _file: File
): Promise<{ valid: boolean; errors: string[]; warnings: string[]; metadata?: QCrowsMetadata; menu?: QCrowsMenuEntry }> {
  await simulateDelay(1500);
  // Simulate validation — in production this would parse the tar in the browser or server-side
  return {
    valid: true,
    errors: [],
    warnings: ["QCrows validation is simulated in standalone mode"],
    metadata: MOCK_QCROWS_IMAGES[0].metadata,
    menu: MOCK_QCROWS_IMAGES[0].menu,
  };
}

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
    description: "File must be a valid gzip-compressed tar archive (.tar.gz or .tgz)",
    appliesTo: ["rootfs"],
    severity: "error",
    check: "tar -tzf <file> >/dev/null 2>&1",
  },
  {
    id: "vr-002",
    label: "Init system present",
    description: "Rootfs must contain /sbin/init or /usr/sbin/init for VM boot",
    appliesTo: ["rootfs"],
    severity: "error",
    check: "tar -tzf <file> | grep -qE '^\\./(s|usr/s)bin/init'",
  },
  {
    id: "vr-003",
    label: "kata-agent binary",
    description: "Must contain /usr/bin/kata-agent or /usr/local/bin/kata-agent for host-guest communication",
    appliesTo: ["rootfs"],
    severity: "error",
    check: "tar -tzf <file> | grep -qE '^\\./(usr/(local/)?bin/kata-agent)'",
  },
  {
    id: "vr-004",
    label: "Resolv.conf present",
    description: "Must contain /etc/resolv.conf for DNS resolution inside the guest",
    appliesTo: ["rootfs"],
    severity: "warning",
    check: "tar -tzf <file> | grep -qE '^\\./etc/resolv\\.conf'",
  },
  {
    id: "vr-005",
    label: "Valid initrd image",
    description: "File must be a valid initramfs/initrd image (gzip, lz4, or xz compressed cpio archive)",
    appliesTo: ["initrd"],
    severity: "error",
    check: "file <file> | grep -qE '(gzip|LZ4|XZ).*cpio'",
  },
  {
    id: "vr-006",
    label: "Size limit",
    description: "Rootfs must be under 2GiB, initrd under 512MiB for practical boot performance",
    appliesTo: ["rootfs", "initrd"],
    severity: "warning",
    check: "stat --format='%s' <file>",
  },
  {
    id: "vr-007",
    label: "No setuid binaries",
    description: "Warns if setuid binaries are found in rootfs (potential security concern in untrusted images)",
    appliesTo: ["rootfs"],
    severity: "warning",
    check: "Custom permission scan",
  },
  {
    id: "vr-008",
    label: "Kernel modules compatible",
    description: "If kernel modules directory exists, verify they match the configured guest kernel version",
    appliesTo: ["rootfs"],
    severity: "warning",
    check: "tar -tzf <file> | grep 'lib/modules/' | head -1",
  },
];

// ─── Simulated API functions ─────────────────────────────────────────────

export async function simulateDelay(ms = 600): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchSandboxes(): Promise<Sandbox[]> {
  await simulateDelay(400);
  return MOCK_SANDBOXES;
}

export async function fetchSandboxById(id: string): Promise<Sandbox | undefined> {
  await simulateDelay(200);
  return MOCK_SANDBOXES.find((s) => s.id === id);
}

export async function fetchImportedImages(): Promise<ImportedImage[]> {
  await simulateDelay(300);
  return MOCK_IMPORTED_IMAGES;
}

export async function fetchRuntimeConfigs(): Promise<RuntimeConfig[]> {
  await simulateDelay(250);
  return MOCK_RUNTIME_CONFIGS;
}

export async function fetchSandboxMetrics(sandboxId: string): Promise<SandboxMetrics | undefined> {
  await simulateDelay(350);
  return MOCK_METRICS[sandboxId];
}

// Validation rules indexed by image type — array-driven, no nested if/else
const ROOTFS_VALIDATIONS: Array<{ check: (f: File) => string | null; severity: "error" | "warning" }> = [
  { check: (f) => !f.name.endsWith(".tar.gz") && !f.name.endsWith(".tgz") ? "File must be a .tar.gz or .tgz archive" : null, severity: "error" },
  { check: (f) => f.size > 2 * 1024 * 1024 * 1024 ? "Rootfs exceeds 2GiB — boot performance may be degraded" : null, severity: "warning" },
  { check: (f) => f.size < 10 * 1024 * 1024 ? "Rootfs too small — likely missing required system components" : null, severity: "error" },
];

const INITRD_VALIDATIONS: Array<{ check: (f: File) => string | null; severity: "error" | "warning" }> = [
  { check: (f) => ![".img", ".cpio.gz", ".lz4"].some((ext) => f.name.endsWith(ext)) ? "Initrd file extension is unconventional — expected .img, .cpio.gz, or .lz4" : null, severity: "warning" },
  { check: (f) => f.size > 512 * 1024 * 1024 ? "Initrd exceeds 512MiB — boot performance may be degraded" : null, severity: "warning" },
  { check: (f) => f.size < 1024 * 1024 ? "Initrd too small — likely missing kata-agent or init system" : null, severity: "error" },
];

export async function validateImage(file: File, type: "rootfs" | "initrd"): Promise<{ valid: boolean; errors: string[]; warnings: string[] }> {
  await simulateDelay(1200);
  const rules = type === "rootfs" ? ROOTFS_VALIDATIONS : INITRD_VALIDATIONS;
  const errors: string[] = [];
  const warnings: string[] = [];

  rules.forEach(({ check, severity }) => {
    const msg = check(file);
    if (msg) (severity === "error" ? errors : warnings).push(msg);
  });

  return { valid: errors.length === 0, errors, warnings };
}

export async function importImage(
  name: string,
  type: "rootfs" | "initrd",
  file: File,
  hypervisorCompat: string[]
): Promise<ImportedImage> {
  await simulateDelay(1800);
  return {
    id: `img-${Date.now()}`,
    name,
    type,
    path: `/usr/share/kata-containers/${file.name}`,
    sizeMB: Math.round(file.size / (1024 * 1024)),
    createdAt: new Date().toISOString(),
    kernelVersion: "6.1.62",
    agentVersion: "2.5.0",
    hypervisorCompat,
    validated: true,
  };
}

// ─── PXE Push (Mock) ──────────────────────────────────────────────────────

export async function checkPXEStatus(): Promise<PXEStatus> {
  await simulateDelay(400);
  return {
    dnsmasqRunning: true,
    tftpDirExists: true,
    tftpDirWritable: true,
    existingEntries: ["kata-gentoo-hardened", "kata-buildroot-minimal"],
  };
}

export async function pushViaPXE(
  image: QCrowsImage,
  config: PXEConfig
): Promise<PXEPushResult> {
  await simulateDelay(2200);

  const slug = image.metadata.name.replace(/[^a-zA-Z0-9-]/g, "-");
  const kernelDest = `${config.tftpDir}/kata/${slug}/vmlinuz`;
  const initrdDest = image.metadata.initrdIncluded
    ? `${config.tftpDir}/kata/${slug}/initrd.img`
    : null;
  const rootfsDest = `${config.tftpDir}/kata/${slug}/rootfs.squashfs`;

  return {
    success: true,
    tftpDir: config.tftpDir,
    pxeConfigPath: `${config.tftpDir}/pxelinux.cfg/${slug}`,
    kernelDest,
    initrdDest,
    rootfsDest,
    messages: [
      `Kernel copied to ${kernelDest}`,
      initrdDest ? `Initrd copied to ${initrdDest}` : "No initrd in this QCrows bundle",
      `Rootfs packed as squashfs to ${rootfsDest}`,
      `PXE config written to ${config.tftpDir}/pxelinux.cfg/${slug}`,
      `Menu entry "${config.label}" added as${config.defaultBoot ? " default" : ""}`,
      "dnsmasq configuration updated — restart dnsmasq to activate",
    ],
    errors: [],
  };
}

// ─── Initrd Regen (Mock) ──────────────────────────────────────────────────

export async function regenInitrd(
  image: QCrowsImage,
  config: Partial<InitrdRegenConfig>
): Promise<InitrdRegenResult> {
  await simulateDelay(3000);

  const detectedVmm = config.vmm || "qemu";
  const detectedFormat = config.format || "cpio-gzip";
  const detectedInitStyle = config.initStyle || "busybox";
  const moduleMatrix = VMM_MODULE_MATRIX[detectedVmm];
  const moduleCount = CORE_INITRD_MODULES.length +
    (moduleMatrix?.required.length || 0) +
    (moduleMatrix?.optional.length || 0) +
    (config.extraModules?.length || 0);

  const sizeMB = Math.round(12 + Math.random() * 20);

  return {
    success: true,
    output: config.inPlace
      ? `${image.filename} (updated in-place)`
      : `kata-initrd${detectedFormat === "cpio-gzip" ? ".img" : `.${detectedFormat.replace("cpio-", "")}`}`,
    sizeMB,
    vmm: detectedVmm,
    format: detectedFormat,
    initStyle: detectedInitStyle,
    kernelVersion: image.metadata.kernelVersion,
    moduleCount,
    messages: [
      `Extracted QCrows bundle: ${image.filename}`,
      `Detected VMM: ${detectedVmm} (from kata-runtime symlink)`,
      `Detected init style: ${detectedInitStyle} (from rootfs inspection)`,
      `Detected compression: ${detectedFormat} (from kernel config)`,
      `Installed kata-agent from rootfs: /usr/bin/kata-agent`,
      `Resolved ${moduleCount} kernel modules (${moduleMatrix?.required.length || 0} required, ${moduleMatrix?.optional.length || 0} optional for ${detectedVmm})`,
      `Generated /init (${detectedInitStyle} style)`,
      `Stripped locales, docs, man pages, debug symbols`,
      `Created ${detectedFormat} initrd: ${sizeMB}MB`,
      `Validation: 4 passed, 0 failed, 0 warnings`,
      ...(config.inPlace ? [`Updated QCrows bundle: ${image.filename}`] : []),
    ],
    errors: [],
  };
}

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
  serverIP: "192.168.1.1",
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
    description: "TFTP directory with kernel, initrd, squashfs rootfs, pxelinux config, and dnsmasq integration",
    icon: "radio",
    prerequisites: ["dnsmasq", "squashfs-tools"],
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

export async function exportQCrows(
  image: QCrowsImage,
  config: ExportConfig
): Promise<ExportResult> {
  await simulateDelay(2500);

  const slug = image.metadata.name.replace(/[^a-zA-Z0-9-]/g, "-");
  const extensions: Record<ExportFormat, string> = {
    qcow2: ".qcow2",
    iso: ".iso",
    pxe: "",
  };
  const defaultOutput = config.format === "pxe"
    ? "/srv/tftp"
    : `${slug}${extensions[config.format]}`;
  const outputPath = config.outputPath || defaultOutput;

  const rootfsMB = image.metadata.rootfsSizeMB;
  const kernelMB = image.metadata.kernelSizeMB;

  const sizeFormulas: Record<ExportFormat, () => number> = {
    qcow2: () => Math.ceil((rootfsMB + kernelMB + 512) * 1.3),
    iso:   () => Math.ceil((rootfsMB + kernelMB + 64) * 1.1),
    pxe:   () => rootfsMB + kernelMB,
  };
  const sizeMB = sizeFormulas[config.format]();

  const messagesByFormat: Record<ExportFormat, string[]> = {
    qcow2: [
      `Extracted QCrows bundle: ${image.filename}`,
      `Created qcow2 disk image: ${outputPath}`,
      `Partitioned disk: boot (${config.efi ? "GPT+ESP" : "MBR"}) + rootfs`,
      `Formatted boot partition (ext4, label=${config.bootLabel})`,
      `Installed rootfs to / (label=${config.rootLabel})`,
      `Installed kernel ${image.metadata.kernelVersion} to /boot/vmlinuz`,
      `Installed kernel config to /boot/config-${image.metadata.kernelVersion}`,
      `Configured bootloader (${config.efi ? "GRUB EFI" : "extlinux"})`,
      `Generated /etc/fstab with boot and root entries`,
      ...(image.metadata.initrdIncluded ? [`Installed initrd to /boot/initrd.img`] : []),
      `Disk size: ${sizeMB}MB (${config.diskSize || "auto"})`,
    ],
    iso: [
      `Extracted QCrows bundle: ${image.filename}`,
      `Created ISO structure: /isolinux/ + /live/ + /kata/`,
      `Installed kernel and initrd to /live/`,
      `Configured isolinux bootloader${config.efi ? " + GRUB EFI" : ""}`,
      `Packed rootfs into /live/rootfs.squashfs`,
      `Created /kata/ directory with full QCrows bundle for host deployment`,
      `Generated ISO: ${outputPath} (${sizeMB}MB)`,
      `Hybrid MBR — dd-able to USB media`,
    ],
    pxe: [
      `Extracted QCrows bundle: ${image.filename}`,
      `Created TFTP directory: ${outputPath}/kata/${slug}/`,
      `Copied kernel to ${outputPath}/kata/${slug}/vmlinuz`,
      ...(image.metadata.initrdIncluded ? [`Copied initrd to ${outputPath}/kata/${slug}/initrd.img`] : []),
      `Packed rootfs as squashfs to ${outputPath}/kata/${slug}/rootfs.squashfs`,
      `Generated pxelinux.cfg at ${outputPath}/pxelinux.cfg/${slug}`,
      `Updated dnsmasq configuration — restart dnsmasq to activate`,
    ],
  };

  return {
    success: true,
    format: config.format,
    outputPath,
    sizeMB,
    duration: Math.round(3 + Math.random() * 8),
    messages: messagesByFormat[config.format],
    errors: [],
  };
}
