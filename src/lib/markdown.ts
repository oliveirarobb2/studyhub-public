import DOMPurify from 'dompurify';
import katex from 'katex';
import { marked } from 'marked';

/**
 * Renders Markdown + LaTeX ($$...$$ display & $...$ inline) + [[Wiki-links]] to HTML.
 */
export function renderMarkdownWithMath(input: string): string {
  if (!input) return '';

  const mathTokens: { placeholder: string; html: string }[] = [];
  let tokenIdx = 0;

  const pushMath = (expr: string, displayMode: boolean) => {
    const placeholder = `%%SHMATH${tokenIdx++}%%`;
    let html = '';
    try {
      html = katex.renderToString(expr.trim(), {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      html = `<code>${escapeHtml(expr)}</code>`;
    }
    mathTokens.push({ placeholder, html });
    return placeholder;
  };

  // Protect code blocks & inline code from math parsing
  const codeTokens: { placeholder: string; raw: string }[] = [];
  let text = input.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const placeholder = `%%SHCODE${codeTokens.length}%%`;
    codeTokens.push({ placeholder, raw: match });
    return placeholder;
  });

  // Extract display math $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => pushMath(expr, true));

  // Extract inline math $...$ (avoid matching prices like $5 and $10 on separate phrases)
  text = text.replace(/(?<!\\)\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g, (_m, expr) =>
    pushMath(expr, false)
  );

  // Convert [[Wiki-link]] syntax into clickable spans
  text = text.replace(/\[\[([^\]]+)\]\]/g, (_m, title) => {
    const safe = escapeHtml(title.trim());
    return `<button type="button" class="wiki-link" data-wiki-title="${safe}">${safe}</button>`;
  });

  // Restore code tokens before marked parses them
  for (const t of codeTokens) {
    text = text.replace(t.placeholder, () => t.raw);
  }

  // Preserve explicit Tab / leading 2+ space indentation on normal text lines
  // so pressing Tab (even after a single Enter) visibly indents the preview.
  const lines = text.split('\n');
  let inFence = false;
  const processedLines = lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    // Skip list items, headings, blockquotes, horizontal rules, tables, and empty lines
    if (/^\s*([-*+]|\d+\.|>|#{1,6}\s|---|\*\*\*|\|)/.test(line)) return line;
    const match = line.match(/^(\t| {2,})(?=\S)/);
    if (match) {
      return `%%SHINDENT%%${line.slice(match[1].length)}`;
    }
    return line;
  });
  text = processedLines.join('\n');

  let html = marked.parse(text, { breaks: true, gfm: true }) as string;

  // Sanitize user-authored Markdown HTML to prevent XSS while preserving wiki-links
  html = DOMPurify.sanitize(html, {
    ADD_TAGS: ['button'],
    ADD_ATTR: ['data-wiki-title', 'target', 'rel'],
  });

  // Replace indent placeholders with visible inline indent spacers
  html = html.replace(/%%SHINDENT%%/g, '<span class="para-indent"></span>');

  // Restore KaTeX HTML
  for (const t of mathTokens) {
    html = html.replace(t.placeholder, () => t.html);
  }

  return html;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function extractYouTubeId(url: string): string | null {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
