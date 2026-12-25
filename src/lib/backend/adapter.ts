/**
 * Backend adapter — the single entry point the UI uses to reach the host.
 *
 * Every call runs through Cockpit (cockpit-api.ts). Outside Cockpit there is
 * no host to talk to, so each call rejects with BackendUnavailableError and
 * the screens show that state instead of data.
 */

import * as api from "./cockpit-api";

export class BackendUnavailableError extends Error {
  constructor() {
    super("This module runs inside Cockpit: open it from the Cockpit menu (Kata Containers).");
    this.name = "BackendUnavailableError";
  }
}

export const isCockpitMode = api.isCockpitAvailable;
export const archMatches = api.archMatches;

/** Wraps a Cockpit backend call so it rejects cleanly outside Cockpit. */
function live<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args: A) =>
    api.isCockpitAvailable() ? fn(...args) : Promise.reject(new BackendUnavailableError());
}

/** Message to show for a failed backend call. */
export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Sandboxes and metrics
export const fetchSandboxes = live(api.fetchSandboxesCockpit);
export const fetchSandboxById = live(async (id: string) =>
  (await api.fetchSandboxesCockpit()).find((s) => s.id === id)
);
export const fetchSandboxMetrics = live(api.fetchSandboxMetricsCockpit);
export const probeKataMonitor = live(api.probeKataMonitorCockpit);
export const stopSandbox = live(api.stopSandboxCockpit);
export const removeSandbox = live(api.removeSandboxCockpit);

// Runtime configuration
export const fetchRuntimeConfigs = live(api.fetchRuntimeConfigsCockpit);
export const saveRuntimeConfig = live(api.saveRuntimeConfigCockpit);
export const modifyRuntimeConfig = live(api.modifyRuntimeConfigCockpit);
export const watchRuntimeConfig = api.watchRuntimeConfig;

// Images (rootfs / initrd)
export const fetchImportedImages = live(api.listImportedImagesCockpit);
export const stageUpload = live(api.stageUploadCockpit);
export const discardStaging = live(api.discardStagingCockpit);
export const validateImage = live(api.validateImageCockpit);
export const importImage = live(api.importImageCockpit);
export const deleteImage = live(api.deleteImageCockpit);
export const runHostCheck = live(api.runHostCheck);
export const fetchHostInfo = live(api.hostInfoCockpit);

// QCrows archives
export const fetchQCrowsImages = live(api.listQCrowsImagesCockpit);
export const inspectQCrows = live(api.inspectQCrowsCockpit);
export const importQCrowsArchive = live(api.importQCrowsArchiveCockpit);
export const deleteQCrowsArchive = live(api.deleteQCrowsArchiveCockpit);
export const regenInitrd = live(api.regenInitrdCockpit);
export const exportQCrowsImage = live(api.exportQCrowsCockpit);

// PXE
export const checkPXEStatus = live(api.checkPXEStatusCockpit);
export const pushViaPXE = live(api.pushViaPXECockpit);

export type { PXEStatus } from "../kata-types";
export type { CheckStatus, HostInfo, ImageCheck, ImageValidation, QCrowsImportResult, QCrowsInspection, StagedFile } from "./cockpit-api";
