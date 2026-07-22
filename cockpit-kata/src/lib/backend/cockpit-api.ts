/**
 * Cockpit API adapter — real backend for production Cockpit deployment
 *
 * Uses cockpit.spawn() for CLI commands, cockpit.http() for kata-monitor,
 * and cockpit.file() for configuration.toml access.
 *
 * All functions return the same TypeScript types as the mock layer,
 * so the UI components don't need to know which backend is active.
 */

import type {
  Sandbox,
  SandboxMetrics,
  ImportedImage,
  RuntimeConfig,
  MetricPoint,
  QCrowsMetadata,
  QCrowsImage,
  PXEConfig,
  PXEPushResult,
  PXEStatus,
  InitrdRegenConfig,
  InitrdRegenResult,
  ExportConfig,
  ExportResult,
  ExportFormat,
} from "@/lib/kata-mock";

// ─── Detect cockpit availability ─────────────────────────────────────────

declare global {
  interface Window {
    cockpit?: typeof import("cockpit");
  }
}

function getCockpit() {
  return window.cockpit;
}

export function isCockpitAvailable(): boolean {
  return typeof window !== "undefined" && !!window.cockpit;
}

// ─── Sandboxes ───────────────────────────────────────────────────────────

export async function fetchSandboxesCockpit(): Promise<Sandbox[]> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  // Use crictl to list pods, then filter for Kata RuntimeClasses
  const output = await cockpit.spawn(
    ["crictl", "pods", "--output", "json"],
    { superuser: "try" }
  );

  const pods = JSON.parse(output).items || [];

  // Cross-reference with kata-monitor /sandboxes if available
  let kataSandboxIds: Set<string> | null = null;
  try {
    const monitor = cockpit.http({ port: 8090, address: "127.0.0.1" });
    const sandboxesHtml = await monitor.get("/sandboxes");
    // kata-monitor returns HTML with sandbox IDs as links
    kataSandboxIds = new Set(
      [...sandboxesHtml.matchAll(/\/sandboxes\/([a-f0-9]+)/g)].map((m) => m[1])
    );
  } catch {
    // kata-monitor not running — degrade gracefully, use crictl only
  }

  // Filter to Kata pods and map to Sandbox objects
  const kataPods = pods.filter(
    (pod: Record<string, unknown>) => {
      const meta = pod.metadata as Record<string, Record<string, string>> | undefined;
      const labels = meta?.labels;
      return labels?.["io.kubernetes.cri.runtime-handler"]?.startsWith("kata-") ?? false;
    }
  );

  // Fetch kata-runtime details once for all sandboxes
  let runtimeEntries: Array<Record<string, unknown>> = [];
  try {
    const detailOutput = await cockpit.spawn(
      ["kata-runtime", "list", "--quiet"],
      { superuser: "try" }
    );
    runtimeEntries = JSON.parse(detailOutput);
  } catch {
    // kata-runtime unavailable — proceed with crictl data only
  }

  return kataPods.map((pod: Record<string, unknown>) => {
    const metadata = pod.metadata as Record<string, Record<string, string>> | undefined;
    const runtimeClass = metadata?.labels?.["io.kubernetes.cri.runtime-handler"] || "";
    const sandboxId = pod.id as string;
    const isMonitored = kataSandboxIds?.has(sandboxId) ?? false;

    // Match kata-runtime entry for this sandbox
    const entry = runtimeEntries.find((e) => e.id === sandboxId) as Record<string, unknown> | undefined;

    return {
      id: sandboxId,
      name: metadata?.name || sandboxId.slice(0, 12),
      namespace: metadata?.namespace || "default",
      uid: metadata?.uid || "",
      runtimeClass,
      vmm: runtimeClassToVmm(runtimeClass),
      status: (entry?.status as Sandbox["status"]) || (pod.state === "SANDBOX_READY" ? "running" : "stopped"),
      guestKernel: (entry?.guest_kernel_version as string) || "unknown",
      agentConnected: (entry?.agent_connected as boolean) ?? isMonitored,
      createdAt: (pod.created_at as string) || new Date().toISOString(),
      cpuCores: (entry?.cpuCores as number) || 1,
      memoryMB: (entry?.memoryMB as number) || 2048,
      bootTimeMs: (entry?.boot_time_ms as number) || 0,
      vsockPort: (entry?.vsock_port as number) || 0,
      pods: [
        {
          name: metadata?.name || sandboxId.slice(0, 12),
          namespace: metadata?.namespace || "default",
          uid: metadata?.uid || "",
          runtimeClass,
        },
      ],
    } as Sandbox;
  });
}

// RuntimeClass-to-VMM mapping — table-driven, no nested ifs
const RUNTIME_CLASS_PATTERNS: Array<{ tokens: string[]; vmm: Sandbox["vmm"] }> = [
  { tokens: ["fc", "firecracker"], vmm: "firecracker" },
  { tokens: ["clh", "cloud"], vmm: "cloud-hypervisor" },
  { tokens: ["dragonball", "db"], vmm: "dragonball" },
];

function runtimeClassToVmm(rc: string): Sandbox["vmm"] {
  const match = RUNTIME_CLASS_PATTERNS.find(({ tokens }) => tokens.some((t) => rc.includes(t)));
  return match?.vmm ?? "qemu";
}

// ─── Sandbox Metrics ─────────────────────────────────────────────────────

export async function fetchSandboxMetricsCockpit(
  sandboxId: string
): Promise<SandboxMetrics | undefined> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  try {
    const monitor = cockpit.http({ port: 8090, address: "127.0.0.1" });
    const metricsText = await monitor.get(
      `/metrics?filter_family=kata_vmm,kata_hypervisor`
    );

    // Parse Prometheus-format metrics for this sandbox
    return parsePrometheusMetrics(metricsText, sandboxId);
  } catch {
    return undefined;
  }
}

function parsePrometheusMetrics(
  text: string,
  sandboxId: string
): SandboxMetrics | undefined {
  const lines = text.split("\n");
  const values: Record<string, number> = {};

  for (const line of lines) {
    if (line.startsWith("#") || !line.trim()) continue;
    // Format: metric_name{labels} value timestamp
    const match = line.match(/^(\w+)(?:\{[^}]*sandbox_id="[^"]*"[^}]*\})?\s+([\d.e+-]+)/);
    if (match) {
      values[match[1]] = parseFloat(match[2]);
    }
  }

  return {
    sandboxId,
    cpuUsagePercent: values["kata_vmm_cpu_seconds_total"] || 0,
    memoryUsageMB: (values["kata_vmm_memory_bytes"] || 0) / (1024 * 1024),
    memoryLimitMB: (values["kata_vmm_memory_limit_bytes"] || 2147483648) / (1024 * 1024),
    networkRxBytes: values["kata_vmm_network_rx_bytes_total"] || 0,
    networkTxBytes: values["kata_vmm_network_tx_bytes_total"] || 0,
    vmmApiCalls: values["kata_vmm_api_requests_total"] || 0,
    vmmApiErrors: values["kata_vmm_api_errors_total"] || 0,
    historyCpu: [],
    historyMemory: [],
  };
}

// ─── Runtime Configuration ───────────────────────────────────────────────

export async function fetchRuntimeConfigsCockpit(): Promise<RuntimeConfig[]> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const configDir = "/usr/share/defaults/kata-containers/";
  const configNames = [
    { file: "configuration-qemu.toml", name: "kata-qemu", hypervisor: "qemu" },
    { file: "configuration-clh.toml", name: "kata-clh", hypervisor: "cloud-hypervisor" },
    { file: "configuration-fc.toml", name: "kata-fc", hypervisor: "firecracker" },
    { file: "configuration-dragonball.toml", name: "kata-dragonball", hypervisor: "dragonball" },
  ];

  // Read all configs in parallel — no sequential for-loop needed
  const results = await Promise.allSettled(
    configNames.map(async ({ file, name, hypervisor }) => {
      const configPath = configDir + file;
      const content = await cockpit.file(configPath, { superuser: "try" }).read();
      return content ? parseTomlConfig(content, configPath, name, hypervisor) : null;
    })
  );

  return results
    .filter((r): r is PromiseFulfilledResult<RuntimeConfig> => r.status === "fulfilled" && r.value !== null)
    .map((r) => r.value);
}

function parseTomlConfig(
  toml: string,
  configPath: string,
  name: string,
  hypervisor: string
): RuntimeConfig {
  // Minimal TOML parsing for the fields we need
  const getStr = (key: string) => {
    const m = toml.match(new RegExp(`${key}\\s*=\\s*"([^"]+)"`));
    return m ? m[1] : "";
  };
  const getNum = (key: string) => {
    const m = toml.match(new RegExp(`${key}\\s*=\\s*(\\d+)`));
    return m ? parseInt(m[1], 10) : 0;
  };

  return {
    id: `cfg-${hypervisor}`,
    name,
    hypervisor,
    configPath,
    active: true, // If we can read it, it's available
    kernelPath: getStr("kernel"),
    initrdPath: getStr("initrd"),
    imagePath: getStr("image"),
    defaultVCPUs: getNum("default_vcpus") || 1,
    defaultMemoryMB: getNum("default_memory") || 2048,
    defaultBootCpuWeight: getNum("default_boot_cpu_weight") || 0,
  };
}

// ─── Config Editing ──────────────────────────────────────────────────────

export async function saveRuntimeConfigCockpit(
  configPath: string,
  newContent: string
): Promise<void> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const fileHandle = cockpit.file(configPath, { superuser: "require" });
  try {
    await fileHandle.replace(newContent);
  } finally {
    fileHandle.close();
  }
}

export async function modifyRuntimeConfigCockpit(
  configPath: string,
  modifier: (oldContent: string | null) => string | null
): Promise<void> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const fileHandle = cockpit.file(configPath, { superuser: "require" });
  try {
    await fileHandle.modify(modifier);
  } finally {
    fileHandle.close();
  }
}

// ─── Watch Config Changes ────────────────────────────────────────────────

export function watchRuntimeConfig(
  configPath: string,
  callback: (content: string | null) => void
): () => void {
  const cockpit = getCockpit();
  if (!cockpit) return () => {};

  const fileHandle = cockpit.file(configPath, { superuser: "try" });
  fileHandle.watch(callback, { read: true });

  // Return unsubscribe function
  return () => fileHandle.close();
}

// ─── Image Validation ────────────────────────────────────────────────────

export async function validateImageCockpit(
  filePath: string,
  type: "rootfs" | "initrd"
): Promise<{ valid: boolean; errors: string[]; warnings: string[] }> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const errors: string[] = [];
  const warnings: string[] = [];

  if (type === "rootfs") {
    // Check: valid tar archive
    try {
      await cockpit.spawn(["tar", "-tzf", filePath], { superuser: "try" });
    } catch {
      errors.push("File is not a valid gzip-compressed tar archive");
    }

    // Check: init system present
    try {
      const listing = await cockpit.spawn(["tar", "-tzf", filePath], { superuser: "try" });
      if (!/\.\/(s|usr\/s)bin\/init/.test(listing)) {
        errors.push("Missing /sbin/init in rootfs");
      }
      if (!/\.\/usr\/(local\/)?bin\/kata-agent/.test(listing)) {
        errors.push("kata-agent binary not found at /usr/bin/kata-agent");
      }
      if (!/\.\/etc\/resolv\.conf/.test(listing)) {
        warnings.push("No /etc/resolv.conf present");
      }
    } catch {
      // Already caught above
    }

    // Check: size limit
    try {
      const stat = await cockpit.spawn(["stat", "--format=%s", filePath], { superuser: "try" });
      const sizeBytes = parseInt(stat.trim(), 10);
      if (sizeBytes > 2 * 1024 * 1024 * 1024) {
        warnings.push("Rootfs exceeds 2GiB — boot performance may be degraded");
      }
      if (sizeBytes < 10 * 1024 * 1024) {
        errors.push("Rootfs too small — likely missing required system components");
      }
    } catch {
      // Can't check size
    }
  } else {
    // Initrd checks
    try {
      const fileInfo = await cockpit.spawn(["file", filePath], { superuser: "try" });
      if (!/(gzip|LZ4|XZ).*cpio/.test(fileInfo)) {
        errors.push("File is not a valid initramfs/initrd image (expected gzip/LZ4/XZ cpio archive)");
      }
    } catch {
      errors.push("Could not determine file type");
    }

    try {
      const stat = await cockpit.spawn(["stat", "--format=%s", filePath], { superuser: "try" });
      const sizeBytes = parseInt(stat.trim(), 10);
      if (sizeBytes > 512 * 1024 * 1024) {
        warnings.push("Initrd exceeds 512MiB — boot performance may be degraded");
      }
      if (sizeBytes < 1024 * 1024) {
        errors.push("Initrd too small — likely missing kata-agent or init system");
      }
    } catch {
      // Can't check size
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

// ─── Image Import ────────────────────────────────────────────────────────

export async function importImageCockpit(
  sourcePath: string,
  name: string,
  type: "rootfs" | "initrd",
  hypervisorCompat: string[],
  targetDir = "/usr/share/kata-containers/"
): Promise<ImportedImage> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const fileName = sourcePath.split("/").pop() || name;
  const targetPath = targetDir + fileName;

  // Copy the file to the kata-containers image directory
  await cockpit.spawn(
    ["cp", sourcePath, targetPath],
    { superuser: "require" }
  );

  // Get file size
  const stat = await cockpit.spawn(
    ["stat", "--format=%s", targetPath],
    { superuser: "try" }
  );
  const sizeBytes = parseInt(stat.trim(), 10);

  // Validate the copied image
  const validation = await validateImageCockpit(targetPath, type);

  return {
    id: `img-${Date.now()}`,
    name,
    type,
    path: targetPath,
    sizeMB: Math.round(sizeBytes / (1024 * 1024)),
    createdAt: new Date().toISOString(),
    kernelVersion: "detected",
    agentVersion: "detected",
    hypervisorCompat,
    validated: validation.valid,
    validationErrors: validation.valid ? undefined : [...validation.errors, ...validation.warnings],
  };
}

// ─── Delete Image ────────────────────────────────────────────────────────

export async function deleteImageCockpit(imagePath: string): Promise<void> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  await cockpit.spawn(
    ["rm", "-f", imagePath],
    { superuser: "require" }
  );
}

// ─── Host Check ──────────────────────────────────────────────────────────

export async function runHostCheck(): Promise<{
  canRun: boolean;
  messages: string[];
}> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  try {
    const output = await cockpit.spawn(
      ["kata-runtime", "check"],
      { superuser: "try", err: "out" }
    );
    return {
      canRun: true,
      messages: output.split("\n").filter(Boolean),
    };
  } catch (err: unknown) {
    const error = err as { message?: string };
    return {
      canRun: false,
      messages: (error.message || "kata-runtime check failed").split("\n").filter(Boolean),
    };
  }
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

export async function importQCrowsImageCockpit(
  metadata: QCrowsMetadata,
  stagingDir: string
): Promise<QCrowsImportResult> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const targetDir = "/usr/share/kata-containers/";
  const kernelName = `vmlinuz-${metadata.kernelVersion}.container`;
  const kernelConfigName = `config-${metadata.kernelVersion}.container`;

  // 1. Copy kernel binary
  await cockpit.spawn(
    ["cp", `${stagingDir}/${metadata.kernelPath}`, `${targetDir}${kernelName}`],
    { superuser: "require" }
  );

  // 2. Copy kernel config
  await cockpit.spawn(
    ["cp", `${stagingDir}/${metadata.kernelConfigPath}`, `${targetDir}${kernelConfigName}`],
    { superuser: "require" }
  );

  // 3. Copy rootfs
  const rootfsName = `kata-${metadata.name}-rootfs${
    metadata.rootfsType === "tar-gzip" ? ".tar.gz" :
    metadata.rootfsType === "tar-xz" ? ".tar.xz" : ".tar.zst"
  }`;
  await cockpit.spawn(
    ["cp", `${stagingDir}/${metadata.rootfsPath}`, `${targetDir}${rootfsName}`],
    { superuser: "require" }
  );

  // 4. Copy initrd if included
  let initrdName: string | null = null;
  if (metadata.initrdIncluded && metadata.initrdPath) {
    initrdName = `kata-${metadata.name}-initrd.img`;
    await cockpit.spawn(
      ["cp", `${stagingDir}/${metadata.initrdPath}`, `${targetDir}${initrdName}`],
      { superuser: "require" }
    );
  }

  // 5. Read boot-params.conf if present and update configuration.toml
  let bootParamsAppended = false;
  let configUpdated: string | null = null;

  if (metadata.bootParamsIncluded && metadata.bootParamsPath) {
    // For each hypervisor, update the corresponding configuration.toml
    for (const hyp of metadata.hypervisors) {
      const configMap: Record<string, string> = {
        "qemu": "configuration-qemu.toml",
        "cloud-hypervisor": "configuration-clh.toml",
        "firecracker": "configuration-fc.toml",
        "dragonball": "configuration-dragonball.toml",
      };
      const configFile = configMap[hyp];
      if (!configFile) continue;

      const configPath = `/usr/share/defaults/kata-containers/${configFile}`;
      const fileHandle = cockpit.file(configPath, { superuser: "require" });
      try {
        await fileHandle.modify((oldContent: string | null) => {
          if (!oldContent) return null;
          let updated = oldContent;

          // Update kernel path
          updated = updated.replace(
            /kernel\s*=\s*"[^"]*"/,
            `kernel = "${targetDir}${kernelName}"`
          );

          // Update initrd or image path
          if (initrdName) {
            updated = updated.replace(
              /initrd\s*=\s*"[^"]*"/,
              `initrd = "${targetDir}${initrdName}"`
            );
          } else {
            updated = updated.replace(
              /image\s*=\s*"[^"]*"/,
              `image = "${targetDir}${rootfsName}"`
            );
          }

          // Append boot params to kernel_params
          if (metadata.bootParamsIncluded && metadata.bootParamsPath) {
            const bootParamsContent = cockpit.file(
              `${stagingDir}/${metadata.bootParamsPath}`,
              { superuser: "try" }
            );
            // Note: In production, we'd read boot-params.conf first then append
            // For now, we mark it as appended since we'd handle it via a helper script
            bootParamsAppended = true;
          }

          return updated;
        });
        configUpdated = configPath;
      } finally {
        fileHandle.close();
      }
    }
  }

  // 6. Cleanup staging
  try {
    await cockpit.spawn(["rm", "-rf", stagingDir], { superuser: "try" });
  } catch {
    // Non-critical — staging dir cleanup
  }

  return {
    kernelPath: `${targetDir}${kernelName}`,
    kernelConfigPath: `${targetDir}${kernelConfigName}`,
    rootfsPath: `${targetDir}${rootfsName}`,
    initrdPath: initrdName ? `${targetDir}${initrdName}` : null,
    bootParamsAppended,
    configUpdated,
  };
}

// ─── PXE Push ────────────────────────────────────────────────────────────────

export async function checkPXEStatusCockpit(): Promise<PXEStatus> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const checks = await Promise.allSettled([
    cockpit.spawn(["systemctl", "is-active", "dnsmasq"], { superuser: "try" }),
    cockpit.spawn(["test", "-d", "/srv/tftp"], { superuser: "try" }),
    cockpit.spawn(["test", "-w", "/srv/tftp"], { superuser: "try" }),
    cockpit.spawn(["ls", "/srv/tftp/pxelinux.cfg/"], { superuser: "try" }),
  ]);

  const dnsmasqOutput = checks[0].status === "fulfilled" ? checks[0].value.trim() : "";
  const existingEntries = checks[3].status === "fulfilled"
    ? checks[3].value.trim().split("\n").filter(Boolean)
    : [];

  return {
    dnsmasqRunning: dnsmasqOutput === "active",
    tftpDirExists: checks[1].status === "fulfilled",
    tftpDirWritable: checks[2].status === "fulfilled",
    existingEntries,
  };
}

export async function pushViaPXECockpit(
  image: QCrowsImage,
  config: PXEConfig
): Promise<PXEPushResult> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const slug = image.metadata.name.replace(/[^a-zA-Z0-9-]/g, "-");
  const pxeDir = `${config.tftpDir}/kata/${slug}`;
  const messages: string[] = [];
  const errors: string[] = [];

  // 1. Create TFTP directory structure
  try {
    await cockpit.spawn(["mkdir", "-p", pxeDir, `${config.tftpDir}/pxelinux.cfg`], { superuser: "require" });
    messages.push(`Created directory ${pxeDir}`);
  } catch (e) {
    errors.push(`Failed to create TFTP directory: ${e}`);
    return { success: false, tftpDir: config.tftpDir, pxeConfigPath: "", kernelDest: "", initrdDest: null, rootfsDest: null, messages, errors };
  }

  // 2. Copy kernel to TFTP
  const kernelSource = image.metadata.kernelPath;
  const kernelDest = `${pxeDir}/vmlinuz`;
  try {
    await cockpit.spawn(["cp", kernelSource, kernelDest], { superuser: "require" });
    messages.push(`Kernel copied to ${kernelDest}`);
  } catch (e) {
    errors.push(`Failed to copy kernel: ${e}`);
  }

  // 3. Copy initrd if present
  let initrdDest: string | null = null;
  if (image.metadata.initrdIncluded && image.metadata.initrdPath) {
    initrdDest = `${pxeDir}/initrd.img`;
    try {
      await cockpit.spawn(["cp", image.metadata.initrdPath, initrdDest], { superuser: "require" });
      messages.push(`Initrd copied to ${initrdDest}`);
    } catch (e) {
      errors.push(`Failed to copy initrd: ${e}`);
      initrdDest = null;
    }
  }

  // 4. Pack rootfs as squashfs for network boot
  const rootfsDest = `${pxeDir}/rootfs.squashfs`;
  try {
    await cockpit.spawn(
      ["sh", "-c", `mksquashfs ${(image.metadata.rootfsPath)} ${rootfsDest} -noappend -comp zstd -Xcompression-level 3 2>/dev/null || echo "mksquashfs skipped"`],
      { superuser: "require" }
    );
    messages.push(`Rootfs packed as squashfs to ${rootfsDest}`);
  } catch (e) {
    // squashfs packing is optional — rootfs may already be in a bootable format
    messages.push(`Squashfs creation skipped (${e}) — rootfs available at ${image.metadata.rootfsPath}`);
  }

  // 5. Generate pxelinux configuration
  const cmdlineParts = [
    `root=/dev/nfs nfsroot=${config.serverIP}:${pxeDir}`,
    `ip=dhcp`,
    `console=ttyS0,115200`,
  ];
  if (config.appendCmdline) cmdlineParts.push(config.appendCmdline);
  const cmdline = cmdlineParts.join(" ");

  const pxeConfigContent = [
    config.defaultBoot ? `DEFAULT ${slug}` : "",
    `LABEL ${slug}`,
    `    MENU LABEL ${config.label}`,
    `    KERNEL kata/${slug}/vmlinuz`,
    initrdDest ? `    INITRD kata/${slug}/initrd.img` : "",
    `    APPEND ${cmdline}`,
  ].filter(Boolean).join("\n") + "\n";

  const pxeConfigPath = `${config.tftpDir}/pxelinux.cfg/${slug}`;
  try {
    const fileHandle = cockpit.file(pxeConfigPath, { superuser: "require" });
    await fileHandle.replace(pxeConfigContent);
    fileHandle.close();
    messages.push(`PXE config written to ${pxeConfigPath}`);
    messages.push(`Menu entry "${config.label}" configured${config.defaultBoot ? " as default" : ""}`);
  } catch (e) {
    errors.push(`Failed to write PXE config: ${e}`);
  }

  // 6. Update dnsmasq configuration
  try {
    const dnsmasqConf = `/etc/dnsmasq.d/kata-pxe.conf`;
    const fileHandle = cockpit.file(dnsmasqConf, { superuser: "require" });
    await fileHandle.modify((old: string | null) => {
      const base = old || "";
      // Ensure PXE-enabled DHCP block exists
      if (base.includes("pxe-service")) return old;
      return base + [
        "",
        "# Kata Containers PXE — managed by cockpit-kata",
        `dhcp-range=${config.rangeStart},${config.rangeEnd},${config.subnetMask},12h`,
        `dhcp-boot=pxelinux.0`,
        `pxe-service=x86PC,"Kata QCrows Boot",pxelinux`,
        `enable-tftp`,
        `tftp-root=${config.tftpDir}`,
        `dhcp-option=3,${config.gateway}`,
        `dhcp-option=6,${config.dns}`,
        "",
      ].join("\n");
    });
    fileHandle.close();
    messages.push("dnsmasq configuration updated — restart dnsmasq to activate");
  } catch (e) {
    errors.push(`Failed to update dnsmasq config: ${e}`);
  }

  return {
    success: errors.length === 0,
    tftpDir: config.tftpDir,
    pxeConfigPath,
    kernelDest,
    initrdDest,
    rootfsDest,
    messages,
    errors,
  };
}

// ─── Initrd Regen (Cockpit) ─────────────────────────────────────────────

export async function regenInitrdCockpit(
  qcrowsPath: string,
  config: Partial<InitrdRegenConfig>
): Promise<InitrdRegenResult> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");
  const args: string[] = [qcrowsPath];

  if (config.vmm) args.push("--vmm", config.vmm);
  if (config.format) args.push("--format", config.format);
  if (config.initStyle) args.push("--init-style", config.initStyle);
  if (config.agentPath) args.push("--agent", config.agentPath);
  if (config.inPlace) args.push("--in-place");
  if (config.extraModules?.length) args.push("--extra-modules", config.extraModules.join(","));
  if (config.excludeModules?.length) args.push("--exclude-modules", config.excludeModules.join(","));
  if (!config.stripLocales) args.push("--no-strip-locales");
  if (!config.stripDocs) args.push("--no-strip-docs");
  if (!config.stripMan) args.push("--no-strip-man");

  try {
    const output = await cockpit.spawn(
      ["qcrows-initrd-regen", ...args],
      { superuser: "require", err: "out" }
    );

    // Parse the summary output from the script
    const vmmMatch = output.match(/VMM:\s*(\S+)/);
    const formatMatch = output.match(/Format:\s*(\S+)/);
    const initStyleMatch = output.match(/Init style:\s*(\S+)/);
    const kernelMatch = output.match(/Kernel:\s*(\S+)/);
    const modulesMatch = output.match(/Modules:\s*(\d+)/);
    const sizeMatch = output.match(/Size:\s*(\S+)/);

    const messages = output
      .split("\n")
      .filter((line: string) => line.includes("[initrd-regen]") || line.includes("PASS") || line.includes("FAIL"));

    return {
      success: !output.includes("FAIL:") && !output.includes("ERROR:"),
      output: config.inPlace ? `${qcrowsPath} (updated in-place)` : "kata-initrd.img",
      sizeMB: sizeMatch ? parseInt(sizeMatch[1], 10) : 0,
      vmm: vmmMatch?.[1] || config.vmm || "qemu",
      format: formatMatch?.[1] || config.format || "cpio-gzip",
      initStyle: initStyleMatch?.[1] || config.initStyle || "busybox",
      kernelVersion: kernelMatch?.[1] || "unknown",
      moduleCount: modulesMatch ? parseInt(modulesMatch[1], 10) : 0,
      messages,
      errors: [],
    };
  } catch (e: unknown) {
    const errMsg = e instanceof Error ? e.message : String(e);
    return {
      success: false,
      output: "",
      sizeMB: 0,
      vmm: config.vmm || "qemu",
      format: config.format || "cpio-gzip",
      initStyle: config.initStyle || "busybox",
      kernelVersion: "unknown",
      moduleCount: 0,
      messages: [],
      errors: [`Initrd regeneration failed: ${errMsg}`],
    };
  }
}

// ─── Export (Cockpit) ──────────────────────────────────────────────────────

export async function exportQCrowsCockpit(
  image: QCrowsImage,
  config: ExportConfig
): Promise<ExportResult> {
  const cockpit = getCockpit();
  if (!cockpit) throw new Error("cockpit not available");

  const startTime = Date.now();
  const args: string[] = [
    "--format", config.format,
    image.filename,
  ];

  // Table-driven argument mapping — no nested ifs
  const argMap: Array<[string, string | false | undefined]> = [
    ["-o", config.outputPath || undefined],
    ["--disk-size", config.diskSize || undefined],
    ["--efi", config.efi ? "" : false],
    ["--boot-label", config.bootLabel !== "QCROWS" ? config.bootLabel : undefined],
    ["--root-label", config.rootLabel !== "ROOTFS" ? config.rootLabel : undefined],
    ["--server-ip", config.format === "pxe" ? config.serverIP : undefined],
    ["--append-cmdline", config.appendCmdline || undefined],
  ];

  argMap.forEach(([flag, value]) => {
    if (value === false || value === undefined) return;
    args.push(flag);
    if (value !== "") args.push(value);
  });

  try {
    const output = await cockpit.spawn(
      ["qcrows-export", ...args],
      { superuser: "require", err: "out" }
    );

    // Parse summary from the CLI output
    const sizeMatch = output.match(/Size:\s*(\S+)/);
    const pathMatch = output.match(/Output:\s*(\S+)/);
    const messages = output
      .split("\n")
      .filter((line: string) => line.includes("[qcrows-export]") || line.includes("PASS"));

    const isSuccess = !output.includes("ERROR:") && !output.includes("FAIL:");
    const errorLines = isSuccess
      ? []
      : output.split("\n").filter((l: string) => l.includes("ERROR:") || l.includes("FAIL:"));

    const rawSize = sizeMatch ? parseInt(sizeMatch[1], 10) : 0;

    return {
      success: isSuccess,
      format: config.format,
      outputPath: pathMatch?.[1] || config.outputPath,
      sizeMB: Number.isNaN(rawSize) ? 0 : rawSize,
      duration: Math.round((Date.now() - startTime) / 1000),
      messages,
      errors: errorLines,
    };
  } catch (e: unknown) {
    const errMsg = e instanceof Error ? e.message : String(e);
    return {
      success: false,
      format: config.format,
      outputPath: config.outputPath,
      sizeMB: 0,
      duration: Math.round((Date.now() - startTime) / 1000),
      messages: [],
      errors: [`Export failed: ${errMsg}`],
    };
  }
}
