/// <reference types="vite/client" />

type RefreshReason = 'menu' | 'shortcut'

interface SystemSnapshot {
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
  rawModules: Array<{
    type: string
    value: unknown
    error?: string
  }>
  warnings: string[]
}

interface Window {
  systemLens: {
    getSnapshot: () => Promise<SystemSnapshot>
    openExternal: (url: string) => Promise<boolean>
    onRefresh: (handler: (reason: RefreshReason) => void) => () => void
  }
}
