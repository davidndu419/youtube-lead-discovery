import { Component, type PropsWithChildren } from 'react'
export class Recovery extends Component<PropsWithChildren> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    console.error(
      JSON.stringify({ event: 'ui.render_failed', reference: crypto.randomUUID() }),
    )
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <section role="alert" className="space-y-3 p-6">
        <h2 className="font-bold">This view could not open</h2>
        <p>
          Check your connection and reload. If you submitted a reply, check its status
          before trying again.
        </p>
        <button className="underline" onClick={() => window.location.reload()}>
          Reload page
        </button>{' '}
        <a className="underline" href="/">
          Return to dashboard
        </a>
      </section>
    )
  }
}
