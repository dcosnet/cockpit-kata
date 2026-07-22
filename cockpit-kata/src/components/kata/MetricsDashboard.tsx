"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Activity,
  Cpu,
  HardDrive,
  Wifi,
  Loader2,
  AlertTriangle,
  Server,
  RefreshCw,
  Radio,
} from "lucide-react";
import {
  fetchSandboxes,
  fetchSandboxMetrics,
  type Sandbox,
  type SandboxMetrics,
} from "@/lib/kata-mock";

export function MetricsDashboard() {
  const [sandboxes, setSandboxes] = useState<Sandbox[]>([]);
  const [metricsMap, setMetricsMap] = useState<Record<string, SandboxMetrics>>({});
  const [loading, setLoading] = useState(true);
  const [kataMonitorRunning, setKataMonitorRunning] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const loadData = React.useCallback(async () => {
    setLoading(true);
    const sbxData = await fetchSandboxes();
    setSandboxes(sbxData);

    const running = sbxData.filter((s) => s.status === "running");
    const metricsResults: Record<string, SandboxMetrics> = {};
    for (const sbx of running) {
      const m = await fetchSandboxMetrics(sbx.id);
      if (m) metricsResults[sbx.id] = m;
    }
    setMetricsMap(metricsResults);
    setLastRefresh(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      if (cancelled) return;
      await loadData();
    };
    init();
    return () => { cancelled = true; };
  }, [loadData]);

  const formatBytes = (bytes: number) => {
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
    return `${(bytes / 1024).toFixed(1)} KiB`;
  };

  const runningSandboxes = sandboxes.filter((s) => s.status === "running");

  // Aggregate metrics
  const totalCpu = runningSandboxes.reduce((sum, s) => {
    const m = metricsMap[s.id];
    return sum + (m?.cpuUsagePercent || 0);
  }, 0);
  const totalMemory = runningSandboxes.reduce((sum, s) => {
    const m = metricsMap[s.id];
    return sum + (m?.memoryUsageMB || 0);
  }, 0);
  const totalRx = runningSandboxes.reduce((sum, s) => {
    const m = metricsMap[s.id];
    return sum + (m?.networkRxBytes || 0);
  }, 0);
  const totalTx = runningSandboxes.reduce((sum, s) => {
    const m = metricsMap[s.id];
    return sum + (m?.networkTxBytes || 0);
  }, 0);

  // Simple sparkline component
  const Sparkline = ({ data, color }: { data: { value: number }[]; color: string }) => {
    if (data.length === 0) return null;
    const max = Math.max(...data.map((d) => d.value));
    const min = Math.min(...data.map((d) => d.value));
    const range = max - min || 1;
    const width = 120;
    const height = 28;

    const points = data
      .map((d, i) => {
        const x = (i / (data.length - 1)) * width;
        const y = height - ((d.value - min) / range) * (height - 4) - 2;
        return `${x},${y}`;
      })
      .join(" ");

    return (
      <svg width={width} height={height} className="inline-block">
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 text-emerald-400 animate-spin" />
      </div>
    );
  }

  // Empty state: kata-monitor not running
  if (!kataMonitorRunning) {
    return (
      <div className="p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <Activity className="h-4 w-4 text-emerald-400" />
          <span className="font-medium">Metrics Dashboard</span>
        </div>

        <Card className="bg-[#131c31] border-slate-700/50">
          <CardContent className="p-8 flex flex-col items-center justify-center">
            <Radio className="h-12 w-12 text-slate-600 mb-4" />
            <h3 className="text-lg font-medium text-slate-300 mb-2">
              kata-monitor is not running
            </h3>
            <p className="text-sm text-slate-500 text-center max-w-md mb-6">
              The kata-monitor daemon provides Prometheus-format metrics for
              running sandboxes. It is opt-in and must be started explicitly
              before metrics data is available.
            </p>
            <div className="bg-[#0a0f1a] rounded-md p-4 font-mono text-xs text-slate-400 border border-slate-700/30 max-w-lg w-full">
              <p className="text-slate-500"># Start kata-monitor as a standalone daemon</p>
              <p>kata-monitor --listen-address 127.0.0.1:8090</p>
              <p className="mt-2 text-slate-500"># Or deploy as a Kubernetes DaemonSet</p>
              <p>kubectl apply -f kata-monitor-daemonset.yaml</p>
            </div>
            <Button
              variant="outline"
              className="mt-4 border-slate-700 text-slate-400"
              onClick={() => setKataMonitorRunning(true)}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Check Again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <Activity className="h-4 w-4 text-emerald-400" />
          <span className="font-medium">Metrics Dashboard</span>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-emerald-700/50 text-emerald-400">
            <Radio className="h-2.5 w-2.5 mr-1" />
            kata-monitor live
          </Badge>
          <span className="text-[10px] text-slate-600">
            Last refresh: {lastRefresh.toLocaleTimeString()}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={loadData}
            className="h-7 w-7 p-0 text-slate-400 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Aggregate stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          {
            label: "Total CPU Usage",
            value: `${totalCpu.toFixed(1)}%`,
            icon: Cpu,
            color: "text-cyan-400",
            sparkData: Object.values(metricsMap).map((m) => ({
              value: m.cpuUsagePercent,
            })),
            sparkColor: "#22d3ee",
          },
          {
            label: "Total Memory",
            value:
              totalMemory >= 1024
                ? `${(totalMemory / 1024).toFixed(1)} GiB`
                : `${totalMemory.toFixed(0)} MiB`,
            icon: HardDrive,
            color: "text-violet-400",
            sparkData: Object.values(metricsMap).map((m) => ({
              value: m.memoryUsageMB,
            })),
            sparkColor: "#a78bfa",
          },
          {
            label: "Network RX",
            value: formatBytes(totalRx),
            icon: Wifi,
            color: "text-emerald-400",
            sparkData: [],
            sparkColor: "#34d399",
          },
          {
            label: "Network TX",
            value: formatBytes(totalTx),
            icon: Wifi,
            color: "text-blue-400",
            sparkData: [],
            sparkColor: "#60a5fa",
          },
        ].map((stat) => (
          <Card
            key={stat.label}
            className="bg-[#131c31] border-slate-700/50"
          >
            <CardContent className="p-4 flex items-center gap-3">
              <div
                className={cn(
                  "h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80 shrink-0",
                  stat.color
                )}
              >
                <stat.icon className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-slate-500">{stat.label}</p>
                <p className="text-lg font-semibold text-slate-100">
                  {stat.value}
                </p>
                {stat.sparkData.length > 0 && (
                  <Sparkline
                    data={stat.sparkData}
                    color={stat.sparkColor}
                  />
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Per-sandbox metrics */}
      <div className="space-y-3">
        <h3 className="text-xs font-medium text-slate-400 uppercase tracking-wider">
          Per-Sandbox Metrics
        </h3>
        {runningSandboxes.length === 0 ? (
          <div className="text-center py-8 text-slate-500">
            <Server className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p className="text-xs">No running sandboxes</p>
          </div>
        ) : (
          runningSandboxes.map((sbx) => {
            const m = metricsMap[sbx.id];
            if (!m) return null;
            return (
              <Card
                key={sbx.id}
                className="bg-[#131c31] border-slate-700/50"
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Server className="h-3.5 w-3.5 text-amber-400" />
                      <span className="text-sm font-medium text-slate-200">
                        {sbx.name}
                      </span>
                      <code className="text-[10px] text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded">
                        {sbx.runtimeClass}
                      </code>
                    </div>
                    {m.vmmApiErrors > 0 && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 border-red-700/50 text-red-400"
                      >
                        <AlertTriangle className="h-3 w-3 mr-1" />
                        {m.vmmApiErrors} API errors
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-4">
                    <div>
                      <p className="text-[10px] text-slate-500 mb-1">CPU</p>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-cyan-400">
                          {m.cpuUsagePercent.toFixed(1)}%
                        </p>
                        <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-cyan-500"
                            style={{
                              width: `${Math.min(100, m.cpuUsagePercent)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500 mb-1">Memory</p>
                      <p className="text-sm font-semibold text-violet-400">
                        {m.memoryUsageMB}{" "}
                        <span className="text-slate-600 font-normal">
                          / {m.memoryLimitMB} MiB
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500 mb-1">VMM Calls</p>
                      <p className="text-sm font-semibold text-amber-400">
                        {m.vmmApiCalls.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500 mb-1">Network</p>
                      <p className="text-xs text-slate-300">
                        <span className="text-emerald-400">
                          {formatBytes(m.networkRxBytes)}
                        </span>{" "}
                        RX /{" "}
                        <span className="text-blue-400">
                          {formatBytes(m.networkTxBytes)}
                        </span>{" "}
                        TX
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
