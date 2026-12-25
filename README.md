# Cockpit Kata Containers

A [Cockpit](https://cockpit-project.org/) module for managing [Kata Containers](https://katacontainers.io/): lightweight VM-based container sandboxes that give container workloads hardware-level isolation.

![Cockpit](https://img.shields.io/badge/cockpit-286%2B-blue) ![Kata](https://img.shields.io/badge/kata--runtime-2.5%2B-green) ![License](https://img.shields.io/badge/license-Apache--2.0-orange)

## What It Does

The module brings the approach of Cockpit's **machines** module (libvirt VMs) to Kata Containers:

- **Sandboxes**: list the pods that run under a `kata-*` RuntimeClass (`crictl pods`), inspect them, stop (`crictl stopp`) and remove (`crictl rmp`) them
- **Image Import**: upload rootfs tarballs, initrd images and **QCrows** archives to the host, check them, and install them into `/usr/share/kata-containers`
- **Image Export**: turn a QCrows archive into a **qcow2** disk, a bootable **ISO**, or a **PXE** network-boot entry
- **Kernel Management**: inspect the guest kernel bundled in each QCrows archive (format, config, Kata-required options, boot parameters) and rebuild its initrd
- **Initrd Regeneration**: rebuild an initrd in which kata-agent is the final process, with only the kernel modules the VMM transport needs
- **Build Guide**: step-by-step commands for building a compatible rootfs or initrd, kata-agent built from source
- **Runtime Configuration**: view and edit each profile's `configuration.toml`
- **Metrics**: per-sandbox hypervisor CPU, memory, threads and network I/O from kata-monitor

## Layout

```
cockpit-kata/                          # project root
├── README.md  quickstart.md  CHANGELOG.md  LICENSE
├── installer.sh                       # OS-aware installer (packages, build, deploy)
├── qcrows-spec.md                     # QCrows format specification
├── qcrows-pack                        # create .qcrows archives
├── qcrows-verify                      # verify an archive (files, hashes, metadata, kernel)
├── qcrows-inspect                     # print an archive's metadata
├── qcrows-export                      # export to qcow2, ISO or PXE
├── qcrows-initrd-regen                # rebuild an archive's initrd for a VMM
│
├── cockpit-kata/                      # the Cockpit package (webpack build)
│   ├── manifest.json                  # Cockpit package manifest
│   ├── package.json  package-lock.json
│   ├── webpack.config.js              # bundles ../src into dist/
│   ├── tsconfig.json                  # typecheck (npm run lint)
│   ├── tsconfig.test.json             # test build (npm test)
│   ├── cockpit.d.ts                   # types for the cockpit.js APIs used
│   ├── src/                           # index.html, index.tsx (entry), globals.css
│   └── test/                          # parser tests + backend tests on real commands
│
└── src/                               # application code
    ├── components/kata/               # KataModule shell and one component per view
    ├── components/ui/                 # shadcn/ui primitives used by the views
    └── lib/
        ├── kata-types.ts              # shared types and constants
        ├── qcrows-toml.ts             # QCrows TOML reader, kernel config, boot params
        ├── prometheus.ts              # Prometheus text parser, kata-monitor mapping
        ├── utils.ts                   # cn() class helper
        └── backend/
            ├── adapter.ts             # the only backend entry point for the UI
            └── cockpit-api.ts         # cockpit.spawn / file / channel / http calls
```

## How It Talks to the Host

Everything goes through Cockpit; there is no separate server.

| Cockpit API | Used for |
|-------------|----------|
| `cockpit.spawn()` | `crictl`, `kata-runtime`, `tar`, `install`, `find`, `qcrows-verify`, `qcrows-export`, `qcrows-initrd-regen`, always with a fixed argv (no shell) |
| `cockpit.file()` | reading and saving `configuration.toml`, reading members of an extracted archive |
| `cockpit.channel("fsreplace1")` | streaming an uploaded file to a private staging directory on the host, with progress from the bridge's acks |
| `cockpit.http()` | kata-monitor on `127.0.0.1:8090` (`/sandboxes`, `/metrics`) |

Commands that change the host run with `superuser: "require"`, so Cockpit asks for administrative access; read-only commands use `"try"`. Opened outside Cockpit (no `window.cockpit`), every view says so instead of showing data.

Paths the module writes:

| Path | Contents |
|------|----------|
| `/var/tmp/cockpit-kata.XXXXXXXX/` | upload staging (root-only, removed after import or cancel) |
| `/usr/share/kata-containers/` | imported kernels, kernel configs, rootfs tarballs, initrds |
| `/var/lib/kata-containers/qcrows/` | the QCrows library: every imported archive |
| `/etc/kata-containers/` or `/usr/share/defaults/kata-containers/` | the runtime profile that is read and edited (the `/etc` copy wins when present) |
| `/srv/tftp/` (configurable) | PXE exports |

## QCrows: Self-Describing VM Container Images

QCrows (pronounced *cue-crows*) is a container image format for VM-based runtimes such as Kata Containers. A `.qcrows` file bundles everything needed to boot a VM container into one verifiable archive.

### What's in a QCrows Archive

| Component | Required | Description |
|-----------|----------|-------------|
| `metadata.toml` | Yes | Image manifest: name, version, arch, hypervisor compatibility, kernel and initrd details |
| `menu.toml` | Yes | Menu entry for this module: label, category, init system, workload tags |
| `hashes.sha256` | Yes | SHA-256 of every file in the archive |
| `rootfs.tar.*` | Yes | Guest OS filesystem (tar.gz, tar.xz or tar.zst) |
| `kernel/` | Yes | Guest kernel binary and its `.config` |
| `initrd.*` | Optional | Initial ramdisk (cpio-gzip, cpio-lz4, cpio-xz, cpio-zstd or cramfs) |
| `boot-params.conf` | Optional | Kernel command-line parameters for this image |
| `build.toml` | Recommended | Build provenance: build system, flags, source hashes |
| `spec.md` | Optional | Build guide for reproducing the image |

### Build System Support

`qcrows-pack --from-dir` recognises the output of:

| Build System | Package Manager | Typical Use |
|-------------|----------------|-------------|
| Gentoo | Portage | Full control, hardened builds |
| Source Mage (Sorcery) | cast/dispel | Source-based, spell system |
| Buildroot | make + kconfig | Embedded, cross-compilation |
| Lunar Linux | lin/lrm | Source-based, rolling |
| LEDE / OpenWrt | opkg + make | Routers, embedded, IoT |
| BTC | custom | Custom pipeline |

### Creating a QCrows Image

```bash
# From individual build outputs (the archive is gzipped: alpine-3.20-kata.qcrows.gz)
qcrows-pack \
  --rootfs ./output/rootfs.tar.gz \
  --initrd ./output/initrd.img \
  --kernel ./output/bzImage \
  --kernel-config ./output/.config \
  --name "alpine-3.20-kata" --version "3.20.1" \
  --build-system buildroot \
  --hypervisors "qemu,cloud-hypervisor" \
  -o alpine-3.20-kata.qcrows

# From a Buildroot output directory
qcrows-pack --from-dir ./buildroot/output/ \
  --name "buildroot-kata" --build-system buildroot \
  -o buildroot-kata.qcrows

# Verify and inspect
qcrows-verify alpine-3.20-kata.qcrows.gz
qcrows-inspect alpine-3.20-kata.qcrows.gz
```

### Importing in Cockpit

1. Open **Import Image** and drop a `.qcrows` / `.qcrows.gz` file (the mode switches to QCrows on its own).
2. **Validate QCrows Archive** uploads the file to a staging directory on the host, runs `qcrows-verify` (required files, hashes, metadata, kernel format and config), then reads `metadata.toml`, `menu.toml`, `build.toml`, `kernel/config` and `boot-params.conf` from the archive.
3. Review the parsed metadata and any qcrows-verify failures. Import is only offered when verification passed.
4. **Import QCrows Image**:
   - installs the kernel, kernel config, rootfs and initrd into `/usr/share/kata-containers`;
   - for every hypervisor the archive lists that has a profile on the host, points `kernel` (and `initrd`, when the archive has one) at the new files and appends `boot-params.conf` to `kernel_params`;
   - copies the archive into the library (`/var/lib/kata-containers/qcrows/`) for the Kernel and Export views.

`image =` in a profile takes a raw disk image, never a rootfs tarball, so an archive without an initrd leaves that setting alone; rebuild one with **Kernel → Regen Initrd** first.

See [qcrows-spec.md](qcrows-spec.md) for the full format.

### Exporting QCrows Images

From the **Export** view (any archive in the library) or the CLI:

**qcow2**: partitioned disk with the rootfs installed, the kernel in `/boot` and a bootloader:
```bash
qcrows-export --format qcow2 image.qcrows.gz -o disk.qcow2
qcrows-export --format qcow2 --disk-size 2G --efi image.qcrows.gz -o disk-efi.qcow2
qemu-system-x86_64 -m 1G -smp 2 -drive file=disk.qcow2,format=qcow2 -enable-kvm
```

**ISO**: bootable live ISO with a `/kata/` directory holding kernel, rootfs and initrd:
```bash
qcrows-export --format iso image.qcrows.gz -o live.iso
qcrows-export --format iso --efi image.qcrows.gz -o live-efi.iso
```

**PXE**: kernel plus the rootfs packed as a gzip cpio initramfs (booted with `rdinit=/sbin/init`, runs from RAM), and a pxelinux entry:
```bash
qcrows-export --format pxe image.qcrows.gz -o /srv/tftp

# Also serve DHCP from this host (writes /etc/dnsmasq.d/kata-pxe.conf)
qcrows-export --format pxe --dhcp-range 192.0.2.100,192.0.2.200,255.255.255.0 \
  --gateway 192.0.2.1 image.qcrows.gz -o /srv/tftp
```

Each image gets `pxelinux.cfg/kata-NAME.cfg`; `pxelinux.cfg/default` is written only when it is absent or was written by `qcrows-export` (first line `# managed by qcrows-export`), otherwise add `INCLUDE pxelinux.cfg/kata-NAME.cfg` yourself. No DHCP configuration is touched unless `--dhcp-range` is given. `pxelinux.0` from syslinux must be in the TFTP root.

| Format | Boot Mode | Use Case | Prerequisites | UI Access |
|--------|-----------|----------|---------------|-----------|
| qcow2 | MBR/extlinux or EFI/GRUB | Standalone QEMU VM | qemu-img, parted, mkfs.ext4 | Export view |
| iso | MBR/isolinux or EFI/GRUB | Live USB, Kata deployment from media | xorriso, syslinux | Export view |
| pxe | pxelinux + initramfs | Network boot, bulk provisioning | cpio, gzip, pxelinux.0; dnsmasq for DHCP | Export view, Import view PXE button |

### Initrd Regeneration

`qcrows-initrd-regen` rebuilds the initrd of a QCrows archive for the host it runs on. Unlike `dracut` or `mkinitramfs`, the result runs kata-agent as the final process (no pivot_root) and carries only the kernel modules the VMM transport needs.

Detection:
1. **VMM**: the `kata-runtime` link and `configuration.toml` name the active hypervisor
2. **Compression**: the kernel `.config` (`CONFIG_RD_LZ4/GZIP/XZ/ZSTD`) decides the fastest supported format
3. **Init style**: `/sbin/init` (systemd), `/sbin/openrc-init` (OpenRC) or neither (busybox)
4. **kata-agent**: found at the standard rootfs paths
5. **Modules**: from the VMM matrix (QEMU: virtio-pci; Cloud Hypervisor and Firecracker: virtio-mmio; Dragonball: vsock-direct)

```bash
qcrows-initrd-regen alpine-3.20-kata.qcrows.gz
qcrows-initrd-regen alpine.qcrows.gz --vmm qemu --compress lz4
qcrows-initrd-regen alpine.qcrows.gz --in-place --vmm cloud-hypervisor
```

The **Regen Initrd** button in the Kernel view runs the same tool.

## Views in Detail

### Sandboxes

- Summary cards: total, running, sandboxes kata-monitor lists, guest memory
- Searchable table: name, namespace, RuntimeClass, VMM, status, guest memory, age
- Per-row menu: **Stop** (`crictl stopp`) for running pods, **Remove** (`crictl rmp`) for stopped ones, **Details**. Pods are started by the kubelet, so there is no Start.
- Detail view: identity, metrics refreshed every 5 s, and the guest debug console command (`kata-runtime exec <id>`, which needs `debug_console_enabled = true` in `[agent.kata]`)

Values the host does not report are shown as "—", never filled in.

### Image Import

1. **Select**: rootfs tarball, initrd image, or QCrows archive
2. **Configure**: image name and hypervisor compatibility
3. **Validate**: the file is uploaded to the host and checked there
4. **Complete**: the file is installed into `/usr/share/kata-containers` (an existing file of the same name is never overwritten) and checked again

Rootfs and initrd checks, each reported separately:

| Rule | Applies To | Severity | How |
|------|-----------|----------|-----|
| Valid tar archive | rootfs | error | `tar -tvf` |
| Init system present | rootfs | error | `sbin/init` or `usr/sbin/init` |
| kata-agent binary | rootfs | error | `usr/bin` or `usr/local/bin` |
| resolv.conf present | rootfs | warning | `etc/resolv.conf` (may be empty) |
| Valid initrd image | initrd | error | `file -b` |
| Size limits | both | error / warning | rootfs 10 MiB–2 GiB, initrd 1–512 MiB |
| setuid binaries | rootfs | warning | mode bits from the listing |
| Kernel modules | rootfs | warning | `lib/modules/<version>` names |

The image lists on the right come from the host and have delete buttons (with confirmation).

### Kernel

For every archive in the QCrows library: kernel version, format and size; the hypervisor compatibility matrix (vmlinuz for QEMU on x86_64, vmlinux for Cloud Hypervisor, Firecracker and Dragonball); Kata-required and recommended options from `kernel/config`; boot parameters with warnings for dangerous ones (for example `module.sig_enforce=0`); build provenance; the paths the import installs to; and **Regen Initrd**.

### Configuration

One entry per Kata profile found on the host (kata-qemu, kata-clh, kata-fc, kata-dragonball), read from `/etc/kata-containers/` when an override exists there, otherwise from `/usr/share/defaults/kata-containers/`. The structured view shows paths and default resources; the raw editor edits the file as it is on disk and saves it with administrative access. Restart containerd to apply.

### Metrics

kata-monitor's `/metrics`, refreshed every 10 s:
- hypervisor CPU (`kata_hypervisor_proc_stat` utime+stime, as a rate between two samples), hypervisor RSS (`kata_hypervisor_proc_status` vmrss), guest memory (`kata_guest_meminfo` mem_total), threads and open fds, network bytes (`kata_hypervisor_netdev`)
- sparklines of the totals since the view was opened
- a separate state for "kata-monitor not running", with the command to start it, and for crictl errors

## Prerequisites

| Component | Minimum Version | Purpose |
|-----------|----------------|---------|
| Cockpit | 286+ | Web management framework |
| kata-runtime | 2.5+ | Kata Containers runtime |
| containerd | 1.6+ | CRI runtime |
| crictl | 1.25+ | Sandboxes view |
| kata-monitor | any | Metrics (optional) |
| KVM | enabled | Hardware virtualization |
| Node.js / npm | 18+ | Building the module |
| tar, cpio, gzip, file | any | Import checks and PXE export |

## Install

```bash
sudo ./installer.sh                    # packages, QCrows tools, build, deploy
sudo ./installer.sh --enable-services  # same, and enable cockpit.socket, containerd, libvirtd
./installer.sh --check                 # prerequisites only
sudo ./installer.sh --uninstall
```

The installer does not enable or start services unless `--enable-services` is given, does not start kata-monitor, and does not download prebuilt binaries (crictl and kata-runtime come from the distribution or are built from source). See [quickstart.md](quickstart.md) for the manual steps.

## Development

```bash
cd cockpit-kata
npm ci
npm run lint            # tsc --noEmit
npm test                # node --test: parsers, and the backend against real tar/qcrows tools
npm run build           # dist/
npm run devel-install   # ~/.local/share/cockpit/kata → dist/
npm run watch           # rebuild on change
```

The backend tests build a real QCrows archive with `qcrows-pack` and drive `cockpit-api.ts` through a stand-in for cockpit.js that runs the real commands, with host paths redirected into a temporary directory. They need a kernel image (`QCROWS_TEST_KERNEL`, or the first `/boot/vmlinuz-*`); without one the archive tests are skipped.

## Content Security Policy

`manifest.json` allows `connect-src 'self' ws: wss:` (the Cockpit channel), `style-src 'self' 'unsafe-inline'` (React inline styles) and `img-src 'self' data:`. kata-monitor is reached through the Cockpit bridge, so its address does not appear in the policy.

## Comparison with Cockpit Machines

| Aspect | Machines Module | Kata Module |
|--------|----------------|-------------|
| Object model | Persistent libvirt VMs | Kata sandboxes (per-pod lifecycle) |
| Creation | In-module wizard | Kubernetes RuntimeClass / CRI |
| Import | Disk images (qcow2, raw) | Rootfs tarballs, initrd images, QCrows archives |
| Export | n/a | qcow2, ISO, PXE (UI and CLI) |
| Initrd rebuild | n/a | VMM-aware module selection |
| Config format | libvirt XML | TOML (configuration.toml) |
| Console | VNC | `kata-runtime exec` debug console |
| Metrics | libvirt API | kata-monitor Prometheus endpoint |
| Actions | Start / Stop / Restart / Console | Stop / Remove / Details |

## Author

Jeremy Anderson, dcos.net, info@dcos.net

## License

Apache-2.0: see [LICENSE](LICENSE).
