"use client";

import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Search,
  RefreshCw,
  MoreVertical,
  Play,
  Square,
  Trash2,
  Info,
  Activity,
  Boxes,
  HardDrive,
  Zap,
  AlertTriangle,
} from "lucide-react";
import { type Sandbox } from "@/lib/kata-types";
import { errorText, fetchSandboxes, removeSandbox, stopSandbox } from "@/lib/backend/adapter";

const formatMemory = (mb: number | null) =>
  mb === null ? "—" : mb >= 1024 ? `${(mb / 1024).toFixed(1)}G` : `${mb}M`;

const formatAge = (iso: string | null) => {
  if (!iso) return "—";
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 48) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
};

const VMM_ICONS: Record<string, string> = {
  qemu: "Q",
  "cloud-hypervisor": "CLH",
  firecracker: "FC",
  dragonball: "DB",
};

const STATUS_COLORS: Record<string, string> = {
  running: "bg-emerald-500/20 text-emerald-400 border-emerald-700",
  stopped: "bg-slate-500/20 text-slate-400 border-slate-600",
  creating: "bg-amber-500/20 text-amber-400 border-amber-700",
  error: "bg-red-500/20 text-red-400 border-red-700",
};

interface SandboxListProps {
  onSelectSandbox: (sandbox: Sandbox) => void;
}

export function SandboxList({ onSelectSandbox }: SandboxListProps) {
  const [sandboxes, setSandboxes] = useState<Sandbox[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = () =>
    fetchSandboxes()
      .then((data) => {
        setSandboxes(data);
        setLoadError(null);
      })
      .catch((e: unknown) => setLoadError(errorText(e)))
      .finally(() => setLoading(false));

  useEffect(() => {
    reload();
  }, []);

  /** Runs a crictl pod action, then re-reads the list. */
  const podAction = (sandbox: Sandbox, verb: string, action: (id: string) => Promise<void>) => {
    if (!window.confirm(`${verb} pod ${sandbox.namespace}/${sandbox.name}?`)) return;
    setBusyId(sandbox.id);
    setActionError(null);
    action(sandbox.id)
      .catch((e: unknown) => setActionError(`${verb} ${sandbox.name}: ${errorText(e)}`))
      .finally(() => {
        setBusyId(null);
        reload();
      });
  };

  const filtered = sandboxes.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.namespace.toLowerCase().includes(search.toLowerCase()) ||
      s.runtimeClass.toLowerCase().includes(search.toLowerCase())
  );

  const runningCount = sandboxes.filter((s) => s.status === "running").length;
  const totalCount = sandboxes.length;

  if (loadError) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-2 max-w-lg text-center">
          <span className="text-sm text-red-400">Could not list Kata sandboxes</span>
          <span className="text-xs text-slate-400 font-mono break-all">{loadError}</span>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-slate-400">Loading sandboxes...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          {
            label: "Total Sandboxes",
            value: totalCount,
            icon: Boxes,
            color: "text-slate-300",
          },
          {
            label: "Running",
            value: runningCount,
            icon: Play,
            color: "text-emerald-400",
          },
          {
            label: "Seen by kata-monitor",
            value: sandboxes.filter((s) => s.agentConnected).length,
            icon: Activity,
            color: "text-cyan-400",
          },
          {
            label: "Guest Memory",
            value: `${(
              sandboxes
                .filter((s) => s.status === "running")
                .reduce((sum, s) => sum + (s.memoryMB ?? 0), 0) / 1024
            ).toFixed(1)} GiB`,
            icon: HardDrive,
            color: "text-violet-400",
          },
        ].map((stat) => (
          <Card
            key={stat.label}
            className="bg-[#131c31] border-slate-700/50"
          >
            <CardContent className="p-4 flex items-center gap-3">
              <div
                className={cn(
                  "h-9 w-9 rounded-lg flex items-center justify-center bg-slate-800/80",
                  stat.color
                )}
              >
                <stat.icon className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-xs text-slate-500">{stat.label}</p>
                <p className="text-lg font-semibold text-slate-100">
                  {stat.value}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Search + actions bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <Input
            placeholder="Filter sandboxes by name, namespace, or runtime..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-[#131c31] border-slate-700/50 text-slate-200 placeholder:text-slate-600 h-9"
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          className="border-slate-700 text-slate-300 h-9"
          onClick={() => reload()}
        >
          <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
          Refresh
        </Button>
      </div>

      {actionError && (
        <div className="text-xs text-red-300 bg-red-900/10 border border-red-700/30 rounded px-3 py-2">{actionError}</div>
      )}

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
          <Boxes className="h-12 w-12 mb-3 opacity-30" />
          <p className="text-sm font-medium">No sandboxes found</p>
          <p className="text-xs mt-1">
            {search
              ? "Try adjusting your search filter"
              : "Pods appear here once they run with a kata-* RuntimeClass"}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-700/50 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-slate-700/50 hover:bg-transparent">
                <TableHead className="text-slate-400 text-xs font-medium">
                  Name
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium">
                  Namespace
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium">
                  Runtime
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium">
                  VMM
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium">
                  Status
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium">
                  Guest Memory
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium">
                  Age
                </TableHead>
                <TableHead className="text-slate-400 text-xs font-medium w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((sandbox) => (
                <TableRow
                  key={sandbox.id}
                  onClick={() => onSelectSandbox(sandbox)}
                  className="border-slate-700/30 cursor-pointer hover:bg-slate-800/40 transition-colors"
                >
                  <TableCell className="font-medium text-slate-200 text-sm">
                    <div className="flex items-center gap-2">
                      <Zap className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      {sandbox.name}
                    </div>
                  </TableCell>
                  <TableCell className="text-slate-400 text-sm">
                    {sandbox.namespace}
                  </TableCell>
                  <TableCell className="text-sm">
                    <code className="text-xs bg-slate-800 px-1.5 py-0.5 rounded text-cyan-300">
                      {sandbox.runtimeClass}
                    </code>
                  </TableCell>
                  <TableCell className="text-sm">
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 border-slate-600 text-slate-300"
                    >
                      {VMM_ICONS[sandbox.vmm] || sandbox.vmm}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] px-1.5 py-0",
                        STATUS_COLORS[sandbox.status]
                      )}
                    >
                      {sandbox.status === "error" && (
                        <AlertTriangle className="h-3 w-3 mr-1" />
                      )}
                      {sandbox.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-slate-300 text-sm">
                    {formatMemory(sandbox.memoryMB)}
                  </TableCell>
                  <TableCell className="text-slate-400 text-sm">
                    {formatAge(sandbox.createdAt)}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-slate-500 hover:text-slate-300"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="bg-[#131c31] border-slate-700"
                      >
                        {sandbox.status === "running" ? (
                          <DropdownMenuItem
                            className="text-slate-300 focus:bg-slate-800"
                            disabled={busyId === sandbox.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              podAction(sandbox, "Stop", stopSandbox);
                            }}
                          >
                            <Square className="h-3.5 w-3.5 mr-2" />
                            Stop (crictl stopp)
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            className="text-red-300 focus:bg-slate-800"
                            disabled={busyId === sandbox.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              podAction(sandbox, "Remove", removeSandbox);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-2" />
                            Remove (crictl rmp)
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          className="text-slate-300 focus:bg-slate-800"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectSandbox(sandbox);
                          }}
                        >
                          <Info className="h-3.5 w-3.5 mr-2" />
                          Details
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
