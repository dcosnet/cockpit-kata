"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Boxes,
  Upload,
  BookOpen,
  Settings,
  Activity,
  Server,
  Cpu,
  Download,
  ChevronLeft,
  Menu,
} from "lucide-react";
import { SandboxList } from "./SandboxList";
import { SandboxDetail } from "./SandboxDetail";
import { ImportImage } from "./ImportImage";
import { BuildGuide } from "./BuildGuide";
import { Configuration } from "./Configuration";
import { MetricsDashboard } from "./MetricsDashboard";
import { KernelDetail } from "./KernelDetail";
import { ExportImage } from "./ExportImage";
import type { Sandbox } from "@/lib/kata-types";
import { fetchHostInfo, type HostInfo } from "@/lib/backend/adapter";

type View = "sandboxes" | "import" | "kernel" | "export" | "guide" | "configuration" | "metrics";

const NAV_ITEMS: { id: View; label: string; icon: React.ElementType }[] = [
  { id: "sandboxes", label: "Sandboxes", icon: Boxes },
  { id: "import", label: "Import Image", icon: Upload },
  { id: "kernel", label: "Kernel", icon: Cpu },
  { id: "export", label: "Export", icon: Download },
  { id: "guide", label: "Build Guide", icon: BookOpen },
  { id: "configuration", label: "Configuration", icon: Settings },
  { id: "metrics", label: "Metrics", icon: Activity },
];

export function KataModule() {
  const [activeView, setActiveView] = useState<View>("sandboxes");
  const [selectedSandbox, setSelectedSandbox] = useState<Sandbox | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [host, setHost] = useState<HostInfo | null>(null);

  useEffect(() => {
    fetchHostInfo().then(setHost, () => setHost(null));
  }, []);

  const handleSelectSandbox = (sandbox: Sandbox) => {
    setSelectedSandbox(sandbox);
    setActiveView("sandboxes");
  };

  const handleBackToList = () => {
    setSelectedSandbox(null);
  };

  const handleNavigate = (view: View) => {
    setActiveView(view);
    if (view !== "sandboxes") {
      setSelectedSandbox(null);
    }
  };

  return (
    <div className="flex h-screen bg-[#0f172a] text-slate-100 overflow-hidden">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-slate-700/50 bg-[#0c1222] transition-all duration-200",
          sidebarCollapsed ? "w-16" : "w-56"
        )}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-3 h-14 border-b border-slate-700/50">
          <Server className="h-5 w-5 text-emerald-400 shrink-0" />
          {!sidebarCollapsed && (
            <span className="font-semibold text-sm tracking-tight truncate">
              Kata Containers
            </span>
          )}
        </div>

        {/* Nav Items */}
        <ScrollArea className="flex-1 py-2">
          <nav className="space-y-0.5 px-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.id === activeView &&
                (item.id !== "sandboxes" || !selectedSandbox);
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavigate(item.id)}
                  className={cn(
                    "flex items-center gap-2.5 w-full rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-slate-700/60 text-white"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </ScrollArea>

        {/* Collapse toggle */}
        <div className="border-t border-slate-700/50 p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="w-full justify-center text-slate-400 hover:text-slate-200"
          >
            {sidebarCollapsed ? (
              <Menu className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="flex items-center justify-between h-14 px-6 border-b border-slate-700/50 bg-[#0f172a]">
          <div className="flex items-center gap-3">
            {selectedSandbox && activeView === "sandboxes" ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleBackToList}
                  className="text-slate-400 hover:text-white h-7 px-2"
                >
                  Sandboxes
                </Button>
                <span className="text-slate-600">/</span>
                <span className="text-sm font-medium text-slate-200">
                  {selectedSandbox.name}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] px-1.5 py-0",
                    selectedSandbox.status === "running"
                      ? "border-emerald-600 text-emerald-400"
                      : selectedSandbox.status === "error"
                      ? "border-red-600 text-red-400"
                      : "border-slate-600 text-slate-400"
                  )}
                >
                  {selectedSandbox.status}
                </Badge>
              </div>
            ) : (
              <h1 className="text-sm font-semibold text-slate-200">
                {NAV_ITEMS.find((n) => n.id === activeView)?.label}
              </h1>
            )}
          </div>
          <div className="flex items-center gap-2">
            {host && (
              <>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px]",
                    host.kataVersion ? "border-emerald-700 text-emerald-400" : "border-amber-700 text-amber-400"
                  )}
                >
                  {host.kataVersion ? `kata-runtime ${host.kataVersion}` : "kata-runtime not found"}
                </Badge>
                <Badge variant="outline" className="border-slate-600 text-slate-400 text-[10px]">
                  host: {host.hostname}
                </Badge>
              </>
            )}
          </div>
        </header>

        {/* Content area */}
        <div className="flex-1 overflow-auto">
          {activeView === "sandboxes" && (
            <>
              {selectedSandbox ? (
                <SandboxDetail
                  sandbox={selectedSandbox}
                  onBack={handleBackToList}
                />
              ) : (
                <SandboxList onSelectSandbox={handleSelectSandbox} />
              )}
            </>
          )}
          {activeView === "import" && <ImportImage />}
          {activeView === "kernel" && <KernelDetail />}
          {activeView === "export" && <ExportImage />}
          {activeView === "guide" && <BuildGuide />}
          {activeView === "configuration" && <Configuration />}
          {activeView === "metrics" && <MetricsDashboard />}
        </div>
      </main>
    </div>
  );
}
