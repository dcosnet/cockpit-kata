"use client";

import React, { useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Settings,
  CheckCircle2,
  XCircle,
  Copy,
  Loader2,
  FileText,
  Server,
  Cpu,
  HardDrive,
  Edit3,
  Save,
  X,
  RotateCcw,
  AlertTriangle,
  Eye,
  Code,
} from "lucide-react";
import { fetchRuntimeConfigs, type RuntimeConfig } from "@/lib/kata-mock";
import { saveRuntimeConfig } from "@/lib/backend/adapter";

// ─── Mock TOML content generator ────────────────────────────────────────
// In cockpit mode, this would come from cockpit.file().read()
// In mock mode, we generate representative TOML from the RuntimeConfig

function generateMockToml(config: RuntimeConfig): string {
  const hypervisorSection = config.hypervisor === "qemu"
    ? `[hypervisor.qemu]
path = "/usr/bin/qemu-system-x86_64"
kernel = "${config.kernelPath}"
${config.initrdPath ? `initrd = "${config.initrdPath}"` : `image = "${config.imagePath}"`}
machine_type = "pc"
default_vcpus = ${config.defaultVCPUs}
default_memory = ${config.defaultMemoryMB}
default_max_vcpus = 16
default_max_memory = 32768
disable_image = false
hot_plug_vfio = "root-port"
pcie_root_port = 0
firmware = ""
machine_accelerators = ""
${config.hypervisor === "qemu" ? `enable_vhost_user_store = true
vhost_user_store_path = "/var/run/kata-containers/vhost-user/"
file_backed_mem_root_dir = "/dev/shm/"
guest_hook_path = "/usr/share/oci/hooks/"` : ""}`
    : config.hypervisor === "cloud-hypervisor"
    ? `[hypervisor.cloud-hypervisor]
path = "/usr/bin/cloud-hypervisor"
kernel = "${config.kernelPath}"
${config.imagePath ? `image = "${config.imagePath}"` : `initrd = "${config.initrdPath}"`}
default_vcpus = ${config.defaultVCPUs}
default_memory = ${config.defaultMemoryMB}
default_max_vcpus = 16
default_max_memory = 32768
disable_image = false
hot_plug_vfio = "root-port"
pcie_root_port = 0`
    : config.hypervisor === "firecracker"
    ? `[hypervisor.firecracker]
path = "/usr/bin/jailer"
kernel = "${config.kernelPath}"
${config.imagePath ? `image = "${config.imagePath}"` : `initrd = "${config.initrdPath}"`}
default_vcpus = ${config.defaultVCPUs}
default_memory = ${config.defaultMemoryMB}
default_max_vcpus = 4
default_max_memory = 8192
disable_image = false
jailer_path = "/usr/bin/jailer"
firecracker_path = "/usr/bin/firecracker"`
    : `[hypervisor.dragonball]
path = "/usr/bin/dragonball"
kernel = "${config.kernelPath}"
${config.initrdPath ? `initrd = "${config.initrdPath}"` : `image = "${config.imagePath}"`}
default_vcpus = ${config.defaultVCPUs}
default_memory = ${config.defaultMemoryMB}
default_max_vcpus = 16
default_max_memory = 32768`;

  return `# Kata Containers Configuration
# Runtime: ${config.name}
# Hypervisor: ${config.hypervisor}
# Path: ${config.configPath}
#
# This file is in TOML format. Edit with care.
# Changes take effect after restarting containerd:
#   sudo systemctl restart containerd

[runtime]
enable_debug = false
enable_tracing = false
disable_new_netns = false
disable_guest_seccomp = false
guest_hook_path = "/usr/share/oci/hooks/"
interception_network = false

${hypervisorSection}

[agent]
enable_tracing = false
trace_type = ""
trace_mode = ""

[netmon]
enable = false
`;
}

export function Configuration() {
  const [configs, setConfigs] = useState<RuntimeConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedConfig, setSelectedConfig] = useState<string | null>(null);

  // Config editor state
  const [editMode, setEditMode] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [originalContent, setOriginalContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Live reload (cockpit.file().watch() equivalent)
  const [liveContent, setLiveContent] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<"structured" | "raw">("structured");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const data = await fetchRuntimeConfigs();
      if (!cancelled) {
        setConfigs(data);
        setSelectedConfig(data[0]?.id || null);
        setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const activeConfig = configs.find((c) => c.id === selectedConfig);

  // When active config changes, update live content
  useEffect(() => {
    if (activeConfig) {
      const toml = generateMockToml(activeConfig);
      setLiveContent(toml);
      if (!editMode) {
        setEditContent(toml);
        setOriginalContent(toml);
      }
    }
  }, [activeConfig, editMode]);

  const handleEdit = () => {
    if (!liveContent) return;
    setEditContent(liveContent);
    setOriginalContent(liveContent);
    setEditMode(true);
    setSaveError(null);
    setSaveSuccess(false);
    setViewTab("raw");
  };

  const handleSave = async () => {
    if (!activeConfig) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveRuntimeConfig(activeConfig.configPath, editContent);
      setSaveSuccess(true);
      setOriginalContent(editContent);
      setLiveContent(editContent);
      setTimeout(() => {
        setSaveSuccess(false);
        setEditMode(false);
        setViewTab("structured");
      }, 1500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save configuration");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (editContent !== originalContent) {
      setConfirmDiscard(true);
    } else {
      setEditMode(false);
      setViewTab("structured");
    }
  };

  const handleDiscardConfirm = () => {
    setConfirmDiscard(false);
    setEditMode(false);
    setEditContent(originalContent);
    setViewTab("structured");
  };

  const hasChanges = editContent !== originalContent;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 text-emerald-400 animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center gap-2 text-sm text-slate-300">
        <Settings className="h-4 w-4 text-emerald-400" />
        <span className="font-medium">Runtime Configuration</span>
        {editMode && (
          <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-amber-700/50 text-amber-400 ml-2">
            Editing
          </Badge>
        )}
      </div>

      <p className="text-xs text-slate-500">
        View and manage Kata runtime configuration profiles. Each profile
        corresponds to a RuntimeClass in Kubernetes and defines the hypervisor
        backend, guest kernel, rootfs/initrd paths, and resource defaults.
        Configuration files are in TOML format at the paths shown below.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Config selector */}
        <div className="space-y-2">
          {configs.map((config) => (
            <button
              key={config.id}
              onClick={() => {
                if (editMode && hasChanges) {
                  setConfirmDiscard(true);
                }
                setSelectedConfig(config.id);
                if (editMode) {
                  setEditMode(false);
                  setViewTab("structured");
                }
              }}
              className={cn(
                "w-full text-left p-3 rounded-lg border transition-colors",
                selectedConfig === config.id
                  ? "border-emerald-600/50 bg-emerald-900/10"
                  : "border-slate-700/30 bg-[#0a0f1a] hover:border-slate-600"
              )}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono text-slate-200">
                    {config.name}
                  </code>
                  {config.active ? (
                    <Badge
                      variant="outline"
                      className="text-[9px] px-1.5 py-0 border-emerald-700/50 text-emerald-400"
                    >
                      active
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-[9px] px-1.5 py-0 border-slate-600 text-slate-500"
                    >
                      inactive
                    </Badge>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Hypervisor: {config.hypervisor}
              </p>
            </button>
          ))}
        </div>

        {/* Config detail */}
        {activeConfig && (
          <div className="lg:col-span-2 space-y-4">
            <Card className="bg-[#131c31] border-slate-700/50">
              <CardHeader className="pb-3 pt-4 px-4">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-slate-200 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-cyan-400" />
                    {activeConfig.name}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    {editMode ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleCancel}
                          className="h-7 text-xs text-slate-400 hover:text-slate-200"
                        >
                          <X className="h-3 w-3 mr-1" />
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={handleSave}
                          disabled={!hasChanges || saving}
                          className={cn(
                            "h-7 text-xs text-white",
                            hasChanges
                              ? "bg-emerald-600 hover:bg-emerald-700"
                              : "bg-slate-700 cursor-not-allowed"
                          )}
                        >
                          {saving ? (
                            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                          ) : saveSuccess ? (
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                          ) : (
                            <Save className="h-3 w-3 mr-1" />
                          )}
                          {saving ? "Saving..." : saveSuccess ? "Saved!" : "Save"}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleEdit}
                        className="h-7 text-xs border-slate-700 text-slate-400 hover:text-slate-200"
                      >
                        <Edit3 className="h-3 w-3 mr-1.5" />
                        Edit Config
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                {/* Save error */}
                {saveError && (
                  <div className="flex items-center gap-2 text-xs text-red-400 bg-red-900/10 rounded px-3 py-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {saveError}
                  </div>
                )}

                {/* Save success */}
                {saveSuccess && (
                  <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-900/10 rounded px-3 py-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    Configuration saved. Restart containerd to apply changes.
                  </div>
                )}

                {editMode ? (
                  /* ─── TOML Editor ────────────────────────────────────── */
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Code className="h-3.5 w-3.5 text-amber-400" />
                        <span className="text-xs font-medium text-slate-300">
                          {activeConfig.configPath}
                        </span>
                      </div>
                      {hasChanges && (
                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-amber-700/50 text-amber-400">
                          Unsaved changes
                        </Badge>
                      )}
                    </div>
                    <div className="rounded-md border border-slate-700/50 overflow-hidden">
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="w-full h-[500px] bg-[#0a0f1a] text-slate-200 font-mono text-xs p-4 resize-none focus:outline-none focus:ring-1 focus:ring-emerald-600/50 leading-relaxed"
                        spellCheck={false}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-600">
                      <span>
                        {editContent.split("\n").length} lines,{" "}
                        {editContent.length} chars
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setEditContent(originalContent)}
                          className="flex items-center gap-1 hover:text-slate-400 transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset to original
                        </button>
                        <button
                          onClick={() => navigator.clipboard?.writeText(editContent)}
                          className="flex items-center gap-1 hover:text-slate-400 transition-colors"
                        >
                          <Copy className="h-3 w-3" />
                          Copy all
                        </button>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-[11px] text-amber-400 bg-amber-900/10 rounded px-3 py-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        Changes require <code className="text-amber-300 bg-amber-900/20 px-1 rounded">sudo systemctl restart containerd</code> to take effect.
                        Invalid TOML may prevent the runtime from starting.
                      </span>
                    </div>
                  </div>
                ) : (
                  /* ─── Structured View ─────────────────────────────────── */
                  <>
                    {/* View toggle */}
                    <Tabs value={viewTab} onValueChange={(v) => setViewTab(v as "structured" | "raw")}>
                      <TabsList className="bg-[#0a0f1a] border border-slate-700/50 h-7 p-0.5">
                        <TabsTrigger
                          value="structured"
                          className="text-[10px] data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-6 px-2.5"
                        >
                          <Eye className="h-3 w-3 mr-1" />
                          Structured
                        </TabsTrigger>
                        <TabsTrigger
                          value="raw"
                          className="text-[10px] data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-6 px-2.5"
                        >
                          <Code className="h-3 w-3 mr-1" />
                          Raw TOML
                        </TabsTrigger>
                      </TabsList>

                      <TabsContent value="structured" className="mt-4 space-y-4">
                        {/* Paths */}
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                            Paths
                          </h4>
                          {[
                            { label: "Configuration File", value: activeConfig.configPath },
                            { label: "Guest Kernel", value: activeConfig.kernelPath },
                            { label: "Initrd Image", value: activeConfig.initrdPath || "(none — using rootfs image)", dim: !activeConfig.initrdPath },
                            { label: "Rootfs Image", value: activeConfig.imagePath || "(none — using initrd)", dim: !activeConfig.imagePath },
                          ].map((item) => (
                            <div key={item.label} className="flex items-center justify-between text-xs">
                              <span className="text-slate-500">{item.label}</span>
                              <div className="flex items-center gap-1.5 max-w-[60%]">
                                <code className={cn("font-mono truncate", item.dim ? "text-slate-600 italic" : "text-slate-300")}>
                                  {item.value}
                                </code>
                                {!item.dim && (
                                  <button
                                    onClick={() => navigator.clipboard?.writeText(item.value)}
                                    className="text-slate-600 hover:text-slate-400 shrink-0"
                                  >
                                    <Copy className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <Separator className="bg-slate-700/30" />

                        {/* Resources */}
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                            Default Resources
                          </h4>
                          <div className="grid grid-cols-3 gap-3">
                            <div className="bg-[#0a0f1a] rounded-lg p-3 text-center">
                              <Cpu className="h-4 w-4 text-cyan-400 mx-auto mb-1" />
                              <p className="text-lg font-semibold text-slate-200">{activeConfig.defaultVCPUs}</p>
                              <p className="text-[10px] text-slate-500">vCPU</p>
                            </div>
                            <div className="bg-[#0a0f1a] rounded-lg p-3 text-center">
                              <HardDrive className="h-4 w-4 text-violet-400 mx-auto mb-1" />
                              <p className="text-lg font-semibold text-slate-200">
                                {activeConfig.defaultMemoryMB >= 1024
                                  ? `${(activeConfig.defaultMemoryMB / 1024).toFixed(1)}G`
                                  : `${activeConfig.defaultMemoryMB}M`}
                              </p>
                              <p className="text-[10px] text-slate-500">Memory</p>
                            </div>
                            <div className="bg-[#0a0f1a] rounded-lg p-3 text-center">
                              <Server className="h-4 w-4 text-amber-400 mx-auto mb-1" />
                              <p className="text-lg font-semibold text-slate-200 capitalize">{activeConfig.hypervisor}</p>
                              <p className="text-[10px] text-slate-500">VMM</p>
                            </div>
                          </div>
                        </div>

                        <Separator className="bg-slate-700/30" />

                        {/* Boot mode */}
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                            Boot Mode
                          </h4>
                          <div className="flex items-center gap-3">
                            <Badge variant="outline" className={cn("text-xs px-2 py-0.5", activeConfig.initrdPath ? "border-cyan-700/50 text-cyan-400" : "border-slate-600 text-slate-500")}>
                              {activeConfig.initrdPath ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <XCircle className="h-3 w-3 mr-1" />}
                              Initrd
                            </Badge>
                            <Badge variant="outline" className={cn("text-xs px-2 py-0.5", activeConfig.imagePath ? "border-emerald-700/50 text-emerald-400" : "border-slate-600 text-slate-500")}>
                              {activeConfig.imagePath ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <XCircle className="h-3 w-3 mr-1" />}
                              Rootfs Image
                            </Badge>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {activeConfig.initrdPath
                              ? "This profile boots using an initrd image loaded into RAM. Faster boot, but image size is constrained by guest memory."
                              : "This profile boots using a rootfs tarball mounted as a block device. Larger images supported, slightly slower boot."}
                          </p>
                        </div>
                      </TabsContent>

                      <TabsContent value="raw" className="mt-4">
                        <div className="rounded-md border border-slate-700/30 overflow-hidden">
                          <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-700/30 bg-[#0a0f1a]">
                            <span className="text-[10px] text-slate-500 font-mono">{activeConfig.configPath}</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-5 text-[10px] text-slate-500 hover:text-slate-300 px-1.5"
                              onClick={() => liveContent && navigator.clipboard?.writeText(liveContent)}
                            >
                              <Copy className="h-3 w-3 mr-1" />
                              Copy
                            </Button>
                          </div>
                          <pre className="p-4 font-mono text-xs text-slate-400 leading-relaxed overflow-auto max-h-[500px] bg-[#0a0f1a]">
                            {liveContent || "Loading..."}
                          </pre>
                        </div>
                      </TabsContent>
                    </Tabs>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Machines module comparison */}
            <Card className="bg-[#131c31] border-slate-700/50">
              <CardHeader className="pb-3 pt-4 px-4">
                <CardTitle className="text-sm font-medium text-slate-200">
                  Cockpit Machines Module Comparison
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-700/30">
                        <th className="text-left text-slate-500 font-medium py-2 pr-4">Aspect</th>
                        <th className="text-left text-slate-500 font-medium py-2 pr-4">Machines (libvirt)</th>
                        <th className="text-left text-emerald-500 font-medium py-2">Kata (this module)</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-300">
                      {[
                        ["Backend", "libvirt via D-Bus", "kata-runtime / kata-ctl via cockpit.spawn()"],
                        ["Object model", "virDomain (persistent + transient)", "Sandbox (ephemeral, per-pod lifecycle)"],
                        ["List view", "VM name + state + VCPU/Memory", "Sandbox name + namespace + RuntimeClass + VMM"],
                        ["Create flow", "Install from ISO / URL / PXE / import disk", "Created by K8s via RuntimeClass; import images only"],
                        ["Import feature", "Import existing disk image (.qcow2, .raw)", "Import rootfs tarball + initrd image with validation"],
                        ["Config editing", "libvirt XML editor (raw XML)", "TOML configuration.toml (structured view + raw editor)"],
                        ["Metrics source", "libvirt domain stats API", "kata-monitor /metrics (Prometheus format)"],
                        ["Console access", "VNC / serial via libvirt", "kata-agent vsock console (text only)"],
                      ].map(([aspect, machines, kata], i) => (
                        <tr key={i} className="border-b border-slate-700/10">
                          <td className="py-2 pr-4 text-slate-400 font-medium">{aspect}</td>
                          <td className="py-2 pr-4">{machines}</td>
                          <td className="py-2 text-emerald-300">{kata}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Discard changes confirmation */}
      <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <DialogContent className="bg-[#131c31] border-slate-700 text-slate-200">
          <DialogHeader>
            <DialogTitle className="text-sm">Discard unsaved changes?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-400">
            You have unsaved changes to the configuration. Discarding will revert
            to the last saved version. This cannot be undone.
          </p>
          <DialogFooter className="gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDiscard(false)}
              className="text-slate-400"
            >
              Keep Editing
            </Button>
            <Button
              size="sm"
              onClick={handleDiscardConfirm}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Discard Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
