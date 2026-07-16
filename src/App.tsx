import { Component, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { LakeDataProvider } from './data';
import Dashboard from './pages/Dashboard';
import DatasetDetail from './pages/DatasetDetail';
import Settings from './pages/Settings';

const THEME_KEY = 'lake-usage-theme';

// localStorage can throw inside a sandboxed iframe — never let it crash the app.
function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* sandboxed iframe without storage access */
  }
}

// Use CRIBL_BASE_PATH only when the app is actually served under it (deployed
// mode). In Live Preview the dev server serves at '/', and React Router
// renders nothing when the URL doesn't start with the basename.
function routerBasename(): string {
  const base = window.CRIBL_BASE_PATH;
  if (base && base !== '/' && window.location.pathname.startsWith(base)) return base;
  return '/';
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="standalone-note">
          <h1>Lake Credit Usage</h1>
          <p>Something went wrong rendering the app:</p>
          <p>
            <code>{this.state.error.message}</code>
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => {
    const stored = storageGet(THEME_KEY);
    if (stored === 'light') return false;
    if (stored === 'dark') return true;
    // Cribl UI defaults to dark; follow it unless the OS explicitly prefers light.
    return !window.matchMedia('(prefers-color-scheme: light)').matches;
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    storageSet(THEME_KEY, dark ? 'dark' : 'light');
  }, [dark]);
  return [dark, () => setDark((d) => !d)];
}

function App() {
  const [dark, toggleTheme] = useTheme();

  if (!window.CRIBL_API_URL) {
    return (
      <div className="standalone-note">
        <h1>Lake Credit Usage</h1>
        <p>
          This app reads Cribl APIs and must run inside the Cribl UI. Start it with{' '}
          <code>npm run dev</code> and open it through Live Preview, or deploy it and launch it
          from the Apps menu.
        </p>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <BrowserRouter basename={routerBasename()}>
        <LakeDataProvider>
        <div className="app-shell">
          <header className="app-header">
            <h1 className="app-title">
              Lake Credit Usage
              <span className="sub">Per-dataset Cribl Lake storage, ingest, and credit estimates</span>
            </h1>
            <nav className="app-nav">
              <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
                Dashboard
              </NavLink>
              <NavLink to="/settings" className={({ isActive }) => (isActive ? 'active' : '')}>
                Settings
              </NavLink>
              <button
                className="icon-button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                title="Toggle color theme"
              >
                {dark ? '☀' : '☾'}
              </button>
            </nav>
          </header>
          <Routes>
            <Route path="/" element={<Dashboard dark={dark} />} />
            <Route path="/dataset/:id" element={<DatasetDetail dark={dark} />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </div>
        </LakeDataProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
