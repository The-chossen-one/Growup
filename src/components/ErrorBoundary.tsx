import { Component, type ErrorInfo, type ReactNode } from 'react';
import { resetShellCacheAndReload } from '../lib/offlineCache';

interface ErrorBoundaryProps {
  children: ReactNode;
  fullScreen?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  safeHint: string;
  resetting: boolean;
}

function sanitizeErrorHint(error: Error | null | undefined): string {
  if (!error) return '';
  const name = typeof error.name === 'string' ? error.name.slice(0, 48) : 'Error';
  if (/ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed/i.test(error.message || '')) {
    return 'Phiên bản giao diện cũ chưa khớp với bản cập nhật mới.';
  }
  return `Mã sự cố: ${name}`;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, safeHint: '', resetting: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      safeHint: sanitizeErrorHint(error),
      resetting: false,
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error boundary prevents blank screen; state renders safe Vietnamese fallback
  }

  private handleResetCache = () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setState({ safeHint: 'Đang ngoại tuyến — không xóa bộ nhớ đệm giao diện để tránh mất khả năng mở ứng dụng.' });
      return;
    }
    this.setState({ resetting: true });
    void resetShellCacheAndReload();
  };

  private handleRetryInPlace = () => {
    this.setState({ hasError: false, safeHint: '', resetting: false });
  };

  render() {
    if (this.state.hasError) {
      const card = (
        <section
          role="alert"
          className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 text-sm shadow-sm dark:border-rose-900 dark:bg-slate-900"
        >
          <h2 className="font-semibold text-rose-700 dark:text-rose-300">
            Phân hệ gặp sự cố hiển thị tạm thời
          </h2>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
            Vui lòng tải lại trang hoặc làm mới bộ nhớ đệm giao diện (dữ liệu cá nhân, ảnh nền và chuông vẫn được giữ nguyên).
          </p>
          {this.state.safeHint && (
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              {this.state.safeHint}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleRetryInPlace}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              Thử lại
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Tải lại trang
            </button>
            <button
              type="button"
              disabled={this.state.resetting}
              onClick={this.handleResetCache}
              className="rounded-lg border border-stone-300 bg-stone-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {this.state.resetting ? 'Đang làm mới...' : 'Làm mới bộ nhớ đệm'}
            </button>
          </div>
        </section>
      );

      if (this.props.fullScreen) {
        return (
          <main className="flex min-h-screen items-center justify-center bg-[#F6F5F0] p-4 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
            {card}
          </main>
        );
      }

      return card;
    }

    return this.props.children;
  }
}
