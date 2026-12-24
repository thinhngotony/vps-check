import { useState } from 'react';
import { Check, Copy, Link2, X, AlertCircle } from 'lucide-react';
import type { VpsReport } from '../lib/types';
import { decodeReportHashcode, encodeReportHashcode } from '../lib/hashcode';
import { PRESET_PROFILES } from '../lib/vps';
import { copyToClipboard } from '../lib/clipboard';

interface ImportReportDrawerProps {
  onImport: (report: VpsReport, hashcode: string) => void;
  onClose: () => void;
}

export function ImportReportDrawer({ onImport, onClose }: ImportReportDrawerProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const origin =
    typeof window !== 'undefined' && window.location.origin ? window.location.origin : '';
  const oneLiner = origin
    ? `curl -fsSL ${origin}/check-vps.sh | bash -s -- --web ${origin}`
    : 'curl -fsSL https://raw.githubusercontent.com/thinhngotony/vps-check/master/check-vps.sh | bash';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = decodeReportHashcode(input);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    onImport(res.report, res.hashcode);
  };

  const handleLoadSample = () => {
    const sample = encodeReportHashcode(PRESET_PROFILES['macos-m2']);
    setInput(sample);
    setError(null);
  };

  const handleCopyCommand = async () => {
    const ok = await copyToClipboard(oneLiner);
    setCopiedCmd(ok);
    if (ok) {
      setTimeout(() => setCopiedCmd(false), 1800);
    }
  };

  return (
    <section
      aria-label="Import VPS Report Hashcode"
      className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
            Import Remote VPS Report Code
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Paste a stateless <span className="font-mono">vpsc1.</span> hashcode, a share URL, or{' '}
            <span className="font-mono">--json</span> output from any Linux or macOS host. Nothing is uploaded to a database.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close import panel"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Single-command reference */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#090D14] border border-slate-200 dark:border-slate-800">
        <code className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate">
          {oneLiner}
        </code>
        <button
          type="button"
          onClick={handleCopyCommand}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          {copiedCmd ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy Command
            </>
          )}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="hashcode-input" className="sr-only">
            Report hashcode, share URL, or JSON output
          </label>
          <textarea
            id="hashcode-input"
            rows={2}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                const res = decodeReportHashcode(input);
                if (!res.ok) {
                  setError(res.error);
                } else {
                  setError(null);
                  onImport(res.report, res.hashcode);
                }
              }
            }}
            placeholder="Paste vpsc1.eyJ2Ijox... or https://.../#r=vpsc1... or raw --json"
            className="w-full rounded-lg px-3.5 py-2.5 font-mono text-xs bg-slate-50 dark:bg-[#090D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-cyan-500"
          />
        </div>

        {error && (
          <p
            role="alert"
            data-testid="import-error"
            className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleLoadSample}
            className="text-xs font-medium text-cyan-700 dark:text-cyan-400 hover:underline cursor-pointer"
          >
            Fill sample macOS M2 hashcode
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors cursor-pointer"
            >
              Load Report
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
