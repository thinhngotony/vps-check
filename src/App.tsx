import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Moon, Sun, AlertCircle, Link2 } from 'lucide-react';
import type { DiskBenchmarkResult, ProfileId, VpsReport } from './lib/types';
import { PRESET_PROFILES } from './lib/vps';
import { decodeReportHashcode } from './lib/hashcode';
import { DashboardView } from './components/DashboardView';
import { TerminalFrameView } from './components/TerminalFrameView';
import { CompareView } from './components/CompareView';
import { ExportView } from './components/ExportView';
import { ScriptView } from './components/ScriptView';
import { ImportReportDrawer } from './components/ImportReportDrawer';

type ActiveTab = 'dashboard' | 'terminal' | 'compare' | 'export' | 'script';

const NAV_TABS: { id: ActiveTab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'terminal', label: 'Terminal Frame' },
  { id: 'compare', label: 'Compare' },
  { id: 'export', label: 'Export' },
  { id: 'script', label: 'Bash Script' },
];

const STATIC_PROFILES: { id: Exclude<ProfileId, 'imported'>; label: string }[] = [
  { id: 'live', label: 'Live Container' },
  { id: 'reference-xeon', label: 'Xeon Debian 13' },
  { id: 'macos-m2', label: 'Apple M2 Pro' },
  { id: 'legacy-vps', label: 'Legacy VPS' },
];

function DashboardSkeleton() {
  return (
    <div
      aria-label="Loading host inspection"
      className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden animate-pulse"
    >
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div className="h-5 w-72 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-96 max-w-full rounded bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="p-5 border-b border-slate-200 dark:border-slate-800 lg:odd:border-r space-y-3"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-full rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [profile, setProfile] = useState<ProfileId>('live');
  const [liveReport, setLiveReport] = useState<VpsReport | null>(null);
  const [importedReport, setImportedReport] = useState<VpsReport | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [hashError, setHashError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [benchmarking, setBenchmarking] = useState(false);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);
  const [benchmarkSizeMb, setBenchmarkSizeMb] = useState(64);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('vps-check-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore storage errors
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('vps-check-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Decode #r=vpsc1... from URL hash on initial load & hashchange
  const loadFromUrlHash = useCallback(() => {
    const hash = window.location.hash;
    if (!hash || !hash.includes('r=')) return;
    const res = decodeReportHashcode(hash);
    if (res.ok) {
      setImportedReport(res.report);
      setProfile('imported');
      setActiveTab('dashboard');
      setHashError(null);
    } else {
      setHashError(`Invalid URL report code: ${res.error}`);
    }
  }, []);

  useEffect(() => {
    loadFromUrlHash();
    window.addEventListener('hashchange', loadFromUrlHash);
    return () => window.removeEventListener('hashchange', loadFromUrlHash);
  }, [loadFromUrlHash]);

  const fetchLiveHost = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch('/api/inspect');
      if (!res.ok) {
        throw new Error(`Host inspection failed (${res.status})`);
      }
      const data: VpsReport = await res.json();
      setLiveReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect host');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveHost(false);
  }, [fetchLiveHost]);

  const handleRunBenchmark = async () => {
    setBenchmarking(true);
    setBenchmarkError(null);
    try {
      const res = await fetch('/api/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sizeMb: benchmarkSizeMb }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Disk benchmark failed');
      }
      const result: DiskBenchmarkResult = await res.json();
      setLiveReport((prev) =>
        prev
          ? {
              ...prev,
              benchmark: result,
              network: { ...prev.network, downloadSpeed: result.downloadSpeed },
            }
          : prev,
      );
    } catch (err) {
      setBenchmarkError(err instanceof Error ? err.message : 'Disk benchmark failed');
    } finally {
      setBenchmarking(false);
    }
  };

  const handleImportReport = (report: VpsReport, hashcode: string) => {
    setImportedReport(report);
    setProfile('imported');
    setImportOpen(false);
    setHashError(null);
    if (activeTab === 'script') setActiveTab('dashboard');
    try {
      window.history.replaceState(null, '', `#r=${hashcode}`);
    } catch {
      // ignore history errors in sandboxed iframes
    }
  };

  const activeReport: VpsReport | null =
    profile === 'live'
      ? liveReport
      : profile === 'imported'
        ? importedReport
        : PRESET_PROFILES[profile];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Top Bar: strict 3-zone contract */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1420]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('dashboard');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            VPS Health Check
          </a>

          <nav aria-label="Primary views" className="hidden md:flex items-center gap-6">
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-cyan-600 dark:border-cyan-400 text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setProfile('live');
                if (window.location.hash.includes('r=')) {
                  try {
                    window.history.replaceState(
                      null,
                      '',
                      window.location.pathname + window.location.search,
                    );
                  } catch {
                    // ignore in sandboxed iframes
                  }
                }
                fetchLiveHost(true);
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {refreshing ? 'Checking…' : 'Re-run Check'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main id="top" className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* Mobile Navigation Strip */}
        <nav
          aria-label="Mobile views"
          className="flex md:hidden items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Host Profile
            </span>
            <div
              role="group"
              aria-label="Host profile selector"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#111723] border border-slate-200 dark:border-slate-800"
            >
              {importedReport && (
                <button
                  type="button"
                  onClick={() => setProfile('imported')}
                  aria-pressed={profile === 'imported'}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    profile === 'imported'
                      ? 'bg-cyan-600 text-white shadow-xs'
                      : 'text-cyan-700 dark:text-cyan-400 hover:bg-white/60 dark:hover:bg-slate-800'
                  }`}
                >
                  Imported: {importedReport.system.hostname}
                </button>
              )}
              {STATIC_PROFILES.map((opt) => {
                const selected = profile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setProfile(opt.id);
                      if (window.location.hash.includes('r=')) {
                        try {
                          window.history.replaceState(null, '', window.location.pathname + window.location.search);
                        } catch {
                          // ignore in sandboxed iframes
                        }
                      }
                    }}
                    aria-pressed={selected}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen((prev) => !prev)}
              aria-expanded={importOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                importOpen
                  ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              Import Code
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  Light Mode
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                  Dark Mode
                </>
              )}
            </button>
          </div>
        </div>

        {/* Inline Hashcode Import Drawer */}
        {importOpen && (
          <ImportReportDrawer
            onImport={handleImportReport}
            onClose={() => setImportOpen(false)}
          />
        )}

        {/* URL Hash Error Banner */}
        {hashError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-sm flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {hashError}
            </span>
            <button
              type="button"
              onClick={() => setHashError(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Benchmark Error Alert */}
        {benchmarkError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {benchmarkError}
            </span>
            <button
              type="button"
              onClick={() => setBenchmarkError(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active View Content */}
        {activeTab === 'script' ? (
          <ScriptView />
        ) : profile === 'live' && loading ? (
          <DashboardSkeleton />
        ) : profile === 'live' && error && !liveReport ? (
          <div
            role="alert"
            className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-4"
          >
            <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => fetchLiveHost(true)}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer"
            >
              Retry Inspection
            </button>
          </div>
        ) : activeReport ? (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                report={activeReport}
                benchmarking={benchmarking}
                benchmarkSizeMb={benchmarkSizeMb}
                onBenchmarkSizeChange={setBenchmarkSizeMb}
                onRunBenchmark={handleRunBenchmark}
              />
            )}
            {activeTab === 'terminal' && <TerminalFrameView report={activeReport} />}
            {activeTab === 'compare' && (
              <CompareView
                primaryReport={activeReport}
                liveReport={liveReport}
                importedReport={importedReport}
              />
            )}
            {activeTab === 'export' && <ExportView report={activeReport} />}
          </>
        ) : null}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 mt-auto">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>vps-check · Compact VPS Health Inspection</span>
          <span>MIT License · Linux, macOS & BSD · Stateless Web Console</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
