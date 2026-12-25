/**
 * Prometheus text exposition parser and the kata-monitor metric mapping
 * (kata-containers docs/design/kata-2-0-metrics.md). Pure functions.
 */

export interface Sample {
  name: string;
  labels: Record<string, string>;
  value: number;
}

const LINE = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})?\s+(\S+)(?:\s+\d+)?$/;
const LABEL = /([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g;

export function parsePrometheus(text: string): Sample[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .flatMap((line) => {
      const m = line.trim().match(LINE);
      if (!m) return [];
      const value = Number(m[3]);
      if (!Number.isFinite(value)) return [];
      const labels = Object.fromEntries(
        [...(m[2] ?? "").matchAll(LABEL)].map((l) => [l[1], l[2].replace(/\\(.)/g, "$1")])
      );
      return [{ name: m[1], labels, value }];
    });
}

/** Per-sandbox readings taken from one kata-monitor scrape. */
export interface SandboxReading {
  cpuTicks: number;        // hypervisor utime + stime (clock ticks)
  vmRssKB: number;         // hypervisor resident memory
  guestMemTotalKB: number; // guest MemTotal
  rxBytes: number;         // all interfaces
  txBytes: number;
  threads: number;
  fds: number;
}

const EMPTY: SandboxReading = {
  cpuTicks: 0, vmRssKB: 0, guestMemTotalKB: 0, rxBytes: 0, txBytes: 0, threads: 0, fds: 0,
};

/** metric name + item label → field it adds to. */
const MAPPING: Array<{ name: string; item?: string; field: keyof SandboxReading }> = [
  { name: "kata_hypervisor_proc_stat", item: "utime", field: "cpuTicks" },
  { name: "kata_hypervisor_proc_stat", item: "stime", field: "cpuTicks" },
  { name: "kata_hypervisor_proc_status", item: "vmrss", field: "vmRssKB" },
  { name: "kata_guest_meminfo", item: "mem_total", field: "guestMemTotalKB" },
  { name: "kata_hypervisor_netdev", item: "recv_bytes", field: "rxBytes" },
  { name: "kata_hypervisor_netdev", item: "sent_bytes", field: "txBytes" },
  { name: "kata_hypervisor_threads", field: "threads" },
  { name: "kata_hypervisor_fds", field: "fds" },
];

export function readingsBySandbox(samples: Sample[]): Map<string, SandboxReading> {
  const out = new Map<string, SandboxReading>();
  samples.forEach((s) => {
    const id = s.labels.sandbox_id;
    if (!id) return;
    const rule = MAPPING.find((r) => r.name === s.name && (r.item === undefined || r.item === s.labels.item));
    if (!rule) return;
    const reading = out.get(id) ?? { ...EMPTY };
    reading[rule.field] += s.value;
    out.set(id, reading);
  });
  return out;
}

/** CPU % of one core between two readings; null without a previous one. */
export function cpuPercent(
  prev: { ticks: number; at: number } | undefined,
  now: { ticks: number; at: number },
  ticksPerSecond = 100
): number | null {
  if (!prev || now.at <= prev.at || now.ticks < prev.ticks) return null;
  const seconds = (now.at - prev.at) / 1000;
  return ((now.ticks - prev.ticks) / ticksPerSecond / seconds) * 100;
}
