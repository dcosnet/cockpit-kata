"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  HardDrive,
  Clock,
  Server,
  Shield,
  Activity,
  Terminal,
  Copy,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { type Sandbox, type SandboxMetrics } from "@/lib/kata-types";
import { errorText, fetchSandboxMetrics } from "@/lib/backend/adapter";

interface SandboxDetailProps {
  sandbox: Sandbox;
  onBack: () => void;
}

const METRICS_INTERVAL_MS = 5000;

const formatBytes = (bytes: number) => {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  return `${(bytes / 1024).toFixed(1)} KiB`;
};

const TAB_CLASS = "text-xs data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-8 px-3";

function StatCard({ icon: Icon, color, label, value }: { icon: React.ElementType; color: string; label: string; value: React.ReactNode }) {
  return (
    <Card className="bg-[#131c31] border-slate-700/50">
      <CardContent className="p-4 flex items-center gap-3">
        <div className={cn("h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80", color)}>
          <Icon className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-slate-500">{label}</p>
          <div className="text-lg font-semibold text-slate-100 truncate">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function MetricCard({ label, value, color, fill }: { label: string; value: React.ReactNode; color: string; fill?: number }) {
  return (
    <Card className="bg-[#131c31] border-slate-700/50">
      <CardContent className="p-4">
        <p className="text-xs text-slate-500 mb-1">{label}</p>
        <p className={cn("text-2xl font-bold", color)}>{value}</p>
        {fill !== undefined && (
          <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full bg-current transition-all" style={{ width: `${Math.min(100, Math.max(0, fill))}%` }} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function SandboxDetail({ sandbox }: SandboxDetailProps) {
  const [metrics, setMetrics] = useState<SandboxMetrics | undefined>();
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);

  // kata-monitor gives cumulative CPU ticks, so usage needs repeated samples.
  useEffect(() => {
    if (sandbox.status !== "running") {
      setLoadingMetrics(false);
      return;
    }
    let cancelled = false;
    const sample = () =>
      fetchSandboxMetrics(sandbox.id)
        .then((m) => {
          if (cancelled) return;
          setMetrics(m);
          setMetricsError(null);
        })
        .catch((err: unknown) => !cancelled && setMetricsError(errorText(err)))
        .finally(() => !cancelled && setLoadingMetrics(false));
    sample();
    const timer = setInterval(sample, METRICS_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sandbox.id, sandbox.status]);

  const consoleCommand = `kata-runtime exec ${sandbox.id}`;

  return (
    <div className="p-6 space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={Server} color="text-cyan-400" label="Runtime" value={`${sandbox.runtimeClass} (${sandbox.vmm})`} />
        <StatCard
          icon={HardDrive}
          color="text-violet-400"
          label="Guest Memory"
          value={sandbox.memoryMB === null ? "—" : sandbox.memoryMB >= 1024 ? `${(sandbox.memoryMB / 1024).toFixed(1)} GiB` : `${sandbox.memoryMB} MiB`}
        />
        <StatCard
          icon={Clock}
          color="text-amber-400"
          label="Created"
          value={sandbox.createdAt ? new Date(sandbox.createdAt).toLocaleString() : "—"}
        />
        <StatCard
          icon={Shield}
          color="text-emerald-400"
          label="kata-monitor"
          value={
            sandbox.agentConnected ? (
              <span className="flex items-center gap-1.5 text-emerald-400"><CheckCircle2 className="h-4 w-4" /> Listed</span>
            ) : (
              <span className="flex items-center gap-1.5 text-red-400"><XCircle className="h-4 w-4" /> Not listed</span>
            )
          }
        />
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="bg-[#131c31] border border-slate-700/50 h-9 p-0.5">
          <TabsTrigger value="overview" className={TAB_CLASS}>Overview</TabsTrigger>
          <TabsTrigger value="metrics" className={TAB_CLASS}>Metrics</TabsTrigger>
          <TabsTrigger value="console" className={TAB_CLASS}>Debug Console</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <Card className="bg-[#131c31] border-slate-700/50">
            <CardHeader className="pb-3 pt-4 px-4">
              <CardTitle className="text-sm font-medium text-slate-300">Identity</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2.5">
              {[
                ["Sandbox ID", sandbox.id],
                ["UID", sandbox.uid || "—"],
                ["Name", sandbox.name],
                ["Namespace", sandbox.namespace],
                ["RuntimeClass", sandbox.runtimeClass],
                ["VMM", sandbox.vmm],
                ["Status", sandbox.status],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{label}</span>
                  <div className="flex items-center gap-1.5">
                    <code className="text-slate-300 font-mono">{value}</code>
                    <button
                      onClick={() => navigator.clipboard?.writeText(value)}
                      className="text-slate-600 hover:text-slate-400 transition-colors"
                      title={`Copy ${label}`}
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="metrics" className="space-y-4">
          {sandbox.status !== "running" ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Activity className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm">Sandbox is not running</p>
            </div>
          ) : loadingMetrics ? (
            <div className="flex items-center justify-center py-12">
              <div className="h-6 w-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : metricsError ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Activity className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm">No metrics</p>
              <p className="text-xs mt-1">{metricsError}</p>
            </div>
          ) : metrics ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard
                label="Hypervisor CPU (one core = 100%)"
                color="text-cyan-400"
                value={metrics.cpuUsagePercent === null ? "sampling…" : `${metrics.cpuUsagePercent.toFixed(1)}%`}
                fill={metrics.cpuUsagePercent ?? 0}
              />
              <MetricCard
                label="Hypervisor RSS / guest memory"
                color="text-violet-400"
                value={
                  <>
                    {metrics.memoryUsageMB.toFixed(0)}
                    <span className="text-sm font-normal text-slate-500">
                      {metrics.memoryLimitMB ? ` / ${metrics.memoryLimitMB.toFixed(0)}` : ""} MiB
                    </span>
                  </>
                }
                fill={metrics.memoryLimitMB ? (metrics.memoryUsageMB / metrics.memoryLimitMB) * 100 : undefined}
              />
              <MetricCard label="VMM threads / open fds" color="text-amber-400" value={`${metrics.vmmThreads} / ${metrics.vmmOpenFds}`} />
              <MetricCard label="Network RX" color="text-emerald-400" value={formatBytes(metrics.networkRxBytes)} />
              <MetricCard label="Network TX" color="text-blue-400" value={formatBytes(metrics.networkTxBytes)} />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Activity className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm">kata-monitor has no metrics for this sandbox yet</p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="console" className="space-y-4">
          <Card className="bg-[#131c31] border-slate-700/50">
            <CardContent className="p-4 space-y-3 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-slate-300">Guest debug console</span>
              </div>
              <p>
                Kata opens a shell inside the guest over vsock when the runtime configuration has
                <code className="mx-1 text-slate-300">debug_console_enabled = true</code>
                in its <code className="text-slate-300">[agent.kata]</code> section. Enabling it gives root in every
                new guest, so leave it off outside debugging. With it on, run as root in Cockpit&apos;s Terminal:
              </p>
              <div className="flex items-center gap-2 rounded-md bg-[#0a0f1a] border border-slate-700/30 px-3 py-2 font-mono text-slate-300">
                <span className="flex-1 break-all">{consoleCommand}</span>
                <button
                  onClick={() => navigator.clipboard?.writeText(consoleCommand)}
                  className="text-slate-600 hover:text-slate-400 transition-colors"
                  title="Copy command"
                >
                  <Copy className="h-3 w-3" />
                </button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
