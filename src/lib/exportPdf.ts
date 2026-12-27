import { renderMarkdownWithMath } from './markdown';

interface ExportNotePdfOptions {
  title: string;
  markdown: string;
  spaceName?: string;
  indentParagraphs: boolean;
}

/**
 * Exports a rendered StudyHub note (Markdown + KaTeX LaTeX + paragraph indents)
 * to a crisp, selectable vector PDF via the browser's Print → Save as PDF dialog.
 */
export function exportNoteToPdf({
  title,
  markdown,
  spaceName,
  indentParagraphs,
}: ExportNotePdfOptions): void {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    alert('Please allow pop-ups for StudyHub to export the note as PDF.');
    return;
  }

  const bodyHtml = renderMarkdownWithMath(markdown);

  // Copy active stylesheets (including bundled KaTeX fonts/CSS) so equations render identically
  const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => el.outerHTML)
    .join('\n');

  const safeTitle = escapeHtml(title || 'StudyHub Note');
  const safeSpace = spaceName ? escapeHtml(spaceName) : '';
  const dateStr = new Date().toLocaleDateString();

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  ${styleTags}
  <style>
    @page {
      size: A4;
      margin: 18mm 20mm;
    }
    html, body {
      background: #ffffff !important;
      color: #111827 !important;
      height: auto !important;
      overflow: visible !important;
      font-family: Inter, system-ui, -apple-system, 'Segoe UI', sans-serif;
      font-size: 11.5pt;
      line-height: 1.65;
      margin: 0;
      padding: 0;
    }
    .pdf-shell {
      max-width: 100%;
      padding: 0;
      margin: 0 auto;
    }
    .pdf-header {
      border-bottom: 1.5px solid #cbd5e1;
      padding-bottom: 10px;
      margin-bottom: 20px;
    }
    .pdf-meta {
      font-size: 9pt;
      color: #64748b;
      margin-bottom: 4px;
      display: flex;
      justify-content: space-between;
    }
    .pdf-title {
      font-size: 20pt;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
      line-height: 1.2;
    }
    /* Override dark preview colors for crisp paper print */
    .markdown-preview {
      color: #1e293b !important;
      background: transparent !important;
      line-height: 1.68;
    }
    .markdown-preview h1,
    .markdown-preview h2,
    .markdown-preview h3 {
      color: #0f172a !important;
      break-after: avoid;
    }
    .markdown-preview h2 {
      border-bottom: 1px solid #cbd5e1 !important;
    }
    .markdown-preview blockquote {
      background: #f1f5f9 !important;
      border-left: 3px solid #4f46e5 !important;
      color: #334155 !important;
    }
    .markdown-preview code {
      background: #f1f5f9 !important;
      border: 1px solid #cbd5e1 !important;
      color: #0f172a !important;
    }
    .markdown-preview pre {
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      color: #0f172a !important;
      break-inside: avoid;
    }
    .markdown-preview a {
      color: #4338ca !important;
    }
    .markdown-preview .wiki-link {
      background: #eef2ff !important;
      color: #3730a3 !important;
      border: 1px solid #c7d2fe !important;
      cursor: default;
    }
    .markdown-preview .katex-display {
      background: #f8fafc !important;
      border: 1px solid #e2e8f0 !important;
      color: #0f172a !important;
      break-inside: avoid;
      padding: 10px 12px;
      border-radius: 6px;
    }
    .markdown-preview .para-indent {
      display: inline-block;
      width: 2em;
    }
    .markdown-preview.indent-paragraphs p {
      text-indent: 2em;
    }
    .markdown-preview.indent-paragraphs p:has(> .para-indent:first-child),
    .markdown-preview.indent-paragraphs li p,
    .markdown-preview.indent-paragraphs blockquote p,
    .markdown-preview.indent-paragraphs td p,
    .markdown-preview.indent-paragraphs th p {
      text-indent: 0;
    }
    .markdown-preview hr {
      border-color: #cbd5e1 !important;
    }
    .markdown-preview table {
      width: 100%;
      border-collapse: collapse !important;
      margin: 0.85rem 0;
      font-size: 10.5pt;
      border: 1px solid #94a3b8 !important;
    }
    .markdown-preview thead {
      display: table-header-group;
      background: #f1f5f9 !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .markdown-preview tr {
      break-inside: avoid;
    }
    .markdown-preview th,
    .markdown-preview td {
      border: 1px solid #94a3b8 !important;
      padding: 6px 10px !important;
      color: #1e293b !important;
      vertical-align: top;
    }
    .markdown-preview th {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      font-weight: 600;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .markdown-preview tbody tr:nth-child(even) {
      background: #f8fafc !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  </style>
</head>
<body>
  <div class="pdf-shell">
    <header class="pdf-header">
      <div class="pdf-meta">
        <span>${safeSpace ? safeSpace : 'StudyHub'}</span>
        <span>${dateStr}</span>
      </div>
      <h1 class="pdf-title">${safeTitle}</h1>
    </header>
    <article class="markdown-preview ${indentParagraphs ? 'indent-paragraphs' : ''}">
      ${bodyHtml}
    </article>
  </div>
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => {
        window.print();
      }, 250);
    });
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
