import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something interrupted this view. Refreshing usually resolves it.';
      if (this.state.errorMessage.includes('Quota exceeded')) {
        friendly = 'Your daily Firestore free-tier quota has been reached. Quota resets daily at midnight Pacific.';
      } else if (this.state.errorMessage.includes('Missing or insufficient permissions')) {
        friendly = 'Permission denied for this workspace operation. Ensure you are a member of this workspace with a verified email.';
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-slate-100">
          <div className="max-w-lg w-full border border-slate-200 dark:border-[#202023] bg-white dark:bg-[#141416] rounded-xl p-8">
            <p className="text-xs font-mono text-rose-500 mb-2">Application Error</p>
            <h1 className="text-xl font-semibold font-display mb-3">Unable to display workspace</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
