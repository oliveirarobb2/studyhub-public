import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns, Download, ExternalLink, Eye, IndentIncrease, PenLine, Sigma } from 'lucide-react';
import { renderMarkdownWithMath } from '../lib/markdown';
import { exportNoteToPdf } from '../lib/exportPdf';
import { t, type AppLanguage } from '../lib/i18n';

interface NoteEditorProps {
  itemId: string;
  title: string;
  spaceName?: string;
  language?: AppLanguage;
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
  itemId,
  title,
  spaceName,
  language = 'en',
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
  const [splitPct, setSplitPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('studyhub_note_split_pct'));
      if (saved >= 25 && saved <= 75) return saved;
    } catch {
      // ignore
    }
    return 50;
  });
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const previewTabRef = useRef<{ win: Window; noteId: string } | null>(null);

  const startSplitResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    setIsResizingSplit(true);
    let latestPct = splitPct;

    const cleanup = () => {
      setIsResizingSplit(false);
      try {
        localStorage.setItem('studyhub_note_split_pct', String(latestPct));
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      latestPct = Math.round(Math.min(75, Math.max(25, pct)) * 10) / 10;
      setSplitPct(latestPct);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };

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

  const openPreviewInNewTab = () => {
    const existing = previewTabRef.current;
    if (existing && existing.noteId === itemId && !existing.win.closed) {
      existing.win.focus();
      return;
    }

    const win = window.open('', '_blank');
    if (!win) {
      alert('Please allow pop-ups for StudyHub to open the note preview in a new tab.');
      return;
    }

    const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((el) => el.outerHTML)
      .join('\n');
    const currentTheme = document.documentElement.dataset.theme || 'dark';
    const safeTitle = escapeHtml(title || 'StudyHub Note');
    const safeSpace = spaceName ? escapeHtml(spaceName) : '';
    const bodyHtml =
      renderedHtml ||
      '<p class="text-slate-500 italic">Nothing written yet. Start typing Markdown or LaTeX equations…</p>';

    win.document.open();
    win.document.write(`<!doctype html>
<html lang="en" data-theme="${currentTheme}" class="${currentTheme !== 'light' ? 'dark' : ''}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — Preview</title>
  ${styleTags}
  <style>
    html, body {
      height: auto !important;
      min-height: 100%;
      overflow: auto !important;
    }
  </style>
</head>
<body class="bg-surface text-slate-100 antialiased">
  <main class="max-w-4xl mx-auto px-6 sm:px-10 py-10">
    <header class="pb-4 mb-6 border-b border-surface-border">
      <p id="sh-preview-space" class="text-xs uppercase tracking-wider text-slate-400 mb-1">${safeSpace}</p>
      <h1 id="sh-preview-title" class="text-2xl font-bold text-slate-100">${safeTitle}</h1>
    </header>
    <article id="sh-preview-body" class="markdown-preview text-[15.5px] ${
      indentParagraphs ? 'indent-paragraphs' : ''
    }">
      ${bodyHtml}
    </article>
  </main>
</body>
</html>`);
    win.document.close();

    previewTabRef.current = { win, noteId: itemId };
  };

  // Keep the opened preview tab live-synced while editing the same note
  useEffect(() => {
    const active = previewTabRef.current;
    if (!active || active.noteId !== itemId || active.win.closed) return;
    try {
      const doc = active.win.document;
      doc.title = `${title || 'StudyHub Note'} — Preview`;
      const titleEl = doc.getElementById('sh-preview-title');
      if (titleEl) titleEl.textContent = title || 'StudyHub Note';
      const spaceEl = doc.getElementById('sh-preview-space');
      if (spaceEl) spaceEl.textContent = spaceName || '';
      const bodyEl = doc.getElementById('sh-preview-body');
      if (bodyEl) {
        bodyEl.className = `markdown-preview text-[15.5px] ${
          indentParagraphs ? 'indent-paragraphs' : ''
        }`;
        bodyEl.innerHTML =
          renderedHtml ||
          '<p class="text-slate-500 italic">Nothing written yet. Start typing Markdown or LaTeX equations…</p>';
      }
    } catch {
      // ignore cross-window errors if tab navigated away
    }
  }, [itemId, title, spaceName, renderedHtml, indentParagraphs]);

  // Mirror visual theme changes to an open preview tab
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const active = previewTabRef.current;
      if (!active || active.win.closed) return;
      try {
        const t = document.documentElement.dataset.theme || 'dark';
        active.win.document.documentElement.dataset.theme = t;
        active.win.document.documentElement.classList.toggle('dark', t !== 'light');
      } catch {
        // ignore
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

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
            onClick={openPreviewInNewTab}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border bg-surface border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40 transition"
            title="Open live full-size preview in a new browser tab"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t(language, 'openTab')}
          </button>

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
            {t(language, 'indent')}
          </button>

          <div className="inline-flex rounded-lg bg-surface p-0.5 border border-surface-border">
          {(
            [
              { id: 'write', icon: PenLine, label: t(language, 'write') },
              { id: 'split', icon: Columns, label: t(language, 'split') },
              { id: 'preview', icon: Eye, label: t(language, 'preview') },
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
      <div ref={splitContainerRef} className="flex-1 min-h-0 flex overflow-hidden">
        {(mode === 'write' || mode === 'split') && (
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Write in Markdown… use $E=mc^2$ for inline LaTeX, $$...$$ for block equations, and [[Title]] to link items."
            spellCheck
            style={mode === 'split' ? { width: `${splitPct}%` } : undefined}
            className={`h-full resize-none bg-surface p-5 text-[14.5px] leading-relaxed font-mono text-slate-100 placeholder-slate-500 focus:outline-none overflow-y-auto ${
              mode === 'split' ? 'shrink-0' : 'w-full'
            }`}
          />
        )}

        {mode === 'split' && (
          <div
            onPointerDown={startSplitResize}
            className="relative w-px shrink-0 bg-surface-border hover:bg-neutral-400 active:bg-indigo-500 cursor-col-resize transition-colors z-10"
            title="Drag to resize editor and preview"
          >
            <div className="absolute inset-y-0 -left-1.5 -right-1.5 cursor-col-resize" />
          </div>
        )}

        {isResizingSplit && (
          <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
        )}

        {(mode === 'preview' || mode === 'split') && (
          <div
            onClick={handlePreviewClick}
            className={`h-full overflow-y-auto p-6 bg-surface-raised/20 markdown-preview ${
              indentParagraphs ? 'indent-paragraphs' : ''
            } ${mode === 'split' ? 'flex-1 min-w-0' : 'w-full max-w-4xl mx-auto'}`}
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

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
