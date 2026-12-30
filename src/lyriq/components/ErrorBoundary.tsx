import { Component, ErrorInfo, ReactNode } from 'react';
import { installGlobalErrorReporting, reportClientError } from '@/lyriq/utils/reportClientError';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  private uninstallGlobal?: () => void;

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidMount() {
    this.uninstallGlobal = installGlobalErrorReporting();
  }

  componentWillUnmount() {
    this.uninstallGlobal?.();
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error:', error, info.componentStack);
    reportClientError({
      source: 'boundary',
      message: error?.message || String(error),
      detail: info.componentStack || error?.stack,
    });
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div role="alert" className="min-h-screen bg-ios-bg text-ios-text flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-ios-sheet border border-ios-border rounded-2xl p-6 shadow-xl space-y-4">
          <h2 className="text-xl font-semibold">Something went wrong</h2>
          <p className="text-sm text-neutral-400">
            Songs are saved in this browser as you work, so reloading should bring back your last saved state.
          </p>
          <pre className="text-left text-xs text-neutral-500 bg-black/30 rounded-lg p-3 overflow-auto max-h-32 whitespace-pre-wrap">
            {this.state.error.message}
          </pre>
          <div className="flex gap-2 justify-center">
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium transition cursor-pointer"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[var(--lq-cta)] hover:bg-[var(--lq-cta-hover)] text-[var(--lq-on-cta)] rounded-full text-sm font-medium transition cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
