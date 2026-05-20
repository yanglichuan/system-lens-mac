# System Lens

System Lens 是一个 macOS 系统信息展示工具，采用 Electron + React + TypeScript 构建，优先通过 fastfetch 获取硬件和系统信息，并在未安装 fastfetch 时自动回退到 macOS 原生命令。

## 功能

- fastfetch JSON 信息采集
- macOS 原生 fallback：`system_profiler`、`sysctl`、`df`、`uptime`
- 展示系统、机型、芯片、内存、磁盘、显示器、运行时间、负载、软件包统计
- 默认隐私模式，隐藏序列号、UUID、主机名等敏感信息
- 一键刷新、一键复制摘要
- macOS DMG 打包

## 开发

```bash
npm install
npm run dev
```

## 构建 macOS DMG

```bash
npm run dist:mac
```

构建产物在 `release/` 目录。

## fastfetch

安装 fastfetch 后信息更完整：

```bash
brew install fastfetch
```

没有安装 fastfetch 时，应用仍能展示核心系统信息。

## 分发说明

当前 DMG 未做 Apple Developer ID 签名和 notarization。面向公开用户大规模分发时，建议接入正式签名链路。
