# cockpit-kata: Cockpit package build

This folder builds the Cockpit package from the application code in `../src`. It holds only the entry point, styles, build and test configuration.

## Commands

```bash
npm ci                  # install build dependencies from package-lock.json
npm run lint            # typecheck: tsc --noEmit
npm test                # compile tests to .test-build/ and run them with node --test
npm run build           # production bundle in dist/
npm run watch           # rebuild on change
npm run devel-install   # ~/.local/share/cockpit/kata → dist/ (per-user Cockpit package)
npm run devel-uninstall
```

## System install

```bash
npm run build
sudo mkdir -p /usr/share/cockpit/kata
sudo cp -r dist/. /usr/share/cockpit/kata/
cockpit-bridge --packages | grep kata
```

## Layout

```
cockpit-kata/
├── manifest.json        # Cockpit manifest: menu entry, CSP, minimum Cockpit version
├── webpack.config.js    # bundles src/index.tsx and ../src into dist/
├── package.json         # scripts and dependencies
├── tsconfig.json        # typecheck of src/ and ../src
├── tsconfig.test.json   # CommonJS build of ../src/lib and test/ for node --test
├── cockpit.d.ts         # types for the cockpit.js APIs the module uses
├── src/
│   ├── index.html       # the page Cockpit opens; loads ../base1/cockpit.js, index.css, index.js
│   ├── index.tsx        # mounts KataModule from ../src/components/kata
│   └── globals.css      # Tailwind base
├── test/
│   ├── parsers.test.ts  # QCrows TOML, kernel config, boot params, Prometheus parsing
│   └── backend.test.ts  # cockpit-api.ts against real commands and a real QCrows archive
└── dist/                # build output (index.html, index.js, index.css, manifest.json)
```

## Backend

`../src/lib/backend/adapter.ts` is the only module the views import for host access. Each call goes to `cockpit-api.ts`, which uses `window.cockpit` (defined by `cockpit.js`, which Cockpit serves). Without `window.cockpit` every call rejects with `BackendUnavailableError` and the views say that the module runs inside Cockpit. There is no mock data.

`test/backend.test.ts` provides `window.cockpit` with `spawn`, `file`, `channel` and `http` implemented on `child_process` and `fs`. Host paths the backend uses (`/usr/share/kata-containers`, `/etc/kata-containers`, `/var/lib/kata-containers`, `/var/tmp/cockpit-kata.*`, `/srv/tftp`, ...) are redirected into a temporary directory, so the tests run real `tar`, `install`, `qcrows-verify` and `qcrows-export` without touching the system. A kernel image is needed for the QCrows fixture: `QCROWS_TEST_KERNEL=/path/to/vmlinuz`, or the first `/boot/vmlinuz-*`.

## Content Security Policy

`manifest.json` allows `connect-src 'self' ws: wss:` (Cockpit's channel), inline styles, and `data:` images. kata-monitor is reached through `cockpit.http()` on the bridge, so it needs no CSP entry.

## Relation to Cockpit Machines

Same patterns: list view to detail view, per-row action menus, summary cards. Differences: Kata sandboxes follow pod lifecycles (created by the kubelet, so the menu offers Stop, Remove and Details), images are rootfs/initrd/QCrows rather than disk images, configuration is TOML, and the console is Kata's `kata-runtime exec` debug console rather than VNC.
