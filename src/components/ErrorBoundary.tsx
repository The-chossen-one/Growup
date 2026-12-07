import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error boundary prevents blank screen; state renders safe Vietnamese fallback
  }

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="rounded-xl border border-rose-200 bg-white p-6 text-sm dark:border-rose-900 dark:bg-slate-900"
        >
          <h2 className="font-semibold text-rose-700 dark:text-rose-300">
            Phân hệ gặp sự cố hiển thị tạm thời
          </h2>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
            Vui lòng tải lại trang hoặc chuyển sang phân hệ khác để tiếp tục làm việc.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            Tải lại trang
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}
