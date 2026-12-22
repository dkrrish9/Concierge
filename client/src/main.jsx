import React, { Component } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 px-6 py-12 text-center">
          <div className="w-full rounded-2xl border border-rose-border bg-white p-6 shadow-xs">
            <h1 className="m-0 font-serif text-2xl font-bold text-burgundy-950">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-ink-muted">{this.state.message}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                className="cursor-pointer rounded-[10px] bg-burgundy-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-burgundy-950"
                onClick={this.handleRetry}
              >
                Try Again
              </button>
              <button
                type="button"
                className="cursor-pointer rounded-[10px] border border-rose-strong bg-blush-50 px-4 py-2 text-sm font-semibold text-burgundy-900 transition hover:bg-blush-200"
                onClick={() => window.location.reload()}
              >
                Reload Page
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
