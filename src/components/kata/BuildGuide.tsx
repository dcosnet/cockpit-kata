"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Package,
  FileArchive,
  CheckCircle2,
  Circle,
  Terminal,
  Copy,
  AlertTriangle,
  Lightbulb,
} from "lucide-react";

type GuideType = "rootfs" | "initrd";

interface BuildStep {
  title: string;
  description: string;
  commands: string[];
  notes?: string;
  warnings?: string;
}

const ROOTFS_STEPS: BuildStep[] = [
  {
    title: "Choose a base distribution",
    description:
      "Select a minimal Linux distribution as the rootfs base. Alpine, Debian minimal, and Ubuntu cloud images are common choices. The key requirement is that the distribution can boot inside a VM with a custom kernel and that you can install the kata-agent into it.",
    commands: [
      "# Option A: Alpine Linux (smallest, ~5MiB rootfs)",
      "mkdir rootfs && cd rootfs",
      "docker export $(docker create alpine:3.18) | tar -xf -",
      "",
      "# Option B: Debian minimal (~80MiB rootfs)",
      "debootstrap --variant=minbase bookworm rootfs https://deb.debian.org/debian",
      "",
      "# Option C: Ubuntu cloud (~120MiB rootfs)",
      "cloud-localds rootfs.img ubuntu-22.04-server-cloudimg-amd64.img",
    ],
    notes: "Alpine produces the smallest images but has musl libc; some workloads may need glibc. Debian/Ubuntu provide glibc but are larger.",
  },
  {
    title: "Install the kata-agent",
    description:
      "The kata-agent is the in-guest process that communicates with the host-side runtime over vsock. Without it, the host cannot manage containers inside the VM. The agent must be installed at /usr/bin/kata-agent (or /usr/local/bin/kata-agent) and a systemd service must be enabled.",
    commands: [
      "# Build kata-agent from source at the version the host runtime runs",
      "KATA_VERSION=$(kata-runtime --version | sed -n 's/^kata-runtime *: *//p')",
      "git clone --depth 1 --branch \"${KATA_VERSION}\" https://github.com/kata-containers/kata-containers.git",
      "make -C kata-containers/src/agent LIBC=gnu",
      "AGENT=$(find kata-containers/src/agent/target -path '*/release/kata-agent' -type f | head -1)",
      "install -D -m 0755 \"$AGENT\" rootfs/usr/bin/kata-agent",
      "",
      "# Install the systemd service unit",
      "cat > rootfs/etc/systemd/system/kata-containers.target << 'EOF'",
      "[Unit]",
      "Description=kata containers target",
      "Requires=multi-user.target",
      "After=multi-user.target",
      "EOF",
      "",
      "cat > rootfs/etc/systemd/system/kata-agent.service << 'EOF'",
      "[Unit]",
      "Description=kata-agent",
      "Requires=kata-containers.target",
      "After=kata-containers.target",
      "",
      "[Service]",
      "ExecStart=/usr/bin/kata-agent",
      "Restart=always",
      "RestartSec=1",
      "",
      "[Install]",
      "WantedBy=kata-containers.target",
      "EOF",
      "",
      "# Enable the agent service (chroot into the rootfs)",
      "chroot rootfs /bin/bash -c 'systemctl enable kata-agent.service'",
    ],
    warnings: "The agent version must match the host-side runtime version. Mismatched versions may cause vsock communication failures or missing API methods.",
  },
  {
    title: "Configure the init system",
    description:
      "Kata VMs boot with a custom kernel that expects /sbin/init to exist. For systemd-based rootfs images, this is typically a symlink already. For Alpine (OpenRC), ensure /sbin/init points to the correct init binary. The kata-agent service must start after the base init system brings up the minimum required services.",
    commands: [
      "# Verify /sbin/init exists and is executable",
      "ls -la rootfs/sbin/init",
      "",
      "# For systemd-based systems, verify the default target",
      "chroot rootfs /bin/bash -c 'systemctl get-default'",
      "",
      "# For OpenRC (Alpine), ensure init points to /sbin/openrc-init",
      "ln -sf /sbin/openrc-init rootfs/sbin/init 2>/dev/null || true",
    ],
  },
  {
    title: "Configure networking and DNS",
    description:
      "Kata attaches a virtio-net interface and the runtime writes the pod's DNS settings into the guest at sandbox start. The rootfs only needs an /etc/resolv.conf file the agent can replace: leave it empty rather than baking in a resolver.",
    commands: [
      "# An empty file the Kata runtime fills in per sandbox",
      ": > rootfs/etc/resolv.conf",
    ],
  },
  {
    title: "Strip and optimize the rootfs",
    description:
      "Remove unnecessary packages, documentation, and caches to minimize image size. Smaller rootfs images boot faster and use less memory. A practical rootfs should be under 500MiB uncompressed; the compressed tarball should target under 200MiB.",
    commands: [
      "# Remove unnecessary packages (Debian/Ubuntu)",
      "chroot rootfs apt-get purge -y \\",
      "  perl doc-debian manpages info \\",
      "  vim-tiny nano fdisk parted",
      "chroot rootfs apt-get autoremove -y",
      "chroot rootfs apt-get clean",
      "",
      "# Remove caches and documentation",
      "rm -rf rootfs/usr/share/doc/*",
      "rm -rf rootfs/usr/share/man/*",
      "rm -rf rootfs/var/cache/apt/*",
      "rm -rf rootfs/var/lib/apt/lists/*",
      "",
      "# Remove unnecessary files (all distros)",
      "rm -rf rootfs/usr/share/info/*",
      "rm -rf rootfs/usr/share/locale/*",
      "find rootfs -name '*.pyc' -delete",
      "find rootfs -name '__pycache__' -type d -exec rm -rf {} +",
    ],
  },
  {
    title: "Package as tarball",
    description:
      "Create a gzip-compressed tar archive of the rootfs. This is the format that Kata's configuration.toml references as the 'image' path for hypervisors that use rootfs-based boot (Cloud Hypervisor, Firecracker). The tarball must be created from inside the rootfs directory so paths are relative.",
    commands: [
      "# Create the tarball (must be relative paths from inside rootfs)",
      "cd rootfs",
      "tar -czf ../kata-rootfs.tar.gz .",
      "cd ..",
      "",
      "# Verify the tarball",
      "tar -tzf kata-rootfs.tar.gz | head -20",
      "ls -lh kata-rootfs.tar.gz",
      "",
      "# Move to kata-containers image directory",
      "sudo mv kata-rootfs.tar.gz /usr/share/kata-containers/",
    ],
  },
];

const INITRD_STEPS: BuildStep[] = [
  {
    title: "Compile the guest kernel",
    description:
      "Kata requires a custom guest kernel compiled with specific configuration options for VM isolation. The kernel must have virtio drivers, vsock support, and be configured for minimal boot time. Use the kata-containers kernel config as a starting point rather than building one from scratch.",
    commands: [
      "# Clone the kata-containers kernel configuration",
      "git clone --depth 1 https://github.com/kata-containers/kata-containers",
      "cd kata-containers/tools/packaging/kernel",
      "",
      "# Download and configure the kernel",
      "./build-kernel.sh setup",
      "./build-kernel.sh build",
      "",
      "# The resulting vmlinuz will be in:",
      "ls -lh kata-vmlinuz.*",
    ],
    notes: "The default kernel config disables unnecessary subsystems (sound, USB, Bluetooth) and enables virtio, vsock, and DAX for shared memory. For Firecracker, use the vmlinux (uncompressed) format; for QEMU/CLH, use vmlinuz (compressed).",
  },
  {
    title: "Build the initramfs rootfs",
    description:
      "Create a minimal rootfs that will be embedded in the initrd image. This is similar to the rootfs tarball approach but much smaller — typically under 40MiB. The initramfs rootfs only needs the kata-agent, a minimal init, and essential utilities for boot. Alpine's package manager (apk) is ideal for building small initramfs images.",
    commands: [
      "# Create initramfs rootfs structure",
      "mkdir -p initrd-rootfs/{bin,sbin,etc,proc,sys,dev,usr/bin,usr/sbin,lib,lib64}",
      "",
      "# Install Alpine base (minimal); put Alpine's signing keys",
      "# (https://alpinelinux.org/keys/) in initrd-rootfs/etc/apk/keys first",
      "apk -X https://dl-cdn.alpinelinux.org/alpine/v3.20/main \\",
      "    -U --root initrd-rootfs --initdb add alpine-base",
      "",
      "# The kata-agent built from source in the rootfs step",
      "install -D -m 0755 \"$AGENT\" initrd-rootfs/usr/bin/kata-agent",
    ],
  },
  {
    title: "Configure init for initramfs boot",
    description:
      "The initrd boot path uses /init (not /sbin/init) as the entry point. Create an init script that mounts essential virtual filesystems and then execs the kata-agent. This is simpler than a full systemd setup because the initramfs environment is transient.",
    commands: [
      "# Create the /init entry point",
      "cat > initrd-rootfs/init << 'INITEOF'",
      "#!/bin/sh",
      "mount -t proc proc /proc",
      "mount -t sysfs sysfs /sys",
      "mount -t devtmpfs devtmpfs /dev",
      "mkdir -p /dev/pts /dev/shm",
      "mount -t devpts devpts /dev/pts",
      "mount -t tmpfs tmpfs /dev/shm",
      "",
      "# Start kata-agent",
      "exec /usr/bin/kata-agent",
      "INITEOF",
      "chmod +x initrd-rootfs/init",
    ],
  },
  {
    title: "Package as initrd image",
    description:
      "Create a cpio archive compressed with gzip (or lz4/xz for faster decompression). The cpio format is the standard initramfs format expected by the Linux kernel. The archive must be created from inside the rootfs directory with relative paths, just like the rootfs tarball.",
    commands: [
      "# Create the cpio archive",
      "cd initrd-rootfs",
      "find . | cpio -o -H newc | gzip -9 > ../kata-initrd.img",
      "cd ..",
      "",
      "# For faster boot, use lz4 compression (if supported by kernel)",
      "# find . | cpio -o -H newc | lz4 -l > ../kata-initrd.img",
      "",
      "# Verify the image",
      "file kata-initrd.img",
      "ls -lh kata-initrd.img",
      "",
      "# Move to kata-containers image directory",
      "sudo mv kata-initrd.img /usr/share/kata-containers/",
    ],
    notes: "gzip -9 gives best compression but slower decompression at boot. gzip -1 or lz4 trades compression ratio for faster boot times. For production, benchmark both on your target hardware.",
  },
  {
    title: "Update configuration.toml",
    description:
      "Point the Kata runtime configuration to your new kernel and initrd/rootfs images. Each hypervisor profile has its own configuration.toml. After updating the config, restart containerd (or the CRI runtime) to pick up the changes.",
    commands: [
      "# Copy the packaged profile to /etc (Kata reads /etc first; upgrades leave it alone)",
      "sudo install -D -m 0644 /usr/share/defaults/kata-containers/configuration-qemu.toml /etc/kata-containers/configuration-qemu.toml",
      "sudo vim /etc/kata-containers/configuration-qemu.toml",
      "",
      "# For initrd-based boot, set these paths:",
      "# kernel = \"/usr/share/kata-containers/kata-vmlinuz\"",
      "# initrd = \"/usr/share/kata-containers/kata-initrd.img\"",
      "",
      "# For disk-image boot (a raw image built from the rootfs by kata osbuilder):",
      "# kernel = \"/usr/share/kata-containers/kata-vmlinuz\"",
      "# image = \"/usr/share/kata-containers/kata-containers.img\"",
      "",
      "# Restart containerd to pick up config changes",
      "sudo systemctl restart containerd",
    ],
  },
];

export function BuildGuide() {
  const [guideType, setGuideType] = useState<GuideType>("rootfs");
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());

  const steps = guideType === "rootfs" ? ROOTFS_STEPS : INITRD_STEPS;

  const toggleStep = (idx: number) => {
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const copyCommand = (cmd: string) => {
    navigator.clipboard?.writeText(cmd);
  };

  const progress = (completedSteps.size / steps.length) * 100;

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      {/* Guide selector */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <BookOpen className="h-4 w-4 text-emerald-400" />
          <span className="font-medium">Image Build Guide</span>
        </div>
        <p className="text-xs text-slate-500">
          Step-by-step instructions for building Kata-compatible rootfs tarballs
          and initrd images. Follow each step in order and mark them complete as
          you progress.
        </p>

        <div className="flex gap-2">
          <button
            onClick={() => {
              setGuideType("rootfs");
              setCompletedSteps(new Set());
            }}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors",
              guideType === "rootfs"
                ? "border-emerald-600 bg-emerald-900/20 text-emerald-300"
                : "border-slate-700 bg-[#0a0f1a] text-slate-400 hover:border-slate-600"
            )}
          >
            <Package className="h-4 w-4" />
            Rootfs Tarball
          </button>
          <button
            onClick={() => {
              setGuideType("initrd");
              setCompletedSteps(new Set());
            }}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors",
              guideType === "initrd"
                ? "border-cyan-600 bg-cyan-900/20 text-cyan-300"
                : "border-slate-700 bg-[#0a0f1a] text-slate-400 hover:border-slate-600"
            )}
          >
            <FileArchive className="h-4 w-4" />
            Initrd Image
          </button>
        </div>

        {/* Progress */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Progress</span>
            <span className="text-slate-400">
              {completedSteps.size} / {steps.length} steps
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Comparison info */}
      <Card className="bg-[#131c31] border-slate-700/50">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Lightbulb className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-400 space-y-1.5">
              <p className="text-slate-300 font-medium">
                {guideType === "rootfs" ? "Rootfs" : "Initrd"} vs{" "}
                {guideType === "rootfs" ? "Initrd" : "Rootfs"} — when to use which?
              </p>
              {guideType === "rootfs" ? (
                <>
                  <p>
                    <strong className="text-slate-200">Rootfs tarballs</strong> are
                    used by Cloud Hypervisor and Firecracker backends. They provide a
                    full filesystem that is mounted as a block device, supporting
                    larger images with more packages. Boot time is typically 150-350ms.
                  </p>
                  <p>
                    <strong className="text-slate-200">Initrd images</strong> are
                    used by QEMU and Dragonball backends. They are loaded directly
                    into RAM by the kernel, providing faster boot for small images
                    but limited by available memory. Boot time is typically 100-200ms.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong className="text-slate-200">Initrd images</strong> are
                    loaded directly into RAM — faster boot but size-constrained. Use
                    for QEMU and Dragonball backends where minimal footprint matters.
                  </p>
                  <p>
                    <strong className="text-slate-200">Rootfs tarballs</strong> are
                    mounted as block devices — slower boot but no practical size limit.
                    Use for Cloud Hypervisor and Firecracker backends where you need
                    more packages in the guest.
                  </p>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Steps */}
      <div className="space-y-4">
        {steps.map((step, idx) => {
          const isComplete = completedSteps.has(idx);
          return (
            <Card
              key={idx}
              className={cn(
                "bg-[#131c31] border transition-colors",
                isComplete
                  ? "border-emerald-700/30 bg-emerald-900/5"
                  : "border-slate-700/50"
              )}
            >
              <CardContent className="p-4 space-y-3">
                {/* Step header */}
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => toggleStep(idx)}
                    className="mt-0.5 shrink-0"
                  >
                    {isComplete ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Circle className="h-5 w-5 text-slate-600 hover:text-slate-400 transition-colors" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className="text-[9px] px-1.5 py-0 border-slate-600 text-slate-400"
                      >
                        Step {idx + 1}
                      </Badge>
                      <h3
                        className={cn(
                          "text-sm font-medium",
                          isComplete
                            ? "text-emerald-300 line-through decoration-emerald-700"
                            : "text-slate-200"
                        )}
                      >
                        {step.title}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </div>

                {/* Commands */}
                <div className="ml-8 rounded-md bg-[#0a0f1a] border border-slate-700/30 overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-700/30">
                    <div className="flex items-center gap-1.5">
                      <Terminal className="h-3 w-3 text-slate-500" />
                      <span className="text-[10px] text-slate-500">Terminal</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-5 text-[10px] text-slate-500 hover:text-slate-300 px-1.5"
                      onClick={() =>
                        copyCommand(step.commands.filter((c) => c && !c.startsWith("#")).join("\n"))
                      }
                    >
                      <Copy className="h-3 w-3 mr-1" />
                      Copy
                    </Button>
                  </div>
                  <div className="p-3 font-mono text-xs leading-relaxed overflow-x-auto">
                    {step.commands.map((cmd, i) => (
                      <div key={i} className="flex">
                        {cmd.startsWith("#") ? (
                          <span className="text-slate-600">{cmd}</span>
                        ) : cmd === "" ? (
                          <br />
                        ) : (
                          <span className="text-slate-300">{cmd}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                {step.notes && (
                  <div className="ml-8 flex items-start gap-2 text-xs text-cyan-400 bg-cyan-900/10 rounded px-3 py-2">
                    <Lightbulb className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{step.notes}</span>
                  </div>
                )}

                {/* Warnings */}
                {step.warnings && (
                  <div className="ml-8 flex items-start gap-2 text-xs text-amber-400 bg-amber-900/10 rounded px-3 py-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{step.warnings}</span>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Quick reference */}
      <Card className="bg-[#131c31] border-slate-700/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-slate-200">
            Quick Reference: File Requirements
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5" />
                Rootfs Tarball
              </h4>
              <ul className="text-[11px] text-slate-400 space-y-1">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Format: gzip-compressed tar (.tar.gz)
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Must contain /sbin/init
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Must contain /usr/bin/kata-agent
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Must contain /etc/resolv.conf
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Recommended max: 2GiB compressed
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Used by: CLH, Firecracker
                </li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="text-xs font-medium text-cyan-400 flex items-center gap-1.5">
                <FileArchive className="h-3.5 w-3.5" />
                Initrd Image
              </h4>
              <ul className="text-[11px] text-slate-400 space-y-1">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Format: gzip/lz4/xz cpio archive
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Must contain /init entry point
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Must contain /usr/bin/kata-agent
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Must mount proc/sys/dev in /init
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Recommended max: 512MiB
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-slate-500" />
                  Used by: QEMU, Dragonball
                </li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
