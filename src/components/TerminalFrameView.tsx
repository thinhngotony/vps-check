import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { TerminalTokenColor, VpsReport } from '../lib/types';
import { renderTerminalFrame } from '../lib/vps';
import { copyToClipboard } from '../lib/clipboard';

interface TerminalFrameViewProps {
  report: VpsReport;
}

const WIDTH_PRESETS = [
  { label: '72 Compact', cols: 72 },
  { label: '92 Standard', cols: 92 },
  { label: '110 Default', cols: 110 },
  { label: '120 Wide', cols: 120 },
];

function tokenClassName(color: TerminalTokenColor, bold?: boolean): string {
  const weight = bold ? 'font-bold' : '';
  switch (color) {
    case 'border':
      return `text-slate-600 ${weight}`;
    case 'cyan':
      return `text-cyan-300 ${weight}`;
    case 'white':
      return `text-white ${weight}`;
    case 'light':
      return `text-slate-200 ${weight}`;
    case 'muted':
      return `text-slate-400 ${weight}`;
    case 'dim':
      return `text-slate-500 ${weight}`;
    case 'green':
      return `text-emerald-400 ${weight}`;
    case 'amber':
      return `text-amber-400 ${weight}`;
    case 'red':
      return `text-rose-400 ${weight}`;
    case 'badge-ok':
      return `bg-emerald-950 text-emerald-300 ${weight}`;
    case 'badge-fail':
      return `bg-rose-950 text-rose-300 ${weight}`;
    case 'badge-warn':
      return `bg-amber-950 text-amber-300 ${weight}`;
  }
}

export function TerminalFrameView({ report }: TerminalFrameViewProps) {
  const [columns, setColumns] = useState(110);
  const [copied, setCopied] = useState(false);

  const frame = useMemo(() => renderTerminalFrame(report, columns), [report, columns]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(frame.plainText);
    setCopied(ok);
    if (ok) {
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <section
      aria-label="17-Line Terminal Frame Preview"
      className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      {/* Controls bar */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <label
            htmlFor="terminal-columns-slider"
            className="text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            Terminal Width
          </label>
          <input
            id="terminal-columns-slider"
            type="range"
            min={68}
            max={120}
            value={columns}
            onChange={(e) => setColumns(Number(e.target.value))}
            className="w-40 sm:w-52 accent-cyan-500 cursor-pointer"
          />
          <span
            className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums"
            data-testid="terminal-width-meta"
          >
            {frame.columns} cols · {frame.labelMode} labels · {frame.barWidth}-char bar · 17 rows
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {WIDTH_PRESETS.map((preset) => (
              <button
                key={preset.cols}
                type="button"
                onClick={() => setColumns(preset.cols)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  columns === preset.cols
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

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
                Copy Text
              </>
            )}
          </button>
        </div>
      </div>

      {/* Authentic 256-color terminal render with 1ch-locked glyph grid */}
      <div className="p-6 bg-[#090D14] overflow-x-auto">
        <pre
          data-testid="terminal-frame-output"
          className="font-mono text-[12px] sm:text-[13px] leading-[1.45] whitespace-pre select-all [font-variant-ligatures:none]"
        >
          {frame.lines.map((line, lineIdx) => (
            <div key={lineIdx} className="flex whitespace-pre">
              {line.map((tok, tokIdx) => (
                <span key={tokIdx} className={`inline-flex ${tokenClassName(tok.color, tok.bold)}`}>
                  {Array.from(tok.text).map((ch, chIdx) => (
                    <span
                      key={chIdx}
                      className="inline-block w-[1ch] shrink-0 text-center"
                    >
                      {ch}
                    </span>
                  ))}
                </span>
              ))}
            </div>
          ))}
        </pre>
      </div>

      {/* Layout Breakpoint Legend */}
      <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121D] text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-6 gap-y-1 font-mono">
        <span>68–87 cols: compact labels · 8-char bar</span>
        <span>88–99 cols: full labels · 8-char bar</span>
        <span>100–120 cols: full labels · 14-char bar</span>
      </div>
    </section>
  );
}
