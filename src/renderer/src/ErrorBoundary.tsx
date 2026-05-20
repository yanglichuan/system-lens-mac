import { Component, ErrorInfo, ReactNode } from 'react'

type Props = {
  children: ReactNode
}

type State = {
  hasError: boolean
  message: string
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: ''
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('System Lens renderer crashed', error, info)
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children

    return (
      <main className="fallback-screen">
        <section>
          <p className="eyebrow">System Lens</p>
          <h1>界面加载异常</h1>
          <p>渲染层出现了未捕获异常。可以刷新窗口重试，或者在开发者工具中查看详细日志。</p>
          <code>{this.state.message}</code>
          <button type="button" onClick={() => window.location.reload()}>
            重新加载
          </button>
        </section>
      </main>
    )
  }
}
