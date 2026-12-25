# cockpit-kata 0.7.0: a Cockpit module that only shows the host

*2026-12-19 · Jeremy Anderson, dcos.net*

cockpit-kata manages Kata Containers from Cockpit: the sandboxes running under a `kata-*` RuntimeClass, the guest images and kernels they boot, the runtime profiles, and kata-monitor's metrics. It also handles **QCrows**, a self-describing archive that bundles a guest rootfs, kernel, kernel config, initrd and boot parameters with SHA-256 hashes, so a guest image arrives with the kernel it was built for.

## One mode

Up to 0.6.0 the project carried two front ends: the Cockpit package and a standalone Next.js app with a mock data layer, used for demos. The mock layer leaked. Several views read mock data even inside Cockpit, the import wizard posted to API routes that only existed in the Next.js app and fell back to a made-up success, and the configuration editor showed TOML generated from a handful of fields instead of the file on disk. Saving that would have overwritten a real profile.

0.7.0 keeps one mode. Every view calls `src/lib/backend/adapter.ts`, every adapter call goes to Cockpit, and outside Cockpit the views say so. Values the host does not report are shown as "—".

## What happens on the host

- **Uploads** stream over Cockpit's `fsreplace1` channel into a root-only staging directory, with progress taken from the bridge's acknowledgements.
- **Rootfs and initrd checks** run there: `tar -tvf` for init, kata-agent, resolv.conf, setuid files and kernel-module versions; `file` for initrds; size bounds. Each rule reports pass, warn, fail or skip.
- **QCrows archives** go through `qcrows-verify`, an arch check against the host, and the init/kata-agent checks on their rootfs. Import installs the parts into `/usr/share/kata-containers`, points each listed hypervisor's profile at the new kernel and initrd, appends the archive's boot parameters to `kernel_params`, and keeps the archive in a library the Kernel and Export views read. It never points `image =` at a tarball, because Kata boots that setting as a raw disk.
- **Sandboxes** come from `crictl pods`; Stop and Remove run `crictl stopp` / `crictl rmp`.
- **Metrics** come from kata-monitor's documented families, with CPU computed as a rate between samples.

All commands use fixed argument arrays, and changes ask Cockpit for administrative access.

## PXE without NFS

`qcrows-export --format pxe` packs the rootfs as a gzip cpio initramfs and boots it with `rdinit=/sbin/init`, so a PXE client runs the image from RAM with no network filesystem. DHCP is opt-in: only `--dhcp-range` writes a dnsmasq file, and a hand-written `pxelinux.cfg/default` is left alone.

## Smaller fixes worth knowing

- The QCrows tools used `grep -P`; on a grep built without PCRE, `qcrows-verify` rejected every archive. They use POSIX `grep -E` now.
- The initrd tool and the build guide wrote a public DNS resolver into guests. The file is left empty for the Kata runtime to fill.
- The build guide builds kata-agent from source at the host's runtime version.
- The installer does not enable services unless asked, does not download prebuilt binaries, and its version check now compares in the right direction.

## Tested

`npm test` runs 28 tests. The backend tests drive `cockpit-api.ts` through a stand-in for cockpit.js that runs the real commands (`tar`, `install`, `qcrows-verify`, `qcrows-export`) against an archive built by `qcrows-pack`, with host paths redirected into a temporary directory.
