# Quick Start: Cockpit Kata Containers

This guide installs the module into Cockpit on a host that runs Kata Containers. The module has no server of its own: Cockpit serves it and runs every host command through its bridge, so it only works when opened from Cockpit.

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Install with the installer](#2-install-with-the-installer)
3. [Install by hand](#3-install-by-hand)
4. [Verify the installation](#4-verify-the-installation)
5. [Common issues](#5-common-issues)
6. [Next steps](#6-next-steps)

---

## 1. Prerequisites

| Requirement | Version | Notes |
|------------|---------|-------|
| Cockpit | 286+ | `cockpit-bridge --version` |
| kata-runtime | 2.5+ | [Kata install docs](https://github.com/kata-containers/kata-containers/blob/main/docs/install/README.md) |
| containerd | 1.6+ | CRI runtime |
| crictl | 1.25+ | needed by the Sandboxes view |
| KVM | enabled | firmware VT-x/AMD-V + kernel module |
| Node.js / npm | 18+ / 9+ | building the module only |
| tar, cpio, gzip, file | any | import checks and PXE export |
| kata-monitor | any | Metrics view (optional) |

Check KVM and Kata:

```bash
ls -la /dev/kvm                       # must exist
lsmod | grep kvm                      # else: sudo modprobe kvm_intel  (or kvm_amd)
kata-runtime --version
kata-runtime check
```

---

## 2. Install with the installer

```bash
./installer.sh --check                 # prerequisites only, no changes
sudo ./installer.sh                    # packages, QCrows tools, build, deploy
```

The installer:
- installs distribution packages (cockpit, nodejs, npm, qemu, libvirt; kata-containers on Fedora),
- installs `qcrows-pack`, `qcrows-verify`, `qcrows-inspect`, `qcrows-export` and `qcrows-initrd-regen` to `/usr/local/bin`,
- builds the module with `npm ci && npm run build` and copies `dist/` to `/usr/share/cockpit/kata`,
- creates the `kata-qemu`, `kata-clh`, `kata-fc` and `kata-dragonball` RuntimeClasses when `kubectl` is present.

It does **not** enable or start services, start kata-monitor, or download prebuilt binaries. Add `--enable-services` to enable and start `cockpit.socket`, `containerd` and `libvirtd`, or run the `systemctl enable --now …` lines it prints. Its log goes to a new `cockpit-kata-install.*.log` file in `$TMPDIR` (or `/tmp`); the path is printed at the end.

---

## 3. Install by hand

### Build and deploy

```bash
cd cockpit-kata/
npm ci
npm run build                          # dist/index.html, index.js, index.css, manifest.json
sudo mkdir -p /usr/share/cockpit/kata
sudo cp -r dist/. /usr/share/cockpit/kata/
cockpit-bridge --packages | grep kata  # expected: kata
```

### QCrows tools

```bash
sudo install -m 0755 qcrows-pack qcrows-verify qcrows-inspect qcrows-export qcrows-initrd-regen /usr/local/bin/
```

The Import, Kernel and Export views call `qcrows-verify`, `qcrows-export` and `qcrows-initrd-regen` from `PATH`.

### Development install

```bash
cd cockpit-kata/
npm ci
npm run devel-install                  # ~/.local/share/cockpit/kata → $(pwd)/dist
npm run watch                          # rebuild on change; reload the Cockpit page
```

### kata-monitor (Metrics view)

```bash
sudo kata-monitor --listen-address 127.0.0.1:8090
curl -s http://127.0.0.1:8090/metrics | head -5
```

The module reaches kata-monitor through the Cockpit bridge on `127.0.0.1:8090`.

### Cockpit

```bash
sudo systemctl enable --now cockpit.socket
# then open https://<host>:9090 and choose "Kata Containers"
```

---

## 4. Verify the installation

1. Open Cockpit (`https://<host>:9090`) and choose **Kata Containers**. The header shows the host name and the kata-runtime version (or "kata-runtime not found").
2. **Sandboxes** lists pods with a `kata-*` RuntimeClass. Without crictl the view says so.
3. **Configuration** lists the profiles found in `/etc/kata-containers/` or `/usr/share/defaults/kata-containers/`. Edit one, save (Cockpit asks for administrative access), and check the file:
   ```bash
   cat /etc/kata-containers/configuration-qemu.toml 2>/dev/null \
     || cat /usr/share/defaults/kata-containers/configuration-qemu.toml
   ```
4. **Import Image**: drop a `.qcrows.gz` made with `qcrows-pack`, run **Validate QCrows Archive**, then **Import QCrows Image**. The archive appears in the QCrows list and in the **Kernel** and **Export** views:
   ```bash
   ls /usr/share/kata-containers/ /var/lib/kata-containers/qcrows/
   ```
5. **Metrics** shows "kata-monitor is not running" until kata-monitor answers on `127.0.0.1:8090`.

Opened outside Cockpit (for example `dist/index.html` from disk), every view reports that the module runs inside Cockpit.

---

## 5. Common issues

### `cockpit-bridge --packages` doesn't show kata

```bash
ls -la /usr/share/cockpit/kata/        # index.html, index.js, index.css, manifest.json
sudo systemctl restart cockpit
```

### kata-runtime check fails

```bash
ls /dev/kvm
ls /run/containerd/containerd.sock
command -v kata-runtime && kata-runtime --version
kata-runtime check
```

### "Could not list Kata sandboxes"

The message under it is crictl's error. Common causes: crictl not installed, or no `/etc/crictl.yaml` pointing at the containerd socket:

```bash
printf 'runtime-endpoint: unix:///run/containerd/containerd.sock\n' | sudo tee /etc/crictl.yaml
sudo crictl pods
```

### QCrows import is not offered

`qcrows-verify` failed; its FAIL lines are shown in the wizard. Run it by hand for the full report:

```bash
qcrows-verify image.qcrows.gz
```

### Metrics shows "kata-monitor is not running"

```bash
sudo kata-monitor --listen-address 127.0.0.1:8090
```

### Build fails

```bash
cd cockpit-kata
rm -rf node_modules dist
npm ci && npm run lint && npm run build
```

### Blank page in Cockpit

Open the browser console on the Cockpit page and look for errors from `index.js` or CSP messages; the policy is in `cockpit-kata/manifest.json`.

---

## 6. Next steps

1. **RuntimeClass**: the installer creates them when `kubectl` is present; by hand:
   ```bash
   kubectl apply -f - <<EOF
   apiVersion: node.k8s.io/v1
   kind: RuntimeClass
   metadata:
     name: kata-qemu
   handler: kata-qemu
   EOF
   ```
2. **Run a Kata pod**:
   ```bash
   kubectl apply -f - <<EOF
   apiVersion: v1
   kind: Pod
   metadata:
     name: nginx-kata
   spec:
     runtimeClassName: kata-qemu
     containers:
       - name: nginx
         image: nginx
   EOF
   ```
3. **Build an image**: follow the **Build Guide** view (kata-agent is built from source), pack it with `qcrows-pack`, and import it.
4. **Tune profiles**: vCPU, memory and kernel parameters per hypervisor in **Configuration**.
5. **Export**: turn a library archive into qcow2, an ISO, or a PXE entry from **Export** or `qcrows-export`.
