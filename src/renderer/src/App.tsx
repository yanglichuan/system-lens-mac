import {
  Activity,
  Apple,
  CheckCircle2,
  Clipboard,
  Cpu,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  Info,
  Monitor,
  Package,
  RefreshCw,
  Server,
  Shield,
  Terminal,
  Zap
} from 'lucide-react'
import { CSSProperties, ReactElement, useCallback, useEffect, useMemo, useState } from 'react'

type LoadState = 'idle' | 'loading' | 'ready' | 'error'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`
}

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return 'Unknown'
  const totalMinutes = Math.floor(ms / 60000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分钟`
  return `${minutes} 分钟`
}

function mask(value?: string): string {
  if (!value) return 'Unknown'
  if (value.length <= 6) return '••••'
  return `${value.slice(0, 3)}••••${value.slice(-3)}`
}

function percent(used: number, total: number): number {
  if (!total) return 0
  return Math.min(100, Math.max(0, Math.round((used / total) * 100)))
}

function compactJson(value: unknown): string {
  if (value === null || value === undefined) return 'Unsupported'
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export default function App(): ReactElement {
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('idle')
  const [error, setError] = useState('')
  const [privacy, setPrivacy] = useState(true)
  const [selectedModule, setSelectedModule] = useState<string>('OS')
  const [copied, setCopied] = useState(false)

  const refresh = useCallback(async () => {
    setLoadState('loading')
    setError('')
    try {
      const next = await window.systemLens.getSnapshot()
      setSnapshot(next)
      setSelectedModule(next.rawModules.find((module) => !module.error)?.type ?? 'OS')
      setLoadState('ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      setLoadState('error')
    }
  }, [])

  useEffect(() => {
    refresh()
    return window.systemLens.onRefresh(() => refresh())
  }, [refresh])

  const primaryDisk = snapshot?.storage[0]
  const storageUsage = primaryDisk ? percent(primaryDisk.usedBytes, primaryDisk.totalBytes) : 0
  const selectedRaw = snapshot?.rawModules.find((module) => module.type === selectedModule)
  const loadPeak = snapshot?.runtime.loadAverage?.[0] ?? 0
  const hasFastfetch = snapshot?.source === 'fastfetch'

  const summary = useMemo(() => {
    if (!snapshot) return ''
    return [
      `System Lens Snapshot - ${new Date(snapshot.generatedAt).toLocaleString()}`,
      `Source: ${snapshot.source}`,
      `Host: ${privacy ? mask(snapshot.identity.hostName) : snapshot.identity.hostName}`,
      `Machine: ${snapshot.host.name} ${snapshot.host.family ?? ''}`.trim(),
      `OS: ${snapshot.os.name} ${snapshot.os.version}`,
      `CPU: ${snapshot.hardware.cpu}`,
      `Memory: ${formatBytes(snapshot.hardware.memoryBytes)}`,
      `Disk: ${primaryDisk ? `${formatBytes(primaryDisk.usedBytes)} / ${formatBytes(primaryDisk.totalBytes)}` : 'Unknown'}`,
      `Uptime: ${formatDuration(snapshot.runtime.uptimeMs)}`
    ].join('\n')
  }, [primaryDisk, privacy, snapshot])

  const copySummary = async (): Promise<void> => {
    await navigator.clipboard.writeText(summary)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  if (loadState === 'error') {
    return (
      <main className="fallback-screen">
        <section>
          <p className="eyebrow">System Lens</p>
          <h1>系统信息读取失败</h1>
          <p>{error}</p>
          <button type="button" onClick={refresh}>
            重试
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className="app">
      <div className="mesh" aria-hidden="true" />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Apple size={22} />
          </span>
          <div>
            <p className="eyebrow">System Lens</p>
            <h1>{snapshot ? snapshot.host.name : '读取系统信息'}</h1>
          </div>
        </div>
        <div className="actions">
          <button className="icon-button" type="button" onClick={() => setPrivacy((value) => !value)} title="隐私模式">
            {privacy ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
          <button className="icon-button" type="button" onClick={copySummary} disabled={!snapshot} title="复制摘要">
            {copied ? <CheckCircle2 size={18} /> : <Clipboard size={18} />}
          </button>
          <button className="refresh-button" type="button" onClick={refresh} disabled={loadState === 'loading'}>
            <RefreshCw size={18} className={loadState === 'loading' ? 'spinning' : ''} />
            刷新
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className={hasFastfetch ? 'source-pill fast' : 'source-pill fallback'}>
            <Zap size={16} />
            {hasFastfetch ? 'fastfetch live' : 'macOS fallback'}
          </div>
          <h2>{snapshot?.identity.title ? (privacy ? mask(snapshot.identity.title) : snapshot.identity.title) : 'Scanning...'}</h2>
          <p>
            {snapshot
              ? `${snapshot.os.name} ${snapshot.os.version} · ${snapshot.os.architecture ?? 'unknown arch'} · ${snapshot.hardware.cores ?? 0} cores`
              : '正在读取硬件、系统、显示器和存储信息。'}
          </p>
        </div>

        <div className="signal-panel">
          <MetricRing value={storageUsage} label="Disk" />
          <div className="signal-stack">
            <span>Load Avg</span>
            <strong>{loadPeak.toFixed(2)}</strong>
            <small>Uptime {formatDuration(snapshot?.runtime.uptimeMs)}</small>
          </div>
        </div>
      </section>

      <section className="dashboard">
        <div className="summary-grid">
          <InfoCard icon={<Cpu />} label="Chip" value={snapshot?.hardware.cpu ?? 'Loading'} detail={`${snapshot?.hardware.cores ?? '-'} logical cores`} />
          <InfoCard icon={<Database />} label="Memory" value={formatBytes(snapshot?.hardware.memoryBytes ?? 0)} detail="Physical memory" />
          <InfoCard
            icon={<HardDrive />}
            label="Storage"
            value={primaryDisk ? `${storageUsage}% used` : 'Unknown'}
            detail={primaryDisk ? `${formatBytes(primaryDisk.availableBytes)} available` : 'No disk data'}
          />
          <InfoCard icon={<Monitor />} label="Display" value={`${snapshot?.displays.length ?? 0} screen`} detail={snapshot?.displays[0]?.resolution ?? 'No display data'} />
        </div>

        <div className="detail-grid">
          <section className="panel machine-panel">
            <div className="panel-title">
              <Server size={18} />
              <h3>Machine</h3>
            </div>
            <KeyValue label="Model" value={`${snapshot?.host.name ?? 'Unknown'} ${snapshot?.host.family ?? ''}`.trim()} />
            <KeyValue label="Vendor" value={snapshot?.host.vendor ?? 'Unknown'} />
            <KeyValue label="Serial" value={privacy ? mask(snapshot?.host.serial) : snapshot?.host.serial ?? 'Unknown'} />
            <KeyValue label="UUID" value={privacy ? mask(snapshot?.host.uuid) : snapshot?.host.uuid ?? 'Unknown'} />
            <KeyValue label="Shell" value={snapshot?.identity.shell ?? 'Unknown'} />
          </section>

          <section className="panel">
            <div className="panel-title">
              <Activity size={18} />
              <h3>Runtime</h3>
            </div>
            <KeyValue label="Uptime" value={formatDuration(snapshot?.runtime.uptimeMs)} />
            <KeyValue label="Boot Time" value={snapshot?.runtime.bootTime ? new Date(snapshot.runtime.bootTime).toLocaleString() : 'Unknown'} />
            <KeyValue label="Kernel" value={snapshot?.os.kernel ?? 'Unknown'} />
            <KeyValue label="Load" value={snapshot?.runtime.loadAverage?.map((item) => item.toFixed(2)).join(' / ') ?? 'Unknown'} />
          </section>

          <section className="panel">
            <div className="panel-title">
              <HardDrive size={18} />
              <h3>Storage</h3>
            </div>
            {snapshot?.storage.map((disk) => (
              <div className="disk-row" key={`${disk.name}-${disk.mount}`}>
                <div>
                  <strong>{disk.name}</strong>
                  <span>{disk.mount}</span>
                </div>
                <div className="bar" aria-label={`${percent(disk.usedBytes, disk.totalBytes)}% used`}>
                  <span style={{ width: `${percent(disk.usedBytes, disk.totalBytes)}%` }} />
                </div>
                <small>
                  {formatBytes(disk.usedBytes)} / {formatBytes(disk.totalBytes)}
                </small>
              </div>
            ))}
          </section>

          <section className="panel">
            <div className="panel-title">
              <Monitor size={18} />
              <h3>Displays</h3>
            </div>
            {snapshot?.displays.length ? (
              snapshot.displays.map((display) => (
                <div className="display-row" key={`${display.name}-${display.resolution}`}>
                  <strong>{display.name}</strong>
                  <span>
                    {display.resolution}
                    {display.refreshRate ? ` · ${display.refreshRate} Hz` : ''}
                    {display.primary ? ' · Primary' : ''}
                  </span>
                </div>
              ))
            ) : (
              <p className="muted">fallback 模式未读取显示器详情。</p>
            )}
          </section>
        </div>

        <section className="raw-zone">
          <div className="raw-sidebar">
            <div className="panel-title">
              <Terminal size={18} />
              <h3>fastfetch Modules</h3>
            </div>
            <div className="module-list">
              {(snapshot?.rawModules.length ? snapshot.rawModules : [{ type: 'Fallback', value: snapshot, error: undefined }]).map((module) => (
                <button
                  type="button"
                  key={module.type}
                  className={selectedModule === module.type ? 'module-button active' : 'module-button'}
                  onClick={() => setSelectedModule(module.type)}
                >
                  <span>{module.type}</span>
                  {module.error ? <Info size={14} /> : <CheckCircle2 size={14} />}
                </button>
              ))}
            </div>
          </div>
          <pre className="raw-view">{compactJson(selectedRaw?.value ?? snapshot)}</pre>
        </section>

        <footer className="footer">
          <span>
            <Shield size={15} />
            隐私模式默认开启
          </span>
          <span>
            <Package size={15} />
            Packages {snapshot?.packages?.all ?? 'N/A'}
          </span>
          <span>Generated {snapshot ? new Date(snapshot.generatedAt).toLocaleTimeString() : '--'}</span>
        </footer>
      </section>
    </main>
  )
}

function MetricRing({ value, label }: { value: number; label: string }): ReactElement {
  return (
    <div className="metric-ring" style={{ '--value': value } as CSSProperties}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="50" className="track" />
        <circle cx="60" cy="60" r="50" className="progress" pathLength="100" />
      </svg>
      <div>
        <strong>{value}%</strong>
        <span>{label}</span>
      </div>
    </div>
  )
}

function InfoCard({ icon, label, value, detail }: { icon: ReactElement; label: string; value: string; detail: string }): ReactElement {
  return (
    <article className="info-card">
      <span className="card-icon">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </article>
  )
}

function KeyValue({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="kv">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
