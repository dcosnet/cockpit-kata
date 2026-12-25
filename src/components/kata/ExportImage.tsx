"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  HardDrive,
  Disc,
  Radio,
  Download,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Package,
} from "lucide-react";
import {
  EXPORT_DEFAULTS,
  EXPORT_FORMAT_OPTIONS,
  type QCrowsImage,
  type ExportConfig,
  type ExportResult,
  type ExportFormat,
} from "@/lib/kata-types";
import { errorText, exportQCrowsImage, fetchQCrowsImages } from "@/lib/backend/adapter";

const FORMAT_ICONS: Record<ExportFormat, React.ElementType> = {
  qcow2: HardDrive,
  iso: Disc,
  pxe: Radio,
};

const FORMAT_COLORS: Record<ExportFormat, string> = {
  qcow2: "text-blue-400",
  iso: "text-amber-400",
  pxe: "text-violet-400",
};

const DEFAULT_OUTPUT_PATHS: Record<ExportFormat, (slug: string) => string> = {
  qcow2: (slug) => `/var/tmp/${slug}.qcow2`,
  iso: (slug) => `/var/tmp/${slug}.iso`,
  pxe: () => "/srv/tftp",
};

const USAGE_HINTS: Record<ExportFormat, (outputPath: string) => string> = {
  qcow2: (p) => `qemu-system-x86_64 -m 1G -smp 2 -drive file=${p},format=qcow2 -enable-kvm`,
  iso: (p) => `dd if=${p} of=/dev/sdX bs=4M status=progress && sync`,
  pxe: (p) => `ls ${p}/pxelinux.0  # syslinux boot loader must be in the TFTP root`,
};

export function ExportImage() {
  const [images, setImages] = useState<QCrowsImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState<QCrowsImage | null>(null);
  const [config, setConfig] = useState<ExportConfig>({ ...EXPORT_DEFAULTS });
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    fetchQCrowsImages()
      .then((data) => {
        setImages(data);
        if (data.length > 0) setSelectedImage(data[0]);
      })
      .catch((err: unknown) => {
        setFetchError(err instanceof Error ? err.message : "Failed to load images");
      })
      .finally(() => setLoading(false));
  }, []);

  const handleExport = async () => {
    if (!selectedImage) return;
    setExporting(true);
    setResult(null);
    try {
      const res = await exportQCrowsImage(selectedImage, config);
      setResult(res);
    } catch (err: unknown) {
      setResult({
        success: false,
        format: config.format,
        outputPath: config.outputPath,
        sizeMB: 0,
        duration: 0,
        messages: [],
        errors: [errorText(err)],
      });
    } finally {
      setExporting(false);
    }
  };

  const updateConfig = (patch: Partial<ExportConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    setResult(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-red-400">
        <XCircle className="h-8 w-8 mb-3" />
        <p className="text-sm">Failed to load images</p>
        <p className="text-xs text-slate-500 mt-1">{fetchError}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Image selector sidebar */}
      <div className="w-64 border-r border-slate-700/50 bg-[#0c1222] flex flex-col">
        <div className="px-3 py-3 border-b border-slate-700/50">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            QCrows Images
          </h3>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-2 space-y-1">
            {images.map((img) => (
              <button
                key={img.id}
                onClick={() => {
                  setSelectedImage(img);
                  setResult(null);
                }}
                className={cn(
                  "flex flex-col w-full rounded-md px-3 py-2.5 text-left transition-colors",
                  selectedImage?.id === img.id
                    ? "bg-slate-700/60 text-white"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                )}
              >
                <span className="text-sm font-medium truncate">{img.metadata.name}</span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  {img.metadata.kernelVersion} &middot; {img.metadata.arch}
                </span>
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-auto p-6 space-y-6">
        {selectedImage ? (
          <>
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-100">
                  Export {selectedImage.metadata.name}
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  Convert QCrows image to bootable format for deployment
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="border-slate-600 text-slate-400 text-[11px]">
                  v{selectedImage.metadata.version}
                </Badge>
                <Badge variant="outline" className="border-slate-600 text-slate-400 text-[11px]">
                  {selectedImage.metadata.arch}
                </Badge>
              </div>
            </div>

            {/* Image summary card */}
            <Card className="bg-slate-800/40 border-slate-700/50">
              <CardContent className="p-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <span className="text-slate-500 text-xs">Kernel</span>
                    <p className="text-slate-200 font-medium">{selectedImage.metadata.kernelVersion}</p>
                  </div>
                  <div>
                    <span className="text-slate-500 text-xs">Rootfs</span>
                    <p className="text-slate-200 font-medium">{selectedImage.metadata.rootfsSizeMB}MB</p>
                  </div>
                  <div>
                    <span className="text-slate-500 text-xs">Initrd</span>
                    <p className="text-slate-200 font-medium">
                      {selectedImage.metadata.initrdIncluded ? selectedImage.metadata.initrdType : "None"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 text-xs">Hypervisors</span>
                    <p className="text-slate-200 font-medium">
                      {selectedImage.metadata.hypervisors.join(", ")}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Format selector */}
            <div>
              <h3 className="text-sm font-medium text-slate-300 mb-3">Target Format</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {EXPORT_FORMAT_OPTIONS.map((fmt) => {
                  const Icon = FORMAT_ICONS[fmt.id];
                  const isActive = config.format === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      onClick={() => updateConfig({ format: fmt.id })}
                      className={cn(
                        "flex flex-col items-start rounded-lg border p-4 text-left transition-all",
                        isActive
                          ? "border-blue-500/60 bg-blue-500/10 ring-1 ring-blue-500/30"
                          : "border-slate-700/50 bg-slate-800/30 hover:border-slate-600 hover:bg-slate-800/50"
                      )}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <Icon className={cn("h-5 w-5", isActive ? FORMAT_COLORS[fmt.id] : "text-slate-500")} />
                        <span className={cn("text-sm font-medium", isActive ? "text-slate-100" : "text-slate-300")}>
                          {fmt.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed mb-2">{fmt.description}</p>
                      <div className="flex flex-wrap gap-1">
                        {fmt.prerequisites.map((pkg) => (
                          <Badge key={pkg} variant="outline" className="text-[9px] px-1.5 py-0 border-slate-700 text-slate-500">
                            {pkg}
                          </Badge>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Configuration section */}
            <Card className="bg-slate-800/40 border-slate-700/50">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-slate-300">
                  Export Configuration
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Output path */}
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label className="text-xs text-slate-400 text-right">Output Path</Label>
                  <div className="col-span-3">
                    <Input
                      placeholder={
                        DEFAULT_OUTPUT_PATHS[config.format](
                          selectedImage.metadata.name.replace(/[^a-zA-Z0-9-]/g, "-")
                        )
                      }
                      value={config.outputPath}
                      onChange={(e) => updateConfig({ outputPath: e.target.value })}
                      className="h-8 text-sm bg-slate-900/50 border-slate-700"
                    />
                  </div>
                </div>

                {/* Format-specific options */}
                {config.format === "qcow2" && (
                  <>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label className="text-xs text-slate-400 text-right">Disk Size</Label>
                      <div className="col-span-3">
                        <Input
                          placeholder="Auto (1.3x rootfs + 512MB)"
                          value={config.diskSize}
                          onChange={(e) => updateConfig({ diskSize: e.target.value })}
                          className="h-8 text-sm bg-slate-900/50 border-slate-700"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label className="text-xs text-slate-400 text-right">EFI Boot</Label>
                      <div className="col-span-3 flex items-center gap-2">
                        <Switch
                          checked={config.efi}
                          onCheckedChange={(checked) => updateConfig({ efi: checked })}
                        />
                        <span className="text-xs text-slate-500">
                          {config.efi ? "GPT + ESP partition layout" : "MBR partition layout"}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label className="text-xs text-slate-400 text-right">Boot Label</Label>
                      <div className="col-span-3">
                        <Input
                          value={config.bootLabel}
                          onChange={(e) => updateConfig({ bootLabel: e.target.value })}
                          className="h-8 text-sm bg-slate-900/50 border-slate-700 w-32"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label className="text-xs text-slate-400 text-right">Root Label</Label>
                      <div className="col-span-3">
                        <Input
                          value={config.rootLabel}
                          onChange={(e) => updateConfig({ rootLabel: e.target.value })}
                          className="h-8 text-sm bg-slate-900/50 border-slate-700 w-32"
                        />
                      </div>
                    </div>
                  </>
                )}

                {config.format === "iso" && (
                  <>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label className="text-xs text-slate-400 text-right">EFI Boot</Label>
                      <div className="col-span-3 flex items-center gap-2">
                        <Switch
                          checked={config.efi}
                          onCheckedChange={(checked) => updateConfig({ efi: checked })}
                        />
                        <span className="text-xs text-slate-500">
                          {config.efi ? "GRUB EFI + isolinux" : "isolinux only (hybrid MBR)"}
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {config.format === "pxe" && (
                  <>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label className="text-xs text-slate-400 text-right">TFTP server IP</Label>
                      <div className="col-span-3">
                        <Input
                          value={config.serverIP}
                          onChange={(e) => updateConfig({ serverIP: e.target.value })}
                          placeholder="optional: only used in a dnsmasq dhcp-boot line"
                          className="h-8 text-sm bg-slate-900/50 border-slate-700 w-72"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Common: append cmdline */}
                <div className="grid grid-cols-4 items-start gap-4">
                  <Label className="text-xs text-slate-400 text-right pt-1">Append Cmdline</Label>
                  <div className="col-span-3">
                    <Textarea
                      placeholder="Extra kernel command-line parameters (e.g. console=ttyS0,115200)"
                      value={config.appendCmdline}
                      onChange={(e) => updateConfig({ appendCmdline: e.target.value })}
                      className="text-xs bg-slate-900/50 border-slate-700 min-h-[60px]"
                      rows={2}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Export button */}
            <div className="flex items-center gap-3">
              <Button
                onClick={handleExport}
                disabled={exporting}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {exporting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Exporting...
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 mr-2" />
                    Export as {config.format.toUpperCase()}
                  </>
                )}
              </Button>
              {result && !result.success && (
                <Button
                  variant="outline"
                  onClick={() => setResult(null)}
                  className="text-slate-400 border-slate-700"
                >
                  Dismiss
                </Button>
              )}
            </div>

            {/* Result display */}
            {result && (
              <Card className={cn(
                "border",
                result.success ? "border-emerald-700/50 bg-emerald-900/10" : "border-red-700/50 bg-red-900/10"
              )}>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    {result.success ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-5 w-5 text-red-400" />
                    )}
                    <CardTitle className="text-sm font-medium">
                      {result.success ? "Export Complete" : "Export Failed"}
                    </CardTitle>
                    {result.success && (
                      <Badge variant="outline" className="border-emerald-700 text-emerald-400 text-[10px] ml-2">
                        {result.duration}s
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {result.success && (
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <span className="text-slate-500 text-xs">Output</span>
                        <p className="text-slate-200 font-mono text-xs">{result.outputPath}</p>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs">Size</span>
                        <p className="text-slate-200">{result.sizeMB}MB</p>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs">Format</span>
                        <p className="text-slate-200 uppercase">{result.format}</p>
                      </div>
                    </div>
                  )}

                  {result.messages.length > 0 && (
                    <div className="space-y-1">
                      {result.messages.map((msg, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs">
                          <ChevronRight className="h-3 w-3 text-slate-600 mt-0.5 shrink-0" />
                          <span className="text-slate-400">{msg}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {result.errors.length > 0 && (
                    <div className="space-y-1">
                      {result.errors.map((err, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs">
                          <XCircle className="h-3 w-3 text-red-500 mt-0.5 shrink-0" />
                          <span className="text-red-400">{err}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Usage hints — format-specific */}
                  {result.success && (
                    <div className="mt-3 pt-3 border-t border-slate-700/30">
                      <p className="text-xs text-slate-500 mb-1">Next step:</p>
                      <code className="text-xs text-slate-300 bg-slate-900/50 px-2 py-1 rounded block">
                        {USAGE_HINTS[result.format](result.outputPath)}
                      </code>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-500">
            <Package className="h-12 w-12 mb-3 text-slate-700" />
            <p className="text-sm">No QCrows images imported</p>
            <p className="text-xs mt-1">Import a QCrows image first, then export to a bootable format</p>
          </div>
        )}
      </div>
    </div>
  );
}
