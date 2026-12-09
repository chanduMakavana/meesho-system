import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error) {
    if (typeof console !== 'undefined' && console.error) {
      console.error('UI ErrorBoundary caught:', error);
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-surface border border-line rounded-2xl shadow-sm p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rosewood-soft text-rosewood-ink border border-rosewood-border flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-ink">Kuch Technical Error Aa Gaya</h1>
            <p className="text-xs text-ink-subtle mt-1 break-words">
              {this.state.errorMessage}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                if (window.location.hash) {
                  window.history.replaceState(null, '', window.location.pathname);
                }
              }}
              className="px-4 py-2 rounded-lg border border-line-strong bg-surface text-ink-muted text-xs font-semibold hover:bg-surface-hover hover:text-ink cursor-pointer"
            >
              Try Recover
            </button>
          </div>
        </div>
      </div>
    );
  }
}
