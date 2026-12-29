import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

const CHUNK_RELOAD_KEY = 'doombot_chunk_reload_at';

function isChunkLoadError(error: Error): boolean {
  const msg = error?.message || '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    /Loading chunk [\w-]+ failed/i.test(msg)
  );
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[DoomBot ErrorBoundary]', error, info.componentStack);

    // Auto-recover once from stale hashed JS chunks after a fresh deployment
    if (isChunkLoadError(error)) {
      try {
        const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
        if (Date.now() - last > 15_000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore storage errors and leave manual Reload button visible
      }
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 space-y-4 shadow-[var(--panel-shadow)] text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#ED6A60]/15 border border-[#ED6A60]/35 flex items-center justify-center text-[var(--tone-red)]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-semibold tracking-tight">Workspace encountered an issue</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              A component failed to render safely. You can reload this view or return to the homepage.
            </p>
            {this.state.errorMessage && (
              <p className="text-[11px] font-mono-tech text-[var(--tone-red)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 mt-2 break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              onClick={this.handleReload}
              className="h-9 px-4 rounded-full bg-[var(--cta-bg)] text-[var(--cta-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reload App
            </button>
            <button
              onClick={this.handleHome}
              className="h-9 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-secondary)] transition-colors"
            >
              <Home className="h-3.5 w-3.5" /> Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
