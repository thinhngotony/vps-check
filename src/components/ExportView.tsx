import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { VpsReport } from '../lib/types';
import { formatReportCsv } from '../lib/vps';

interface ExportViewProps {
  report: VpsReport;
}

export function ExportView({ report }: ExportViewProps) {
  const [format, setFormat] = useState<'json' | 'csv'>('json');
  const [copied, setCopied] = useState(false);

  const output = useMemo(() => {
    if (format === 'json') {
      return JSON.stringify(report, null, 2);
    }
    return formatReportCsv(report);
  }, [report, format]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const mime = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    const blob = new Blob([output], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vps-health-${report.system.hostname}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Structured Report Export"
      className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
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
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {report.system.hostname}.{format}
          </span>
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
                Copy {format.toUpperCase()}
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
          className="font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre"
        >
          {output}
        </pre>
      </div>
    </section>
  );
}
