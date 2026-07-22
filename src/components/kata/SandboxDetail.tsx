"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArrowLeft,
  Cpu,
  HardDrive,
  Wifi,
  Clock,
  Server,
  Shield,
  Activity,
  Terminal,
  Copy,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import { fetchSandboxMetrics, type Sandbox, type SandboxMetrics } from "@/lib/kata-mock";

interface SandboxDetailProps {
  sandbox: Sandbox;
  onBack: () => void;
}

export function SandboxDetail({ sandbox, onBack }: SandboxDetailProps) {
  const [metrics, setMetrics] = useState<SandboxMetrics | undefined>();
  const [loadingMetrics, setLoadingMetrics] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const loadMetrics = async () => {
      if (sandbox.status === "running") {
        const m = await fetchSandboxMetrics(sandbox.id);
        if (!cancelled) {
          setMetrics(m);
          setLoadingMetrics(false);
        }
      } else {
        if (!cancelled) {
          setLoadingMetrics(false);
        }
      }
    };
    loadMetrics();
    return () => { cancelled = true; };
  }, [sandbox.id, sandbox.status]);

  const formatBytes = (bytes: number) => {
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
    return `${(bytes / 1024).toFixed(1)} KiB`;
  };

  return (
    <div className="p-6 space-y-5">
      {/* Overview cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="bg-[#131c31] border-slate-700/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80 text-cyan-400">
              <Cpu className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-xs text-slate-500">vCPU</p>
              <p className="text-lg font-semibold text-slate-100">{sandbox.cpuCores}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#131c31] border-slate-700/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80 text-violet-400">
              <HardDrive className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Memory</p>
              <p className="text-lg font-semibold text-slate-100">
                {sandbox.memoryMB >= 1024 ? `${(sandbox.memoryMB / 1024).toFixed(1)} GiB` : `${sandbox.memoryMB} MiB`}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#131c31] border-slate-700/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80 text-amber-400">
              <Clock className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Boot Time</p>
              <p className="text-lg font-semibold text-slate-100">
                {sandbox.bootTimeMs > 0 ? `${sandbox.bootTimeMs}ms` : "--"}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#131c31] border-slate-700/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80 text-emerald-400">
              <Shield className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Agent</p>
              <p className="text-lg font-semibold flex items-center gap-1.5">
                {sandbox.agentConnected ? (
                  <><CheckCircle2 className="h-4 w-4 text-emerald-400" /> <span className="text-emerald-400">Connected</span></>
                ) : (
                  <><XCircle className="h-4 w-4 text-red-400" /> <span className="text-red-400">Offline</span></>
                )}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="bg-[#131c31] border border-slate-700/50 h-9 p-0.5">
          <TabsTrigger
            value="overview"
            className="text-xs data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-8 px-3"
          >
            Overview
          </TabsTrigger>
          <TabsTrigger
            value="metrics"
            className="text-xs data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-8 px-3"
          >
            Metrics
          </TabsTrigger>
          <TabsTrigger
            value="network"
            className="text-xs data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-8 px-3"
          >
            Network
          </TabsTrigger>
          <TabsTrigger
            value="console"
            className="text-xs data-[state=active]:bg-slate-700/60 data-[state=active]:text-white text-slate-400 h-8 px-3"
          >
            Console
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Identity */}
            <Card className="bg-[#131c31] border-slate-700/50">
              <CardHeader className="pb-3 pt-4 px-4">
                <CardTitle className="text-sm font-medium text-slate-300">
                  Identity
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-2.5">
                {[
                  ["Sandbox ID", sandbox.id],
                  ["UID", sandbox.uid],
                  ["Name", sandbox.name],
                  ["Namespace", sandbox.namespace],
                  ["RuntimeClass", sandbox.runtimeClass],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">{label}</span>
                    <div className="flex items-center gap-1.5">
                      <code className="text-slate-300 font-mono">{value}</code>
                      <button
                        onClick={() => navigator.clipboard?.writeText(value)}
                        className="text-slate-600 hover:text-slate-400 transition-colors"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Runtime */}
            <Card className="bg-[#131c31] border-slate-700/50">
              <CardHeader className="pb-3 pt-4 px-4">
                <CardTitle className="text-sm font-medium text-slate-300">
                  Runtime
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-2.5">
                {[
                  ["VMM Backend", sandbox.vmm],
                  ["Guest Kernel", sandbox.guestKernel],
                  ["vsock Port", sandbox.vsockPort > 0 ? String(sandbox.vsockPort) : "N/A"],
                  ["Created", new Date(sandbox.createdAt).toLocaleString()],
                  ["Status", sandbox.status],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">{label}</span>
                    <span className="text-slate-300">{value}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="metrics" className="space-y-4">
          {sandbox.status !== "running" ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Activity className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm">Sandbox is not running</p>
              <p className="text-xs mt-1">Start the sandbox to view metrics</p>
            </div>
          ) : loadingMetrics ? (
            <div className="flex items-center justify-center py-12">
              <div className="h-6 w-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : metrics ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Card className="bg-[#131c31] border-slate-700/50">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500 mb-1">CPU Usage</p>
                  <p className="text-2xl font-bold text-cyan-400">{metrics.cpuUsagePercent.toFixed(1)}%</p>
                  <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cyan-500 transition-all"
                      style={{ width: `${Math.min(100, metrics.cpuUsagePercent)}%` }}
                    />
                  </div>
                </CardContent>
              </Card>
              <Card className="bg-[#131c31] border-slate-700/50">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500 mb-1">Memory</p>
                  <p className="text-2xl font-bold text-violet-400">
                    {metrics.memoryUsageMB} <span className="text-sm font-normal text-slate-500">/ {metrics.memoryLimitMB} MiB</span>
                  </p>
                  <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-violet-500 transition-all"
                      style={{ width: `${(metrics.memoryUsageMB / metrics.memoryLimitMB) * 100}%` }}
                    />
                  </div>
                </CardContent>
              </Card>
              <Card className="bg-[#131c31] border-slate-700/50">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500 mb-1">VMM API Calls</p>
                  <p className="text-2xl font-bold text-amber-400">{metrics.vmmApiCalls.toLocaleString()}</p>
                  {metrics.vmmApiErrors > 0 && (
                    <p className="text-xs text-red-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      {metrics.vmmApiErrors} errors
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card className="bg-[#131c31] border-slate-700/50">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500 mb-1">Network RX</p>
                  <p className="text-xl font-bold text-emerald-400">{formatBytes(metrics.networkRxBytes)}</p>
                </CardContent>
              </Card>
              <Card className="bg-[#131c31] border-slate-700/50">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500 mb-1">Network TX</p>
                  <p className="text-xl font-bold text-blue-400">{formatBytes(metrics.networkTxBytes)}</p>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="network" className="space-y-4">
          <Card className="bg-[#131c31] border-slate-700/50">
            <CardHeader className="pb-3 pt-4 px-4">
              <CardTitle className="text-sm font-medium text-slate-300">
                vsock Connection
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2.5">
              {[
                ["Transport", "vsock"],
                ["Port", sandbox.vsockPort > 0 ? String(sandbox.vsockPort) : "N/A"],
                ["Agent URL", sandbox.agentConnected ? `vsock://${sandbox.vsockPort}` : "disconnected"],
                ["CID", "3"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{label}</span>
                  <code className="text-slate-300 font-mono">{value}</code>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="console" className="space-y-4">
          <Card className="bg-[#131c31] border-slate-700/50">
            <CardContent className="p-4">
              <div className="rounded-md bg-[#0a0f1a] border border-slate-700/30 p-4 font-mono text-xs text-slate-400 h-64 overflow-auto">
                <div className="flex items-center gap-2 mb-3 pb-2 border-b border-slate-700/30">
                  <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-slate-500">kata-agent console</span>
                </div>
                {sandbox.agentConnected ? (
                  <div className="space-y-1">
                    <p><span className="text-emerald-400">$</span> kata-agent --version</p>
                    <p>kata-agent version 2.5.0</p>
                    <p className="mt-2"><span className="text-emerald-400">$</span> cat /proc/version</p>
                    <p>Linux version 6.1.62 (kata-containers) (gcc (GCC) 12.3.0) #1 SMP</p>
                    <p className="mt-2"><span className="text-emerald-400">$</span> uptime</p>
                    <p>{new Date().toLocaleTimeString()} up 2h 47m, 0 users, load average: 0.23, 0.18, 0.15</p>
                    <p className="mt-1"><span className="text-emerald-400">$</span> <span className="animate-pulse">_</span></p>
                  </div>
                ) : (
                  <p className="text-slate-600">Agent is not connected. Start the sandbox to access the console.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
