import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'حصل خطأ غير متوقع',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F6F5] flex items-center justify-center p-6 text-right" dir="rtl">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-sm border border-slate-200 space-y-4">
            <h2 className="text-xl font-bold text-red-600">حصل خطأ في التطبيق</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              بياناتك محفوظة بأمان على جهازك. جرب إعادة تحميل الصفحة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[50px] rounded-2xl bg-[#1A7F4B] text-white font-bold text-base active:scale-[0.98] transition-transform"
            >
              إعادة التشغيل
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
