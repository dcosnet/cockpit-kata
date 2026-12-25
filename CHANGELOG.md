# Changelog: cockpit-kata

## [0.7.1] - 2026-12-25

### Fixed
- `qcrows-inspect` stripped section headers with `[\[\][:space:]]`, which
  gawk only guesses at (it printed a warning on every field) and busybox
  awk reads as a different set, so no `[ section ]` matched and every
  field came out empty. It uses `[][[:space:]]`, the same on both.
  Checked against an ai-lsc 3.6.0 stack image: `qcrows-verify` passes
  11/0, `qcrows-inspect` prints every field, and SysDeck's bridge verify
  passes on the same image.
- `qcrows-inspect`'s archive listing printed `33[0;36m` around every
  member: in sed's replacement, `\0` of `\033` means "the whole match".
  Members are printed with `printf %b`.

## [0.7.0] - 2026-12-19

### Removed
- **Standalone Next.js app and mock data.** The project is a Cockpit module only.
  Removed `src/app` (pages and the `/api/kata/validate` and `/api/kata/upload`
  routes), `src/hooks`, `src/lib/db.ts`, `public/`, the root `package.json`
  (Next.js scaffold dependencies), `next.config.ts`, `components.json`,
  `eslint.config.mjs`, `postcss.config.mjs`, `tailwind.config.ts`, the root
  `tsconfig.json`, unused shadcn/ui components, `cockpit-kata/src/kata.css`
  and `cockpit-kata/src/cockpit-stub.js`. `src/lib/kata-mock.ts` is replaced
  by `src/lib/kata-types.ts` (types and constants only).
- Unused dependencies: `@radix-ui/react-accordion`, `-select`, `-slider`,
  `-tooltip`, `-toast`.
- `installer.sh --dev` (it started the removed Next.js app).

### Changed
- **Backend adapter**: every call goes through Cockpit. Outside Cockpit each
  call rejects with `BackendUnavailableError` and the views show that,
  instead of falling back to mock data. `fetchImportedImages`,
  `validateImage` and `importImage` used mock data even inside Cockpit.
- **Image import** runs on the host: the file is streamed to a private
  staging directory (`/var/tmp/cockpit-kata.*`) over Cockpit's `fsreplace1`
  channel with progress from the bridge's acks, checked there, and installed
  into `/usr/share/kata-containers` with `install`; an existing file is never
  overwritten. Each validation rule reports its own result (pass, warn, fail,
  skip). The setuid and kernel-module rules are implemented.
- **QCrows import** runs `qcrows-verify` on the uploaded archive and reads
  `metadata.toml`, `menu.toml`, `build.toml`, `kernel/config` and
  `boot-params.conf` from it. It also checks the image arch against the
  host, init and kata-agent in the archive's rootfs, and which listed
  hypervisors have a profile here (spec §3.3). Import is only offered when
  these pass. It installs kernel, kernel config, rootfs and initrd, points each
  listed hypervisor's profile at them, appends `boot-params.conf` to
  `kernel_params`, and keeps the archive in `/var/lib/kata-containers/qcrows/`,
  which the Kernel and Export views list.
- **Profiles** are read from `/etc/kata-containers/` when an override exists
  there, otherwise from `/usr/share/defaults/kata-containers/`.
- **PXE export** (`qcrows-export --format pxe`, and the PXE button) serves the
  rootfs as a gzip cpio initramfs booted with `rdinit=/sbin/init` instead of
  an NFS root. Each image gets `pxelinux.cfg/kata-NAME.cfg`; `default` is
  written only when absent or managed by `qcrows-export`. DHCP is opt-in with
  `--dhcp-range START,END,MASK` (plus `--gateway`, `--dns`); without it no
  dnsmasq file is written. `--server-ip` is optional. New `--pxe-label`.
  Addresses are validated.
- **Sandboxes**: the row menu offers Stop (`crictl stopp`), Remove
  (`crictl rmp`) and Details, with confirmation; Start, Restart and Console
  had no action. "Create Sandbox" became Refresh. Sandbox ids are checked
  before use. Columns and cards show reported values only (guest memory from
  kata-monitor, age from CRI); unknown values are "—".
- **Sandbox detail**: metrics refresh every 5 s; the Console tab gives the
  `kata-runtime exec` debug-console command instead of canned output; the
  Network tab with a fixed vsock CID is removed.
- **Metrics** parse kata-monitor's real families (`kata_hypervisor_proc_stat`,
  `kata_hypervisor_proc_status`, `kata_guest_meminfo`,
  `kata_hypervisor_netdev`, `kata_hypervisor_threads`, `kata_hypervisor_fds`),
  compute CPU as a rate between samples, refresh every 10 s, and plot totals
  over time. "kata-monitor not running" is probed separately from crictl
  errors; "Check Again" re-probes.
- **Header** shows the host name and installed kata-runtime version.
- **Installer** leaves services alone unless `--enable-services` is given,
  does not start kata-monitor, does not download a prebuilt crictl, drops the
  unmaintained Kata apt repository and COPR, writes its log with `mktemp`,
  builds with `npm ci`, and no longer `pkill`s kata-monitor on uninstall.
- **Build Guide** builds kata-agent from source at the host's runtime version
  instead of downloading a binary, leaves `/etc/resolv.conf` empty for the
  runtime to fill, edits profiles in `/etc/kata-containers`, uses HTTPS
  mirrors, and drops `apk --allow-untrusted`.
- `cockpit-kata/manifest.json` CSP: `connect-src 'self' ws: wss:`
  (kata-monitor is reached through the bridge).
- `cockpit-kata` scripts: `lint` is `tsc --noEmit`; `test` runs the new tests.

### Fixed
- **Configuration editor showed generated TOML**, not the file on disk;
  saving would have replaced the host's profile with that text. The editor
  now loads and saves the real file.
- QCrows import would have set `image =` to a rootfs tarball, which Kata
  cannot boot; only an archive's initrd is wired into the profile.
- `qcrows-verify`, `qcrows-pack`, `qcrows-export`, `qcrows-initrd-regen`:
  `grep -P` replaced with POSIX `grep -E`; on systems whose grep lacks PCRE,
  `qcrows-verify` rejected every archive ("unparseable format_version").
- `qcrows-verify` printed "FAIL: FAIL:" and "WARN: WARN:".
- `qcrows-export`: comments in `boot-params.conf` ended up on the kernel
  command line; a SHA-256 mismatch is an error instead of a warning.
- `qcrows-initrd-regen` and the Build Guide wrote `nameserver 8.8.8.8` into
  the guest; the file is left empty for the Kata runtime.
- `installer.sh --check`: `version_gte` compared the wrong way round and the
  version was read from the wrong field (Node showed as empty and passed);
  Cockpit's `Version: N` format is read.
- Unused imports across the views; webpack config referenced the deleted
  stub; harness `tsconfig.json` included the deleted `src/hooks`.

### Also in this release (unreleased work from 2026-12-18)
- `cockpit-kata/` builds the root `src/` (one tree), ships `index.html`
  (loads `../base1/cockpit.js`), and installs with `cp -r dist/.`;
  `npm run devel-install` links `~/.local/share/cockpit/kata` → `dist/`.
- Loading failures show an error instead of an endless spinner.
- Configuration keeps saved text on screen and asks before discarding
  unsaved edits.

### Tests
- `npm test`: 28 tests. Parsers (QCrows TOML subset including the
  `[ "suitable-for" ]` form `qcrows-pack` writes, kernel config, boot params,
  `kernel_params` merge, install names, Prometheus scrape). Backend against
  real commands: upload with progress, per-rule validation, import and
  duplicate refusal, delete guards, QCrows verify (good and tampered),
  QCrows import and profile update, `/etc` override precedence, PXE export
  (initramfs entry, no NFS, hand-written default left alone), library delete,
  superuser use, and rejection outside Cockpit.

## [0.6.0] and earlier

No changelog was kept; the release tarballs are in the git server.
