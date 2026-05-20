import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import os from 'node:os'
import { promisify } from 'node:util'

type RawModule = {
  type: string
  value: unknown
  error?: string
}

type SystemSnapshot = {
  source: 'fastfetch' | 'fallback'
  generatedAt: string
  identity: {
    title: string
    userName?: string
    hostName?: string
    shell?: string
  }
  os: {
    name: string
    version: string
    kernel?: string
    architecture?: string
  }
  host: {
    name: string
    family?: string
    vendor?: string
    serial?: string
    uuid?: string
  }
  hardware: {
    cpu: string
    gpu?: string
    memoryBytes: number
    cores?: number
  }
  runtime: {
    uptimeMs?: number
    bootTime?: string
    loadAverage?: number[]
  }
  storage: Array<{
    name: string
    mount: string
    totalBytes: number
    usedBytes: number
    availableBytes: number
  }>
  displays: Array<{
    name: string
    resolution: string
    refreshRate?: number
    type?: string
    primary?: boolean
  }>
  packages?: {
    all?: number
    brew?: number
    brewCask?: number
  }
  rawModules: RawModule[]
  warnings: string[]
}

const execFileAsync = promisify(execFile)
const commandEnv = {
  ...process.env,
  PATH: ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin', process.env.PATH]
    .filter(Boolean)
    .join(':')
}

let mainWindow: BrowserWindow | null = null

function createMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'System',
      submenu: [
        {
          label: 'Refresh',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.send('snapshot:refresh', 'shortcut')
        },
        {
          label: 'Refresh from Menu',
          click: () => mainWindow?.webContents.send('snapshot:refresh', 'menu')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 980,
    minHeight: 660,
    title: 'System Lens',
    backgroundColor: '#0b1013',
    show: false,
    trafficLightPosition: { x: 18, y: 18 },
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(() => undefined)
    return { action: 'deny' }
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) {
    mainWindow.loadURL(rendererUrl).catch(() => undefined)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html')).catch(() => undefined)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return String(value)
  return fallback
}

function numberValue(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function moduleResult(modules: RawModule[], type: string): unknown {
  return modules.find((module) => module.type === type)?.value
}

function parseFastfetch(raw: string): RawModule[] {
  const parsed = JSON.parse(raw) as unknown
  if (!Array.isArray(parsed)) throw new Error('fastfetch returned non-array JSON')

  return parsed
    .filter(isRecord)
    .map((item) => ({
      type: text(item.type, 'Unknown'),
      value: 'result' in item ? item.result : null,
      error: 'error' in item ? text(item.error) : undefined
    }))
}

function storageFromFastfetch(modules: RawModule[]): SystemSnapshot['storage'] {
  const disk = moduleResult(modules, 'Disk')
  const disks = Array.isArray(disk) ? disk : disk ? [disk] : []

  return disks
    .filter(isRecord)
    .filter((item) => {
      const volumeType = Array.isArray(item.volumeType) ? item.volumeType.map(String) : []
      return text(item.mountpoint) === '/' || !volumeType.includes('Hidden')
    })
    .map((item, index) => {
      const bytes = isRecord(item.bytes) ? item.bytes : {}
      return {
        name: text(item.name, `Disk ${index + 1}`),
        mount: text(item.mountpoint ?? item.mountFrom ?? item.filesystem, '/'),
        totalBytes: numberValue(bytes.total ?? item.bytesTotal ?? item.size),
        usedBytes: numberValue(bytes.used ?? item.bytesUsed ?? item.used),
        availableBytes: numberValue(bytes.available ?? item.bytesAvailable ?? item.available)
      }
    })
}

function displaysFromFastfetch(modules: RawModule[]): SystemSnapshot['displays'] {
  const display = moduleResult(modules, 'Display')
  const displays = Array.isArray(display) ? display : display ? [display] : []

  return displays.filter(isRecord).map((item, index) => {
    const output = isRecord(item.output) ? item.output : {}
    const scaled = isRecord(item.scaled) ? item.scaled : {}
    const width = numberValue(output.width || scaled.width)
    const height = numberValue(output.height || scaled.height)

    return {
      name: text(item.name, `Display ${index + 1}`),
      resolution: width && height ? `${width} x ${height}` : 'Unknown',
      refreshRate: typeof item.refreshRate === 'number' ? item.refreshRate : undefined,
      type: text(item.type, undefined),
      primary: typeof item.primary === 'boolean' ? item.primary : undefined
    }
  })
}

function buildSnapshotFromFastfetch(modules: RawModule[]): SystemSnapshot {
  const title = isRecord(moduleResult(modules, 'Title')) ? (moduleResult(modules, 'Title') as Record<string, unknown>) : {}
  const osInfo = isRecord(moduleResult(modules, 'OS')) ? (moduleResult(modules, 'OS') as Record<string, unknown>) : {}
  const host = isRecord(moduleResult(modules, 'Host')) ? (moduleResult(modules, 'Host') as Record<string, unknown>) : {}
  const kernel = isRecord(moduleResult(modules, 'Kernel')) ? (moduleResult(modules, 'Kernel') as Record<string, unknown>) : {}
  const cpu = isRecord(moduleResult(modules, 'CPU')) ? (moduleResult(modules, 'CPU') as Record<string, unknown>) : {}
  const gpuValue = moduleResult(modules, 'GPU')
  const gpu = Array.isArray(gpuValue) ? gpuValue.find(isRecord) : gpuValue
  const memory = isRecord(moduleResult(modules, 'Memory')) ? (moduleResult(modules, 'Memory') as Record<string, unknown>) : {}
  const uptime = isRecord(moduleResult(modules, 'Uptime')) ? (moduleResult(modules, 'Uptime') as Record<string, unknown>) : {}
  const packages = isRecord(moduleResult(modules, 'Packages')) ? (moduleResult(modules, 'Packages') as Record<string, unknown>) : {}
  const shellInfo = isRecord(moduleResult(modules, 'Shell')) ? (moduleResult(modules, 'Shell') as Record<string, unknown>) : {}
  const cpuCores = isRecord(cpu.cores) ? cpu.cores : {}

  return {
    source: 'fastfetch',
    generatedAt: new Date().toISOString(),
    identity: {
      title: `${text(title.userName, os.userInfo().username)}@${text(title.hostName, os.hostname())}`,
      userName: text(title.userName, os.userInfo().username),
      hostName: text(title.hostName, os.hostname()),
      shell: text(shellInfo.prettyName || shellInfo.exeName || title.userShell, process.env.SHELL)
    },
    os: {
      name: text(osInfo.prettyName || osInfo.name, os.type()),
      version: text(osInfo.version || osInfo.versionID, os.release()),
      kernel: text(kernel.release, os.release()),
      architecture: text(kernel.architecture, os.arch())
    },
    host: {
      name: text(host.name, os.hostname()),
      family: text(host.family, undefined),
      vendor: text(host.vendor, undefined),
      serial: text(host.serial, undefined),
      uuid: text(host.uuid, undefined)
    },
    hardware: {
      cpu: text(cpu.name || cpu.cpu, os.cpus()[0]?.model ?? 'Unknown CPU'),
      gpu: isRecord(gpu) ? text(gpu.name || gpu.vendor, undefined) : undefined,
      memoryBytes: numberValue(memory.total || memory.bytesTotal, os.totalmem()),
      cores: numberValue(cpuCores.physical ?? cpuCores.online ?? cpu.cores, os.cpus().length)
    },
    runtime: {
      uptimeMs: numberValue(uptime.uptime, os.uptime() * 1000),
      bootTime: text(uptime.bootTime, undefined),
      loadAverage: os.loadavg()
    },
    storage: storageFromFastfetch(modules),
    displays: displaysFromFastfetch(modules),
    packages: {
      all: numberValue(packages.all, undefined as unknown as number),
      brew: numberValue(packages.brew, undefined as unknown as number),
      brewCask: numberValue(packages.brewCask, undefined as unknown as number)
    },
    rawModules: modules,
    warnings: modules.filter((module) => module.error).map((module) => `${module.type}: ${module.error}`)
  }
}

async function runFastfetch(): Promise<SystemSnapshot> {
  if (process.env.SYSTEM_LENS_DISABLE_FASTFETCH === '1') {
    throw new Error('fastfetch disabled by SYSTEM_LENS_DISABLE_FASTFETCH')
  }

  const { stdout } = await execFileAsync('fastfetch', ['--format', 'json'], {
    env: commandEnv,
    timeout: 9000,
    maxBuffer: 1024 * 1024 * 8
  })
  return buildSnapshotFromFastfetch(parseFastfetch(stdout))
}

async function run(command: string, args: string[], timeout = 5000): Promise<string> {
  const { stdout } = await execFileAsync(command, args, {
    env: commandEnv,
    timeout,
    maxBuffer: 1024 * 1024 * 4
  })
  return stdout
}

async function fallbackSnapshot(reason: string): Promise<SystemSnapshot> {
  const [hardwareRaw, dfRaw, cpuBrandRaw] = await Promise.all([
    run('/usr/sbin/system_profiler', ['SPHardwareDataType', '-json'], 9000).catch(() => ''),
    run('/bin/df', ['-k', '/']).catch(() => ''),
    run('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string']).catch(() => '')
  ])

  let hardware: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(hardwareRaw) as unknown
    if (isRecord(parsed) && Array.isArray(parsed.SPHardwareDataType) && isRecord(parsed.SPHardwareDataType[0])) {
      hardware = parsed.SPHardwareDataType[0]
    }
  } catch {
    hardware = {}
  }

  const diskLine = dfRaw.trim().split('\n')[1]?.trim().split(/\s+/) ?? []
  const totalBytes = numberValue(Number(diskLine[1])) * 1024
  const usedBytes = numberValue(Number(diskLine[2])) * 1024
  const availableBytes = numberValue(Number(diskLine[3])) * 1024

  return {
    source: 'fallback',
    generatedAt: new Date().toISOString(),
    identity: {
      title: `${os.userInfo().username}@${os.hostname()}`,
      userName: os.userInfo().username,
      hostName: os.hostname(),
      shell: process.env.SHELL
    },
    os: {
      name: 'macOS',
      version: os.release(),
      kernel: os.release(),
      architecture: os.arch()
    },
    host: {
      name: text(hardware.machine_name, os.hostname()),
      family: text(hardware.machine_model, undefined),
      vendor: 'Apple Inc.',
      serial: text(hardware.serial_number, undefined),
      uuid: text(hardware.platform_UUID, undefined)
    },
    hardware: {
      cpu: text(hardware.chip_type, cpuBrandRaw.trim() || os.cpus()[0]?.model || 'Unknown CPU'),
      memoryBytes: os.totalmem(),
      cores: os.cpus().length
    },
    runtime: {
      uptimeMs: os.uptime() * 1000,
      loadAverage: os.loadavg()
    },
    storage: [
      {
        name: diskLine[0] || 'System Disk',
        mount: diskLine[8] || '/',
        totalBytes,
        usedBytes,
        availableBytes
      }
    ],
    displays: [],
    rawModules: [],
    warnings: [`fastfetch unavailable or failed: ${reason}`]
  }
}

async function getSnapshot(): Promise<SystemSnapshot> {
  try {
    const snapshot = await runFastfetch()
    if (snapshot.storage.length === 0) {
      const fallback = await fallbackSnapshot('fastfetch returned no disk module')
      snapshot.storage = fallback.storage
      snapshot.warnings.push('Disk information filled by macOS fallback.')
    }
    return snapshot
  } catch (error) {
    return fallbackSnapshot(error instanceof Error ? error.message : 'unknown error')
  }
}

app.whenReady().then(() => {
  app.setName('System Lens')
  createMenu()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

ipcMain.handle('snapshot:get', () => getSnapshot())

ipcMain.handle('system:open-external', async (_event, url: string) => {
  await shell.openExternal(url)
  return true
})
