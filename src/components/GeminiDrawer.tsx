import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FilePlus2,
  FileText,
  Globe,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
  ArrowDownToLine,
} from 'lucide-react';
import type { AppSettings, ChatMessage, GeminiMode, StudyItem } from '../types';
import { askGemini } from '../lib/gemini';
import { renderMarkdownWithMath } from '../lib/markdown';
import { t } from '../lib/i18n';
import { db, uid } from '../db';

interface GeminiDrawerProps {
  open: boolean;
  onClose: () => void;
  activeItem: StudyItem | null;
  allItems: StudyItem[];
  settings: AppSettings;
  pendingImage?: { dataUrl: string; prompt: string } | null;
  onConsumePendingImage: () => void;
  onInsertIntoActiveNote?: (text: string) => void;
  onCreateNoteFromReply?: (text: string) => void;
  onSaveToTranscript?: (text: string) => void;
}

const MODE_OPTIONS: { id: GeminiMode; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'item', label: 'This Item', icon: FileText },
  { id: 'library', label: 'My Library', icon: BookOpen },
  { id: 'web', label: 'Web', icon: Globe },
];

const QUICK_PROMPTS = [
  'Explain this simply',
  'Extract key formulas in LaTeX',
  'Quiz me with 3 questions',
  'Summarize key takeaways',
];

export const GeminiDrawer: React.FC<GeminiDrawerProps> = ({
  open,
  onClose,
  activeItem,
  allItems,
  settings,
  pendingImage,
  onConsumePendingImage,
  onInsertIntoActiveNote,
  onCreateNoteFromReply,
  onSaveToTranscript,
}) => {
  const [mode, setMode] = useState<GeminiMode>('item');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  // Auto-run when canvas or photo sends an image to Gemini
  useEffect(() => {
    if (pendingImage && open) {
      const { dataUrl, prompt } = pendingImage;
      onConsumePendingImage();
      sendMessage(prompt, 'item', dataUrl);
    }
  }, [pendingImage, open]);

  const buildContext = (targetMode: GeminiMode): string => {
    if (targetMode === 'item') {
      if (!activeItem) return 'No item currently open.';
      const anns = activeItem.annotations
        .map((a) => {
          const prefix = a.page
            ? `[p.${a.page}] `
            : typeof a.timestamp === 'number'
            ? `[${a.timestamp}s] `
            : '';
          return `- ${prefix}${a.text}`;
        })
        .join('\n');
      return [
        `Title: ${activeItem.title}`,
        `Type: ${activeItem.type}`,
        activeItem.tags.length ? `Tags: ${activeItem.tags.join(', ')}` : '',
        activeItem.url ? `URL: ${activeItem.url}` : '',
        activeItem.content ? `\nContent:\n${activeItem.content}` : '',
        activeItem.transcript ? `\nTranscript:\n${activeItem.transcript}` : '',
        anns ? `\nAnnotations:\n${anns}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    if (targetMode === 'library') {
      return allItems
        .slice(0, 40)
        .map((item) => {
          const snippet = [
            item.content?.slice(0, 900),
            item.transcript?.slice(0, 600),
            item.annotations.map((a) => a.text).join(' | '),
          ]
            .filter(Boolean)
            .join('\n');
          return `### [${item.title}] (${item.type}, tags: ${item.tags.join(', ')})\n${snippet}`;
        })
        .join('\n\n');
    }

    return activeItem
      ? `User is currently studying: "${activeItem.title}" (${activeItem.type}).`
      : '';
  };

  const sendMessage = async (
    text: string,
    overrideMode?: GeminiMode,
    imageDataUrl?: string
  ) => {
    const prompt = text.trim();
    if (!prompt || loading) return;

    const targetMode = overrideMode || mode;
    setError(null);
    setInput('');

    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      text: imageDataUrl
        ? `${imageDataUrl.startsWith('data:audio/') ? '🎧' : '🖼️'} ${prompt}`
        : prompt,
      createdAt: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      // Automatically attach the open PDF, image, or audio file from IndexedDB in "This Item" mode
      let attachmentDataUrl = imageDataUrl;
      if (
        !attachmentDataUrl &&
        targetMode === 'item' &&
        activeItem?.blobKey &&
        (activeItem.type === 'pdf' || activeItem.type === 'image' || activeItem.type === 'audio')
      ) {
        const stored = await db.files.get(activeItem.blobKey);
        if (stored?.blob && stored.blob.size <= 18 * 1024 * 1024) {
          const fallbackMime =
            activeItem.type === 'pdf'
              ? 'application/pdf'
              : activeItem.type === 'audio'
              ? 'audio/webm'
              : 'image/png';
          const typedBlob =
            stored.blob.type && stored.blob.type !== 'application/octet-stream'
              ? stored.blob
              : new Blob([stored.blob], { type: activeItem.mimeType || fallbackMime });
          attachmentDataUrl = await new Promise<string | undefined>((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve(typeof reader.result === 'string' ? reader.result : undefined);
            reader.onerror = () => resolve(undefined);
            reader.readAsDataURL(typedBlob);
          });
        }
      }

      const result = await askGemini({
        prompt,
        mode: targetMode,
        contextText: buildContext(targetMode),
        attachmentDataUrl,
        history: messages,
        settings,
      });

      const botMsg: ChatMessage = {
        id: uid('msg'),
        role: 'model',
        text: result.reply,
        sources: result.sources,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      setError(err?.message || 'Failed to contact Gemini.');
    } finally {
      setLoading(false);
    }
  };

  const renderedMessages = useMemo(
    () =>
      messages.map((m) => ({
        ...m,
        html: m.role === 'model' ? renderMarkdownWithMath(m.text) : '',
      })),
    [messages]
  );

  const lang = settings.language || 'en';

  if (!open) return null;

  const localizedModes = [
    { id: 'item' as const, label: t(lang, 'geminiModeItem'), icon: MODE_OPTIONS[0].icon },
    { id: 'library' as const, label: t(lang, 'geminiModeLibrary'), icon: MODE_OPTIONS[1].icon },
    { id: 'web' as const, label: t(lang, 'geminiModeWeb'), icon: MODE_OPTIONS[2].icon },
  ];

  return (
    <aside className="w-[360px] shrink-0 border-l border-surface-border bg-surface-raised flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100 leading-tight">Gemini</h3>
            <p className="text-[11px] text-slate-400">{t(lang, 'geminiSubtitle')}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-surface-hover"
              title={t(lang, 'geminiClearChat')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-surface-hover"
            title={t(lang, 'close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Grounding mode switcher */}
      <div className="px-3 py-2 border-b border-surface-border bg-surface/40">
        <div className="grid grid-cols-3 gap-1 bg-surface p-0.5 rounded-lg border border-surface-border">
          {localizedModes.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium transition ${
                  active
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3 h-3" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {renderedMessages.length === 0 && (
          <div className="space-y-4 py-4">
            <div className="text-center space-y-1 px-2">
              <p className="text-sm font-medium text-slate-200">
                {t(lang, 'geminiEmptyTitle')}
              </p>
              <p className="text-xs text-slate-400">
                {t(lang, 'geminiEmptyDesc')}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => sendMessage(qp)}
                  className="text-left px-3 py-2 rounded-lg text-xs bg-surface border border-surface-border text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200 transition"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        )}

        {renderedMessages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-xl p-3 text-xs leading-relaxed ${
              msg.role === 'user'
                ? 'bg-indigo-500/20 border border-indigo-500/30 text-indigo-50 ml-6'
                : 'bg-surface border border-surface-border text-slate-200 mr-2'
            }`}
          >
            {msg.role === 'user' ? (
              <p className="whitespace-pre-wrap">{msg.text}</p>
            ) : (
              <>
                <div
                  className="markdown-preview text-xs"
                  dangerouslySetInnerHTML={{ __html: msg.html }}
                />
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-surface-border flex flex-wrap gap-1.5">
                    {msg.sources.map((s, i) => (
                      <a
                        key={i}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-0.5 rounded-full bg-surface-hover text-[10px] text-indigo-300 hover:text-indigo-200 truncate max-w-[180px]"
                      >
                        {s.title}
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-2 pt-2 border-t border-surface-border/60 flex flex-wrap items-center gap-3">
                  {activeItem?.type === 'note' && onInsertIntoActiveNote && (
                    <button
                      type="button"
                      onClick={() => onInsertIntoActiveNote(`\n\n${msg.text}\n`)}
                      className="inline-flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200 transition"
                    >
                      <ArrowDownToLine className="w-3 h-3" />
                      {t(lang, 'geminiInsertNote')}
                    </button>
                  )}
                  {activeItem?.type === 'audio' && onSaveToTranscript && (
                    <button
                      type="button"
                      onClick={() => onSaveToTranscript(msg.text)}
                      className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200 transition"
                      title="Save this transcription into the audio's searchable transcript box"
                    >
                      <ArrowDownToLine className="w-3 h-3" />
                      {t(lang, 'geminiSaveTranscript')}
                    </button>
                  )}
                  {onCreateNoteFromReply && (
                    <button
                      type="button"
                      onClick={() => onCreateNoteFromReply(msg.text)}
                      className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:text-emerald-200 transition"
                      title="Create a new note in this section with this text"
                    >
                      <FilePlus2 className="w-3 h-3" />
                      {t(lang, 'geminiCreateNote')}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-400 px-2 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
            Thinking…
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t border-surface-border bg-surface/60"
      >
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            rows={2}
            placeholder={t(lang, 'geminiPlaceholder')}
            className="flex-1 resize-none rounded-lg bg-surface-raised border border-surface-border px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="p-2.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white transition"
            title="Send"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
};
