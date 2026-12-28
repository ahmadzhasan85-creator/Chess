import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  public componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#302e2b] text-[#f3f2ef] flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-[#262421] border border-[#3c3a37] rounded-lg p-6 text-center space-y-4">
            <h2 className="text-xl font-bold">حدث خطأ غير متوقع</h2>
            <p className="text-sm text-[#aba8a2] break-words">
              يرجى إعادة تحميل الصفحة للمتابعة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="chess-btn-primary px-6 py-2.5 rounded-md text-sm"
            >
              إعادة التحميل
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
