import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { VpsReport } from '../lib/types';
import { formatReportCsv } from '../lib/vps';
import { encodeReportHashcode } from '../lib/hashcode';
import { copyToClipboard } from '../lib/clipboard';

interface ExportViewProps {
  report: VpsReport;
}

type ExportFormat = 'json' | 'csv' | 'hashcode';

export function ExportView({ report }: ExportViewProps) {
  const [format, setFormat] = useState<ExportFormat>('json');
  const [copied, setCopied] = useState(false);

  const safeHost = useMemo(
    () => report.system.hostname.replace(/[^a-zA-Z0-9._-]/g, '_') || 'vps-host',
    [report.system.hostname],
  );

  const output = useMemo(() => {
    if (format === 'json') {
      return JSON.stringify(report, null, 2);
    }
    if (format === 'csv') {
      return formatReportCsv(report);
    }
    const code = encodeReportHashcode(report);
    const origin =
      typeof window !== 'undefined' && window.location.origin ? window.location.origin : '';
    return origin ? `${code}\n\n# Shareable Dashboard URL\n${origin}/#r=${code}` : code;
  }, [report, format]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(output);
    setCopied(ok);
    if (ok) {
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const ext = format === 'hashcode' ? 'txt' : format;
    const mime =
      format === 'json'
        ? 'application/json'
        : format === 'csv'
          ? 'text/csv;charset=utf-8'
          : 'text/plain;charset=utf-8';
    const blob = new Blob([output], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vps-health-${safeHost}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fileLabel = `${safeHost}.${format === 'hashcode' ? 'vpsc1.txt' : format}`;
  const copyLabel =
    format === 'hashcode' ? 'Copy Code' : `Copy ${format.toUpperCase()}`;

  return (
    <section
      aria-label="Structured Report Export"
      className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormat('json')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                format === 'json'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              JSON Output
            </button>
            <button
              type="button"
              onClick={() => setFormat('csv')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                format === 'csv'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              CSV Output
            </button>
            <button
              type="button"
              onClick={() => setFormat('hashcode')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                format === 'hashcode'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Report Code
            </button>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{fileLabel}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                {copyLabel}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download
          </button>
        </div>
      </div>

      <div className="p-6 bg-slate-50 dark:bg-[#090D14] overflow-x-auto max-h-[560px]">
        <pre
          data-testid="export-preview"
          className={`font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 ${
            format === 'hashcode' ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
          }`}
        >
          {output}
        </pre>
      </div>
    </section>
  );
}
