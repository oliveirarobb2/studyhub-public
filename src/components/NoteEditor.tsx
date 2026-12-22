import React, { useMemo, useRef, useState } from 'react';
import { Columns, Download, Eye, IndentIncrease, PenLine, Sigma } from 'lucide-react';
import { renderMarkdownWithMath } from '../lib/markdown';
import { exportNoteToPdf } from '../lib/exportPdf';

interface NoteEditorProps {
  title: string;
  spaceName?: string;
  value: string;
  onChange: (next: string) => void;
  onWikiLinkClick: (title: string) => void;
}

type ViewMode = 'split' | 'write' | 'preview';

const MATH_SNIPPETS = [
  { label: 'Inline $', insert: '$x$' },
  { label: 'Block $$', insert: '\n$$\n\n$$\n' },
  { label: 'Frac', insert: '$\\frac{a}{b}$' },
  { label: 'Integral', insert: '$$\\int_{a}^{b} f(x)\\,dx$$' },
  { label: 'Sum', insert: '$$\\sum_{n=0}^{\\infty} a_n$$' },
  { label: 'Sqrt', insert: '$\\sqrt{x}$' },
  { label: 'Matrix', insert: '$$\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$' },
  { label: '[[Link]]', insert: '[[]]' },
];

export const NoteEditor: React.FC<NoteEditorProps> = ({
  title,
  spaceName,
  value,
  onChange,
  onWikiLinkClick,
}) => {
  const [mode, setMode] = useState<ViewMode>('split');
  const [indentParagraphs, setIndentParagraphs] = useState<boolean>(() => {
    try {
      return localStorage.getItem('studyhub_indent_paragraphs') !== 'false';
    } catch {
      return true;
    }
  });
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const toggleIndent = () => {
    setIndentParagraphs((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('studyhub_indent_paragraphs', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;

    if (e.shiftKey) {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const prefix = value.slice(lineStart, lineStart + 2);
      const remove = prefix === '  ' ? 2 : prefix.startsWith(' ') || prefix.startsWith('\t') ? 1 : 0;
      if (remove > 0) {
        const next = value.slice(0, lineStart) + value.slice(lineStart + remove);
        onChange(next);
        requestAnimationFrame(() => {
          el.setSelectionRange(Math.max(lineStart, start - remove), Math.max(lineStart, end - remove));
        });
      }
    } else {
      const next = value.slice(0, start) + '  ' + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2);
      });
    }
  };

  const renderedHtml = useMemo(() => renderMarkdownWithMath(value), [value]);

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(value + snippet);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + snippet + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor =
        snippet === '[[]]' ? start + 2 : snippet === '$x$' ? start + 1 : start + snippet.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const btn = target.closest('[data-wiki-title]') as HTMLElement | null;
    if (btn?.dataset.wikiTitle) {
      onWikiLinkClick(btn.dataset.wikiTitle);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Compact toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-surface-border bg-surface-raised/60">
        <div className="flex flex-wrap items-center gap-1">
          <span className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-slate-400 mr-1.5">
            <Sigma className="w-3.5 h-3.5 text-indigo-400" />
            Math
          </span>
          {MATH_SNIPPETS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => insertSnippet(s.insert)}
              className="px-2 py-1 text-xs rounded-md bg-surface-hover hover:bg-indigo-500/20 hover:text-indigo-200 text-slate-300 border border-surface-border transition"
              title={`Insert ${s.label}`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportNoteToPdf({
                title,
                spaceName,
                markdown: value,
                indentParagraphs,
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border bg-surface border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40 transition"
            title="Export note to PDF using preview style"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>

          <button
            type="button"
            onClick={toggleIndent}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition ${
              indentParagraphs
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                : 'bg-surface border-surface-border text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle first-line paragraph indentation in preview"
          >
            <IndentIncrease className="w-3.5 h-3.5" />
            Indent
          </button>

          <div className="inline-flex rounded-lg bg-surface p-0.5 border border-surface-border">
          {(
            [
              { id: 'write', icon: PenLine, label: 'Write' },
              { id: 'split', icon: Columns, label: 'Split' },
              { id: 'preview', icon: Eye, label: 'Preview' },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
        </div>
      </div>

      {/* Editor + Preview panes */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {(mode === 'write' || mode === 'split') && (
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Write in Markdown… use $E=mc^2$ for inline LaTeX, $$...$$ for block equations, and [[Title]] to link items."
            spellCheck
            className={`h-full resize-none bg-surface p-5 text-[14.5px] leading-relaxed font-mono text-slate-100 placeholder-slate-500 focus:outline-none overflow-y-auto ${
              mode === 'split' ? 'w-1/2 border-r border-surface-border' : 'w-full'
            }`}
          />
        )}

        {(mode === 'preview' || mode === 'split') && (
          <div
            onClick={handlePreviewClick}
            className={`h-full overflow-y-auto p-6 bg-surface-raised/20 markdown-preview ${
              indentParagraphs ? 'indent-paragraphs' : ''
            } ${mode === 'split' ? 'w-1/2' : 'w-full max-w-4xl mx-auto'}`}
            dangerouslySetInnerHTML={{
              __html:
                renderedHtml ||
                '<p class="text-slate-500 italic">Nothing written yet. Start typing Markdown or LaTeX equations…</p>',
            }}
          />
        )}
      </div>
    </div>
  );
};
