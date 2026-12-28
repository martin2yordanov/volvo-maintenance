import { Component } from 'react'
import { reportError } from './lib/reportError.js'

// Without this, one error thrown while drawing any screen unmounts the whole
// app and leaves a blank page with nothing to press.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    reportError(error)
    console.error('[error-boundary]', error, info?.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="config-needed" role="alert">
        <h1>Нещо се обърка</h1>
        <p>Екранът не можа да се зареди. Данните ти са запазени на това устройство.</p>
        <button className="btn btn-pri" onClick={() => window.location.reload()}>Опитай пак</button>
      </div>
    )
  }
}
