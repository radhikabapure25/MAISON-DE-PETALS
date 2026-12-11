import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    const raw = (error?.message || '').trim();
    const looksTechnical =
      !raw ||
      raw.startsWith('{') ||
      raw.includes('authInfo') ||
      raw.includes('operationType') ||
      raw.length > 160;
    return {
      hasError: true,
      errorMessage: looksTechnical
        ? 'Something unexpected happened while loading this view. Your bag is safe—please return to the boutique and try again.'
        : raw,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Maison de Petals UI ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF5F0] dark:bg-[#161110] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-8">
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-3">
              Something interrupted your session
            </h2>
            <p className="text-sm text-[#786259] dark:text-[#C9B7AE] leading-relaxed mb-6 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-6 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors cursor-pointer"
            >
              Return to Maison de Petals
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
