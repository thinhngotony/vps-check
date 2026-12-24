import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { copyToClipboard } from '../lib/clipboard';

export function ScriptView() {
  const [scriptText, setScriptText] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://your-host';

  const cliSnippets = [
    {
      id: 'web-link',
      label: 'Run on any Linux or macOS host and generate a clickable dashboard link',
      command: `curl -fsSL ${origin}/check-vps.sh | bash -s -- --web ${origin}`,
    },
    {
      id: 'fast',
      label: 'Instant check (skip disk & download benchmarks, ~2 seconds)',
      command: `curl -fsSL ${origin}/check-vps.sh | bash -s -- --fast --web ${origin}`,
    },
    {
      id: 'json',
      label: 'Machine-readable JSON output for automation or CI',
      command: 'bash check-vps.sh --json',
    },
    {
      id: 'ssh',
      label: 'Run over SSH with explicit terminal width',
      command: 'ssh root@<host> -p <port> "COLUMNS=110 bash /path/to/check-vps.sh"',
    },
  ];

  useEffect(() => {
    let active = true;
    fetch('/api/script')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load check-vps.sh');
        return res.json();
      })
      .then((data: { content: string }) => {
        if (active) {
          setScriptText(data.content);
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const copyText = async (id: string, text: string) => {
    const ok = await copyToClipboard(text);
    setCopiedId(ok ? id : null);
    if (ok) {
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    }
  };

  const downloadScript = () => {
    if (!scriptText) return;
    const blob = new Blob([scriptText], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'check-vps.sh';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section
        aria-label="CLI Usage Commands"
        className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Single-Command Inspection (Linux, macOS & BSD)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Supports x86_64 and ARM64 (Apple Silicon / Graviton), native disk + CPU + download benchmarks, and prints a stateless report code to open directly in this dashboard.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {cliSnippets.map((item) => (
            <div
              key={item.id}
              className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {item.label}
                </div>
                <code className="block font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                  {item.command}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copyText(item.id, item.command)}
                aria-label={`Copy ${item.label}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
              >
                {copiedId === item.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section
        aria-label="Original check-vps.sh Source"
        className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              check-vps.sh
            </span>
            {scriptText && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {scriptText.split('\n').length} lines
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copyText('full-script', scriptText)}
              disabled={!scriptText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === 'full-script' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy Script
                </>
              )}
            </button>
            <button
              type="button"
              onClick={downloadScript}
              disabled={!scriptText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download .sh
            </button>
          </div>
        </div>

        <div className="p-6 bg-slate-50 dark:bg-[#090D14] overflow-x-auto max-h-[460px]">
          {loading ? (
            <div className="space-y-2 animate-pulse">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-3.5 rounded bg-slate-200 dark:bg-slate-800"
                  style={{ width: `${55 + ((i * 17) % 40)}%` }}
                />
              ))}
            </div>
          ) : error ? (
            <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
          ) : (
            <pre className="font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-300 whitespace-pre">
              {scriptText}
            </pre>
          )}
        </div>
      </section>
    </div>
  );
}
