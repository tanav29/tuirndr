import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SAMPLE_MS = 500;
export const POLL_MS = 2000;
export const HISTORY = 180;

export interface ProcessRow {
  pid: number;
  name: string;
  /** Percent of one core, so a busy multi-threaded process can pass 100. */
  cpu: number;
  /** Percent of total physical memory. */
  mem: number;
  memBytes: number;
}

export interface DiskRow {
  name: string;
  total: number;
  used: number;
  free: number;
}

export interface SystemInfo {
  hostname: string;
  os: string;
  arch: string;
  model: string;
  cores: number;
  speedGHz: number;
  uptime: number;
  load: [number, number, number];
  processes: number;
}

export interface CpuInfo {
  usage: number;
  cores: number[];
  model: string;
  speedGHz: number;
  history: Float32Array;
}

export interface MemoryInfo {
  total: number;
  used: number;
  cache: number;
  free: number;
  available: number;
  swapTotal: number;
  swapUsed: number;
  history: Float32Array;
}

export interface NetInfo {
  available: boolean;
  rx: number;
  tx: number;
  totalRx: number;
  totalTx: number;
  iface: string;
  rxHistory: Float32Array;
  txHistory: Float32Array;
}

export interface Monitor {
  readonly cpu: CpuInfo;
  readonly memory: MemoryInfo;
  readonly network: NetInfo;
  readonly disks: readonly DiskRow[];
  readonly processes: readonly ProcessRow[];
  /** True once a platform sampler has returned a complete process list. */
  readonly processesReady: boolean;
  /** True once process CPU deltas are meaningful. */
  readonly cpuReady: boolean;
  readonly system: SystemInfo;
  readonly phase: number;
  /** Read a history value some samples back from the chart's right edge, smoothly interpolated. */
  sample(history: Float32Array, back: number): number;
  advance(delta: number): void;
  dispose(): void;
}

interface CpuTimes {
  idle: number;
  total: number;
}

function readCpuTimes(): CpuTimes[] {
  return os.cpus().map(core => ({
    idle: core.times.idle,
    total: core.times.user + core.times.nice + core.times.sys + core.times.idle + core.times.irq,
  }));
}

function readMemory(): MemoryInfo {
  const total = os.totalmem();
  const free = os.freemem();
  if (process.platform === 'linux') {
    try {
      const info: Record<string, number> = {};
      for (const line of fs.readFileSync('/proc/meminfo', 'utf8').split('\n')) {
        const match = /^(\w+):\s+(\d+)/.exec(line);
        if (match?.[1] && match[2]) info[match[1]] = Number(match[2]) * 1024;
      }
      const memTotal = info.MemTotal ?? total;
      const available = info.MemAvailable ?? info.MemFree ?? free;
      const cache = Math.min(available, (info.Buffers ?? 0) + (info.Cached ?? 0) + (info.SReclaimable ?? 0));
      const swapTotal = info.SwapTotal ?? 0;
      return {
        total: memTotal,
        used: Math.max(0, memTotal - available),
        cache,
        free: Math.max(0, available - cache),
        available,
        swapTotal,
        swapUsed: Math.max(0, swapTotal - (info.SwapFree ?? 0)),
        history: new Float32Array(HISTORY),
      };
    } catch {
      // Fall through to the Node totals.
    }
  }
  return {
    total,
    used: Math.max(0, total - free),
    cache: 0,
    free,
    available: free,
    swapTotal: 0,
    swapUsed: 0,
    history: new Float32Array(HISTORY),
  };
}

function safeName(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, '?');
}

const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$p = @(Get-Process | ForEach-Object {
  $c = 0.0
  if ($null -ne $_.CPU) { $c = [double]$_.CPU }
  $m = 0.0
  if ($null -ne $_.WorkingSet64) { $m = [double]$_.WorkingSet64 }
  [pscustomobject]@{ p = [int]$_.Id; n = [string]$_.ProcessName; c = $c; m = $m }
})
$n = @([System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
  Where-Object { $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback' } |
  ForEach-Object {
    $s = $_.GetIPv4Statistics()
    [pscustomobject]@{ n = [string]$_.Name; r = [double]$s.BytesReceived; t = [double]$s.BytesSent }
  })
$d = @([System.IO.DriveInfo]::GetDrives() |
  Where-Object { $_.IsReady -and ($_.DriveType -eq 'Fixed' -or $_.DriveType -eq 'Removable') } |
  ForEach-Object {
    [pscustomobject]@{ n = [string]$_.Name; s = [double]$_.TotalSize; f = [double]$_.AvailableFreeSpace }
  })
ConvertTo-Json -Compress -Depth 4 @{ p = $p; n = $n; d = $d }
`;

interface WindowsSample {
  p?: { p: number; n: string; c: number; m: number } | { p: number; n: string; c: number; m: number }[];
  n?: { n: string; r: number; t: number } | { n: string; r: number; t: number }[];
  d?: { n: string; s: number; f: number } | { n: string; s: number; f: number }[];
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function windowsPowerShell(): string {
  const root = process.env.SystemRoot ?? 'C:\\Windows';
  const full = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return fs.existsSync(full) ? full : 'powershell.exe';
}

function run(command: string, args: string[], timeout: number, done: (stdout: string | null) => void): void {
  try {
    execFile(command, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      done(error ? null : String(stdout));
    });
  } catch {
    // Missing commands simply leave the last known values in place.
    done(null);
  }
}

export function createMonitor(): Monitor {
  const coreCount = Math.max(1, os.cpus().length);
  const firstCore = os.cpus()[0];
  const model = safeName((firstCore?.model ?? 'Unknown CPU').trim());
  const speedGHz = Math.round((firstCore?.speed ?? 0) / 100) / 10;

  let previous = readCpuTimes();
  const initialCores = previous.map(times => (times.total > 0 ? 1 - times.idle / times.total : 0));
  let initialIdle = 0;
  let initialTotal = 0;
  for (const times of previous) {
    initialIdle += times.idle;
    initialTotal += times.total;
  }
  const initialOverall = initialTotal > 0 ? 1 - initialIdle / initialTotal : 0;

  const memory = readMemory();
  const cpu: CpuInfo = {
    usage: initialOverall,
    cores: initialCores,
    model,
    speedGHz,
    history: new Float32Array(HISTORY).fill(initialOverall),
  };
  const initialMemShare = memory.total > 0 ? memory.used / memory.total : 0;
  memory.history.fill(initialMemShare);

  const network: NetInfo = {
    available: false,
    rx: 0,
    tx: 0,
    totalRx: 0,
    totalTx: 0,
    iface: '',
    rxHistory: new Float32Array(HISTORY),
    txHistory: new Float32Array(HISTORY),
  };

  const system: SystemInfo = {
    hostname: safeName(os.hostname()),
    os: `${os.type()} ${os.release()}`,
    arch: os.arch(),
    model,
    cores: coreCount,
    speedGHz,
    uptime: os.uptime(),
    load: os.loadavg() as [number, number, number],
    processes: 0,
  };

  let disks: DiskRow[] = [];
  try {
    const root = process.platform === 'win32' ? `${process.env.SystemDrive ?? 'C:'}\\` : '/';
    const stats = fs.statfsSync(root);
    const total = stats.bsize * stats.blocks;
    const free = stats.bsize * stats.bavail;
    disks = [{
      name: process.platform === 'win32' ? root.replace(/\\$/, '') : '/',
      total,
      used: Math.max(0, total - free),
      free,
    }];
  } catch {
    disks = [];
  }

  let processes: ProcessRow[] = [];
  let processesReady = false;
  let cpuReady = false;
  let polling = false;
  let pollTimer = 0;
  let pollCount = 0;
  let disposed = false;

  let lastNetAt = 0;
  let lastRx = 0;
  let lastTx = 0;
  let targetRx = 0;
  let targetTx = 0;
  const cpuTicks = new Map<number, number>();
  let lastMemoryAt = 0;

  let clock = 0;
  let phase = 0;

  function readSystem() {
    system.uptime = os.uptime();
    system.load = os.loadavg() as [number, number, number];
    system.processes = processes.length;
  }

  function pushHistory() {
    for (const history of [cpu.history, memory.history, network.rxHistory, network.txHistory]) {
      history.copyWithin(0, 1);
    }
    cpu.history[HISTORY - 1] = cpu.usage;
    memory.history[HISTORY - 1] = memory.total > 0 ? memory.used / memory.total : 0;
    network.rxHistory[HISTORY - 1] = network.rx;
    network.txHistory[HISTORY - 1] = network.tx;
  }

  function sampleCpu() {
    const now = readCpuTimes();
    const count = Math.min(now.length, previous.length);
    const nextCores: number[] = [];
    let idleSum = 0;
    let totalSum = 0;
    for (let i = 0; i < count; i++) {
      const before = previous[i];
      const after = now[i];
      if (!before || !after) continue;
      const dIdle = Math.max(0, after.idle - before.idle);
      const dTotal = Math.max(0, after.total - before.total);
      nextCores.push(dTotal > 0 ? Math.max(0, Math.min(1, 1 - dIdle / dTotal)) : 0);
      idleSum += dIdle;
      totalSum += dTotal;
    }
    if (nextCores.length) cpu.cores = nextCores;
    if (totalSum > 0) cpu.usage = Math.max(0, Math.min(1, 1 - idleSum / totalSum));
    previous = now;
  }

  function sampleMemory() {
    const fresh = readMemory();
    memory.total = fresh.total;
    memory.used = fresh.used;
    memory.cache = fresh.cache;
    memory.free = fresh.free;
    memory.available = fresh.available;
    memory.swapTotal = fresh.swapTotal;
    memory.swapUsed = fresh.swapUsed;
  }

  function sample() {
    sampleCpu();
    sampleMemory();
    readSystem();
    pushHistory();
  }

  function updateNetworkTotals(rxTotal: number, txTotal: number, iface: string) {
    const now = Date.now();
    const elapsed = lastNetAt ? Math.max(0.001, (now - lastNetAt) / 1000) : 0;
    const dRx = Math.max(0, rxTotal - lastRx);
    const dTx = Math.max(0, txTotal - lastTx);
    if (elapsed > 0) {
      targetRx = dRx / elapsed;
      targetTx = dTx / elapsed;
    }
    lastNetAt = now;
    lastRx = rxTotal;
    lastTx = txTotal;
    network.available = true;
    network.iface = safeName(iface);
  }

  function updateProcesses(rows: ProcessRow[], cpuReadyNow = true) {
    processes = rows;
    processesReady = true;
    cpuReady = cpuReadyNow;
  }

  function applyWindows(stdout: string) {
    let parsed: WindowsSample;
    try {
      parsed = JSON.parse(stdout) as WindowsSample;
    } catch {
      return;
    }
    const now = Date.now();
    const firstSample = lastMemoryAt === 0;
    const elapsed = firstSample ? 0 : Math.max(0.001, (now - lastMemoryAt) / 1000);
    const nextTicks = new Map<number, number>();
    const rows: ProcessRow[] = [];
    for (const item of asArray(parsed.p)) {
      const pid = Number(item.p);
      const cpuSeconds = Number(item.c) || 0;
      const memBytes = Math.max(0, Number(item.m) || 0);
      if (!Number.isFinite(pid) || pid <= 0) continue;
      const previousCpu = cpuTicks.get(pid);
      const percent = previousCpu !== undefined && elapsed > 0
        ? Math.max(0, (cpuSeconds - previousCpu) / elapsed * 100)
        : 0;
      rows.push({
        pid,
        name: safeName(String(item.n ?? '?')),
        cpu: Math.min(percent, 100 * coreCount),
        mem: memory.total > 0 ? (memBytes / memory.total) * 100 : 0,
        memBytes,
      });
      nextTicks.set(pid, cpuSeconds);
    }
    cpuTicks.clear();
    for (const [pid, seconds] of nextTicks) cpuTicks.set(pid, seconds);
    lastMemoryAt = now;
    updateProcesses(rows, !firstSample);

    const adapters = asArray(parsed.n);
    let rx = 0;
    let tx = 0;
    let bestName = '';
    let bestDelta = -1;
    for (const adapter of adapters) {
      const received = Number(adapter.r) || 0;
      const sent = Number(adapter.t) || 0;
      rx += received;
      tx += sent;
      const delta = received + sent;
      if (delta > bestDelta) {
        bestDelta = delta;
        bestName = String(adapter.n ?? '');
      }
    }
    if (adapters.length) updateNetworkTotals(rx, tx, bestName);

    const volume = asArray(parsed.d)
      .map(disk => ({
        name: String(disk.n ?? '').replace(/\\$/, ''),
        total: Number(disk.s) || 0,
        free: Number(disk.f) || 0,
        used: Math.max(0, (Number(disk.s) || 0) - (Number(disk.f) || 0)),
      }))
      .filter(disk => disk.name && disk.total > 0);
    if (volume.length) disks = volume;
  }

  function applyPs(stdout: string) {
    const rows: ProcessRow[] = [];
    for (const line of stdout.split('\n')) {
      const match = /^\s*(\d+)\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s+(\d+)\s*$/.exec(line);
      if (!match) continue;
      const pid = Number(match[1]);
      const name = safeName((match[2] ?? '?').trim());
      const percent = Number((match[3] ?? '0').replace(',', '.')) || 0;
      const rss = (Number(match[4]) || 0) * 1024;
      if (!pid) continue;
      rows.push({
        pid,
        name,
        cpu: Math.max(0, percent),
        mem: memory.total > 0 ? (rss / memory.total) * 100 : 0,
        memBytes: rss,
      });
    }
    if (rows.length) updateProcesses(rows, true);
  }

  function applyDf(stdout: string) {
    const rows: DiskRow[] = [];
    const seen = new Set<string>();
    for (const line of stdout.split('\n').slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 6) continue;
      const source = parts[0] ?? '';
      const mount = parts.slice(5).join(' ');
      if (!source.startsWith('/dev/') && mount !== '/' && !mount.startsWith('/System/Volumes/Data')) continue;
      if (mount.startsWith('/dev') || mount.startsWith('/proc') || mount.startsWith('/sys') || mount.startsWith('/run')) continue;
      if (seen.has(mount)) continue;
      const total = (Number(parts[1]) || 0) * 1024;
      const used = (Number(parts[2]) || 0) * 1024;
      const free = (Number(parts[3]) || 0) * 1024;
      if (total <= 0) continue;
      seen.add(mount);
      rows.push({ name: mount, total, used, free });
    }
    if (rows.length) {
      rows.sort((a, b) => (a.name === '/' ? -1 : b.name === '/' ? 1 : b.total - a.total));
      disks = rows.slice(0, 5);
    }
  }

  function applyLinuxNet() {
    try {
      let rx = 0;
      let tx = 0;
      let bestName = '';
      let best = -1;
      for (const line of fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2)) {
        const [namePart, rest] = line.split(':');
        if (!namePart || !rest) continue;
        const name = namePart.trim();
        if (!name || name === 'lo') continue;
        const fields = rest.trim().split(/\s+/);
        const received = Number(fields[0]) || 0;
        const sent = Number(fields[8]) || 0;
        rx += received;
        tx += sent;
        const delta = received + sent;
        if (delta > best) {
          best = delta;
          bestName = name;
        }
      }
      if (rx + tx > 0 || bestName) updateNetworkTotals(rx, tx, bestName || 'net');
    } catch {
      // Leave the last rate in place.
    }
  }

  function applyMacNet(stdout: string) {
    const lines = stdout.split('\n');
    const headerIndex = lines.findIndex(line => /Name\s+Mtu/.test(line));
    if (headerIndex < 0) return;
    const header = (lines[headerIndex] ?? '').trim().split(/\s+/);
    const iIndex = header.indexOf('Ibytes');
    const oIndex = header.indexOf('Obytes');
    if (iIndex < 0 || oIndex < 0) return;
    const seen = new Set<string>();
    let rx = 0;
    let tx = 0;
    let bestName = '';
    let best = -1;
    for (const line of lines.slice(headerIndex + 1)) {
      const parts = line.trim().split(/\s+/);
      const name = parts[0] ?? '';
      if (!name || name === 'lo0' || seen.has(name)) continue;
      const received = Number(parts[iIndex]);
      const sent = Number(parts[oIndex]);
      if (!Number.isFinite(received) || !Number.isFinite(sent)) continue;
      seen.add(name);
      rx += received;
      tx += sent;
      const delta = received + sent;
      if (delta > best) {
        best = delta;
        bestName = name;
      }
    }
    if (seen.size) updateNetworkTotals(rx, tx, bestName);
  }

  function poll() {
    if (disposed || polling) return;
    polling = true;
    pollCount++;
    const finish = () => {
      polling = false;
      if (!disposed && pollCount === 1) pollTimer = 1000;
    };
    if (process.platform === 'win32') {
      run(
        windowsPowerShell(),
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS_SCRIPT],
        8000,
        stdout => {
          if (stdout !== null) applyWindows(stdout);
          finish();
        },
      );
      return;
    }
    const psArgs = process.platform === 'darwin'
      ? ['-axo', 'pid=,comm=,%cpu=,rss=']
      : ['-eo', 'pid=,comm=,%cpu=,rss='];
    let pending = 3;
    const part = () => {
      pending--;
      if (pending <= 0) finish();
    };
    run('ps', psArgs, 4000, stdout => {
      if (stdout !== null) applyPs(stdout);
      part();
    });
    if (process.platform === 'linux') {
      applyLinuxNet();
      run('df', ['-kP'], 4000, stdout => {
        if (stdout !== null) applyDf(stdout);
        part();
      });
      pending = 2;
    } else {
      run('netstat', ['-ibn'], 4000, stdout => {
        if (stdout !== null) applyMacNet(stdout);
        part();
      });
      run('df', ['-kP'], 4000, stdout => {
        if (stdout !== null) applyDf(stdout);
        part();
      });
    }
  }

  function advance(delta: number) {
    if (disposed) return;
    delta = Math.max(0, Math.min(delta, 1000));
    clock += delta;
    while (clock >= SAMPLE_MS) {
      clock -= SAMPLE_MS;
      sample();
    }
    phase = clock / SAMPLE_MS;

    // Ease displayed network rates toward the sampled target.
    const ease = Math.min(1, delta / 350);
    network.rx += (targetRx - network.rx) * ease;
    network.tx += (targetTx - network.tx) * ease;
    network.totalRx += (network.rx * delta) / 1000;
    network.totalTx += (network.tx * delta) / 1000;

    pollTimer -= delta;
    if (pollTimer <= 0 && !polling) {
      // The first two samples come a second apart so process CPU deltas appear quickly.
      pollTimer = pollCount === 0 ? 1000 : POLL_MS;
      poll();
    }
  }

  function sampleAt(history: Float32Array, back: number): number {
    const at = Math.max(0, HISTORY - 2 + phase - back);
    const index = Math.min(HISTORY - 2, Math.floor(at));
    const from = history[index] ?? 0;
    const to = history[index + 1] ?? from;
    return from + (to - from) * (at - index);
  }

  function dispose() {
    disposed = true;
  }

  return {
    cpu,
    memory,
    network,
    get disks() { return disks; },
    get processes() { return processes; },
    get processesReady() { return processesReady; },
    get cpuReady() { return cpuReady; },
    system,
    get phase() { return phase; },
    sample: sampleAt,
    advance,
    dispose,
  };
}

export function formatBytes(bytes: number, places = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) return `${Math.round(value)} B`;
  return `${value.toFixed(value >= 100 ? 0 : places)} ${units[unit]}`;
}

export function formatRate(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function clockText(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
