import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  Download,
  ExternalLink,
  FilePlus2,
  FileUp,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { Annotation, AppSettings, StudyItem } from '../types';
import { db, uid } from '../db';
import { askGemini } from '../lib/gemini';
import { IS_DEMO_MODE } from '../lib/demo';
import { extractYouTubeId, formatTimestamp } from '../lib/markdown';
import { t } from '../lib/i18n';

interface MediaViewerProps {
  item: StudyItem;
  settings: AppSettings;
  onUpdate: (patch: Partial<StudyItem>) => void;
  onAskGeminiImage?: (dataUrl: string, prompt: string) => void;
  onCreateNoteFromLink?: (title: string, content: string) => void;
  headerActionsContainer?: HTMLElement | null;
}

let ytApiPromise: Promise<any> | null = null;
function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(w.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

export const MediaViewer: React.FC<MediaViewerProps> = ({
  item,
  settings,
  onUpdate,
  onAskGeminiImage,
  onCreateNoteFromLink,
  headerActionsContainer,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [summarizingLink, setSummarizingLink] = useState(false);
  const [linkSummaryError, setLinkSummaryError] = useState<string | null>(null);
  const lastAutoTitleRef = useRef<string | null>(null);
  const linkFetchTimerRef = useRef<number | null>(null);
  const [newNote, setNewNote] = useState('');
  const [newPage, setNewPage] = useState('');
  const [newTime, setNewTime] = useState('');
  const [ytCurrentSec, setYtCurrentSec] = useState<number>(0);

  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytCurrentSecRef = useRef<number>(0);
  const isEditingTimeRef = useRef<boolean>(false);
  const manualTimeRef = useRef<boolean>(false);
  const itemTitleRef = useRef(item.title);
  itemTitleRef.current = item.title;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const [annotationsWidth, setAnnotationsWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('studyhub_annotations_width'));
      if (saved >= 200 && saved <= 560) return saved;
    } catch {
      // ignore
    }
    return 288;
  });
  const [isResizingAnnotations, setIsResizingAnnotations] = useState(false);
  const [annotationInputHeight, setAnnotationInputHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('studyhub_annotation_input_height'));
      if (saved >= 56 && saved <= 420) return saved;
    } catch {
      // ignore
    }
    return 68;
  });
  const [isResizingInput, setIsResizingInput] = useState(false);

  const startAnnotationInputResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsResizingInput(true);
    const startY = e.clientY;
    const startH = annotationInputHeight;
    let latestH = startH;

    const cleanup = () => {
      setIsResizingInput(false);
      try {
        localStorage.setItem('studyhub_annotation_input_height', String(latestH));
      } catch {
        // ignore
      }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    const onMove = (ev: PointerEvent) => {
      latestH = Math.min(420, Math.max(56, startH - (ev.clientY - startY)));
      setAnnotationInputHeight(latestH);
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const startAnnotationsResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsResizingAnnotations(true);
    const startX = e.clientX;
    const startW = annotationsWidth;
    let latestW = startW;

    const cleanup = () => {
      setIsResizingAnnotations(false);
      try {
        localStorage.setItem('studyhub_annotations_width', String(latestW));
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
      latestW = Math.min(560, Math.max(200, startW - (ev.clientX - startX)));
      setAnnotationsWidth(latestW);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };

  const audioRef = useRef<HTMLAudioElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (item.blobKey) {
      db.files.get(item.blobKey).then((rec) => {
        if (rec?.blob) {
          activeUrl = URL.createObjectURL(rec.blob);
          setBlobUrl(activeUrl);
        }
      });
    } else {
      setBlobUrl(null);
    }
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [item.blobKey]);

  const handleFileUpload = async (file: File) => {
    const key = item.blobKey || uid('file');
    await db.files.put({
      id: key,
      blob: file,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      updatedAt: Date.now(),
    });
    onUpdate({
      blobKey: key,
      fileName: file.name,
      mimeType: file.type,
      driveFileId: undefined,
      updatedAt: Date.now(),
    });
  };

  const toggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        const file = new File([blob], `recording-${Date.now()}.webm`, {
          type: 'audio/webm',
        });
        await handleFileUpload(file);
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setRecording(true);
    } catch {
      alert('Microphone access was denied or unavailable.');
    }
  };

  const sortAnnotations = (list: Annotation[]): Annotation[] => {
    if (item.type !== 'youtube') return list;
    return [...list].sort((a, b) => {
      const hasA = typeof a.timestamp === 'number';
      const hasB = typeof b.timestamp === 'number';
      if (hasA && hasB) {
        if (a.timestamp! !== b.timestamp!) return a.timestamp! - b.timestamp!;
        return a.createdAt - b.createdAt;
      }
      if (hasA) return -1;
      if (hasB) return 1;
      return a.createdAt - b.createdAt;
    });
  };

  const displayedAnnotations = useMemo(
    () => sortAnnotations(item.annotations),
    [item.annotations, item.type]
  );

  const addAnnotation = () => {
    if (!newNote.trim()) return;
    const ann: Annotation = {
      id: uid('ann'),
      text: newNote.trim(),
      createdAt: Date.now(),
    };
    if (item.type === 'pdf' && newPage.trim()) {
      ann.page = Number(newPage) || undefined;
    }
    if (item.type === 'audio') {
      const current = audioRef.current?.currentTime ?? 0;
      ann.timestamp = newTime.trim() ? Number(newTime) : Math.floor(current);
    }
    if (item.type === 'youtube') {
      ann.timestamp = newTime.trim() ? parseTimeInput(newTime) : ytCurrentSecRef.current;
    }
    onUpdate({
      annotations: sortAnnotations([...item.annotations, ann]),
      updatedAt: Date.now(),
    });
    setNewNote('');
    setNewPage('');
    manualTimeRef.current = false;
    setNewTime(item.type === 'youtube' ? formatTimestamp(ytCurrentSecRef.current) : '');
  };

  const deleteAnnotation = (id: string) => {
    onUpdate({
      annotations: item.annotations.filter((a) => a.id !== id),
      updatedAt: Date.now(),
    });
  };

  const jumpToTimestamp = (sec: number) => {
    if (item.type === 'audio' && audioRef.current) {
      audioRef.current.currentTime = sec;
      audioRef.current.play().catch(() => {});
    } else if (item.type === 'youtube') {
      ytCurrentSecRef.current = sec;
      setYtCurrentSec(sec);
      manualTimeRef.current = false;
      setNewTime(formatTimestamp(sec));
      if (ytPlayerRef.current?.seekTo) {
        ytPlayerRef.current.seekTo(sec, true);
        ytPlayerRef.current.playVideo?.();
      }
    }
  };

  const handleImageOcr = async () => {
    if (!item.blobKey || !onAskGeminiImage) return;
    const rec = await db.files.get(item.blobKey);
    if (!rec?.blob) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onAskGeminiImage(
          reader.result,
          'Transcribe all text and equations from this image verbatim in its original language. Format math in LaTeX ($...$ inline, $$...$$ block). Output ONLY the transcribed content — no headings, no intro, no summary, no commentary.'
        );
      }
    };
    reader.readAsDataURL(rec.blob);
  };

  const handleOpenPdfWindow = async () => {
    if (!item.blobKey) return;
    const win = window.open('', '_blank', 'width=1100,height=850');
    if (!win) {
      alert('Please allow pop-ups for StudyHub to open PDFs in a new window.');
      return;
    }
    const rec = await db.files.get(item.blobKey);
    if (!rec?.blob) {
      win.close();
      return;
    }
    const pdfBlob =
      rec.blob.type === 'application/pdf'
        ? rec.blob
        : new Blob([rec.blob], { type: 'application/pdf' });
    const freshUrl = URL.createObjectURL(pdfBlob);
    const safeTitle = (item.title || item.fileName || 'PDF Document')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    win.document.open();
    win.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #1e1e1e; }
    iframe { width: 100%; height: 100%; border: 0; display: block; }
  </style>
</head>
<body>
  <iframe src="${freshUrl}" title="${safeTitle}"></iframe>
</body>
</html>`);
    win.document.close();
    win.addEventListener('beforeunload', () => {
      URL.revokeObjectURL(freshUrl);
    });
  };

  const handleImageDownload = () => {
    if (!blobUrl) return;
    const extMap: Record<string, string> = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/svg+xml': '.svg',
      'image/bmp': '.bmp',
    };
    const fallbackExt = (item.mimeType && extMap[item.mimeType]) || '.png';
    const baseTitle =
      (item.title || 'image').replace(/[\\/:*?"<>|]/g, '_').trim() || 'image';
    const fileName =
      item.fileName?.trim() ||
      (baseTitle.includes('.') ? baseTitle : `${baseTitle}${fallbackExt}`);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const fetchLinkMetadata = async (
    rawUrl: string
  ): Promise<{ title?: string; text?: string } | null> => {
    if (IS_DEMO_MODE) return null;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const t = localStorage.getItem('studyhub_app_token');
      if (t) headers['x-app-token'] = t;
      const res = await fetch('/api/link/preview', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: rawUrl }),
      });
      if (!res.ok) return null;
      return (await res.json()) as { title?: string; text?: string };
    } catch {
      return null;
    }
  };

  const canAutoOverwriteTitle = (currentTitle: string) => {
    const clean = currentTitle.trim();
    return (
      !clean ||
      /^untitled\b/i.test(clean) ||
      (lastAutoTitleRef.current !== null && clean === lastAutoTitleRef.current)
    );
  };

  const handleLinkUrlChange = (nextUrl: string) => {
    setLinkSummaryError(null);
    const derived = deriveTitleFromUrl(nextUrl);
    const patch: Partial<StudyItem> = { url: nextUrl, updatedAt: Date.now() };
    if (derived && canAutoOverwriteTitle(item.title)) {
      patch.title = derived;
      lastAutoTitleRef.current = derived;
    }
    onUpdate(patch);

    if (linkFetchTimerRef.current) window.clearTimeout(linkFetchTimerRef.current);
    const trimmed = nextUrl.trim();
    if (/^https?:\/\/.+\..+/i.test(trimmed)) {
      linkFetchTimerRef.current = window.setTimeout(async () => {
        const meta = await fetchLinkMetadata(trimmed);
        if (meta?.title && canAutoOverwriteTitle(patch.title || item.title)) {
          lastAutoTitleRef.current = meta.title;
          onUpdate({ title: meta.title, updatedAt: Date.now() });
        }
      }, 650);
    }
  };

  const handleLinkSummarize = async () => {
    const url = (item.url || '').trim();
    if (!url || summarizingLink) return;
    setSummarizingLink(true);
    setLinkSummaryError(null);
    try {
      const meta = await fetchLinkMetadata(url);
      if (meta?.title && canAutoOverwriteTitle(item.title)) {
        lastAutoTitleRef.current = meta.title;
        onUpdate({ title: meta.title, updatedAt: Date.now() });
      }

      const hasPageText = Boolean(meta?.text && meta.text.length > 80);
      const langHint =
        lang === 'pt'
          ? 'Portuguese'
          : lang === 'es'
          ? 'Spanish'
          : 'English';

      const result = await askGemini({
        prompt: hasPageText
          ? `Read this web page and output strictly in this format in its original language (or ${langHint} if unclear):\nTITLE: <short, clear, descriptive title for this page>\n\n<concise bullet points of the main facts and key points>\n\nRules: Output ONLY the "TITLE:" line and the concise bullet points. NO intro phrases (like "Here is a summary" or "Aqui está um resumo"), NO headings (like "Resumo de Estudo"), NO horizontal rules, NO outro or commentary.`
          : `Look up ${url} and output strictly in this format in ${langHint}:\nTITLE: <short, clear, descriptive title for this page>\n\n<concise bullet points of the main facts and key points>\n\nRules: Output ONLY the "TITLE:" line and the concise bullet points. NO intro phrases, NO headings, NO horizontal rules, NO outro or commentary.`,
        mode: hasPageText ? 'item' : 'web',
        contextText: hasPageText
          ? `URL: ${url}\nTitle: ${meta?.title || item.title}\n\nPAGE CONTENT:\n${meta?.text}`
          : `URL: ${url}\nTitle: ${item.title}`,
        settings,
      });

      const rawReply = result.reply.trim();
      let aiTitle: string | null = null;
      let summary = rawReply;
      const titleLineMatch = rawReply.match(/^TITLE:\s*(.+?)(?:\r?\n+([\s\S]*))?$/i);
      if (titleLineMatch) {
        aiTitle = titleLineMatch[1].replace(/^["'*#]+|["'*]+$/g, '').trim().slice(0, 120);
        summary = (titleLineMatch[2] || '').trim();
      }

      const patch: Partial<StudyItem> = {
        content: summary,
        updatedAt: Date.now(),
      };
      if (aiTitle) {
        patch.title = aiTitle;
        lastAutoTitleRef.current = aiTitle;
      }
      onUpdate(patch);
    } catch (err: any) {
      setLinkSummaryError(err?.message || 'Failed to summarize link.');
    } finally {
      setSummarizingLink(false);
    }
  };

  const handleAudioTranscribe = async () => {
    if (!item.blobKey || transcribing) return;
    setTranscribing(true);
    setTranscribeError(null);
    try {
      const rec = await db.files.get(item.blobKey);
      if (!rec?.blob) throw new Error('Audio file not found locally.');
      // Ensure .ogg / .m4a / .mp3 WhatsApp audio files always send a valid audio/* mime type
      const name = (item.fileName || rec.name || '').toLowerCase();
      const inferredMime =
        name.endsWith('.ogg') || name.endsWith('.opus')
          ? 'audio/ogg'
          : name.endsWith('.mp3')
          ? 'audio/mp3'
          : name.endsWith('.m4a')
          ? 'audio/mp4'
          : name.endsWith('.wav')
          ? 'audio/wav'
          : rec.blob.type || item.mimeType || 'audio/webm';
      const typedBlob =
        rec.blob.type && rec.blob.type.startsWith('audio/')
          ? rec.blob
          : new Blob([rec.blob], { type: inferredMime });

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Could not read audio file.'));
        reader.onerror = () => reject(new Error('Could not read audio file.'));
        reader.readAsDataURL(typedBlob);
      });

      const result = await askGemini({
        prompt:
          'Transcribe the spoken audio verbatim in its original language. Output ONLY the exact transcript text — no headings, no quotes, no summary, no commentary, no key points.',
        mode: 'item',
        contextText: `Audio title: ${item.title}`,
        attachmentDataUrl: dataUrl,
        settings,
      });

      onUpdate({
        transcript: result.reply.trim(),
        updatedAt: Date.now(),
      });
    } catch (err: any) {
      setTranscribeError(err?.message || 'Audio transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const lang = settings.language || 'en';
  const ytId = item.type === 'youtube' ? extractYouTubeId(item.url || '') : null;

  // Mount YouTube IFrame Player API so timestamp tracks live playback & pause/seek cleanly
  useEffect(() => {
    if (item.type !== 'youtube' || !ytId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    ytCurrentSecRef.current = 0;
    setYtCurrentSec(0);
    manualTimeRef.current = false;

    const syncPlayerTime = (player: any, force = false) => {
      try {
        if (typeof player?.getCurrentTime !== 'function') return;
        const sec = Math.max(0, Math.floor(player.getCurrentTime() || 0));
        if (sec !== ytCurrentSecRef.current || force) {
          ytCurrentSecRef.current = sec;
          setYtCurrentSec(sec);
          if (!isEditingTimeRef.current && !manualTimeRef.current) {
            setNewTime(formatTimestamp(sec));
          }
        }
      } catch {
        // ignore
      }
    };

    const syncVideoTitle = (player: any) => {
      try {
        const vidTitle = player?.getVideoData?.()?.title?.trim();
        const curTitle = (itemTitleRef.current || '').trim();
        if (vidTitle && (!curTitle || /^untitled\b/i.test(curTitle))) {
          onUpdateRef.current({ title: vidTitle, updatedAt: Date.now() });
        }
      } catch {
        // ignore
      }
    };

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) return;
        ytHostRef.current.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.className = 'w-full h-full';
        ytHostRef.current.appendChild(mountEl);

        const player = new YT.Player(mountEl, {
          videoId: ytId,
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev: any) => {
              if (cancelled) return;
              syncVideoTitle(ev.target);
              syncPlayerTime(ev.target, true);
              pollTimer = window.setInterval(() => {
                syncPlayerTime(ev.target);
              }, 500);
            },
            onStateChange: (ev: any) => {
              if (cancelled) return;
              // State 1 = PLAYING -> resume automatic tracking if user had edited time manually
              if (ev.data === 1) {
                manualTimeRef.current = false;
                syncVideoTitle(ev.target);
              }
              syncPlayerTime(ev.target, true);
            },
          },
        });
        ytPlayerRef.current = player;
      })
      .catch(() => {
        // ignore API load error
      });

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
    };
  }, [item.type, ytId]);

  const pdfHeaderActions =
    item.type === 'pdf' ? (
      <>
        {blobUrl && (
          <button
            type="button"
            onClick={handleOpenPdfWindow}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-surface border border-surface-border text-slate-200 hover:text-white hover:border-indigo-500/40 transition"
            title={t(lang, 'openInWindow')}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t(lang, 'openInWindow')}
          </button>
        )}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-indigo-500/20 text-indigo-200 border border-indigo-500/30 hover:bg-indigo-500/30 transition"
          title={item.fileName || t(lang, 'uploadPdf')}
        >
          <FileUp className="w-3.5 h-3.5" />
          {item.fileName ? t(lang, 'replacePdf') : t(lang, 'uploadPdf')}
        </button>
      </>
    ) : null;

  const imageHeaderActions =
    item.type === 'image' ? (
      <>
        {blobUrl && (
          <>
            <button
              type="button"
              onClick={handleImageOcr}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t(lang, 'extractText')}
            </button>
            <button
              type="button"
              onClick={handleImageDownload}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-surface border border-surface-border text-slate-200 hover:text-white hover:border-indigo-500/40 transition"
              title={t(lang, 'download')}
            >
              <Download className="w-3.5 h-3.5" />
              {t(lang, 'download')}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-surface border border-surface-border text-slate-200 hover:text-white transition"
          title={item.fileName || t(lang, 'uploadPhoto')}
        >
          <FileUp className="w-3.5 h-3.5" />
          {blobUrl ? t(lang, 'replace') : t(lang, 'uploadPhoto')}
        </button>
      </>
    ) : null;

  const portalActions = pdfHeaderActions || imageHeaderActions;

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {headerActionsContainer && portalActions
        ? createPortal(portalActions, headerActionsContainer)
        : null}
      {/* Main media pane */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#0c0c0c] overflow-y-auto">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept={
            item.type === 'pdf'
              ? 'application/pdf'
              : item.type === 'audio'
              ? 'audio/*'
              : 'image/*'
          }
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFileUpload(f);
            e.target.value = '';
          }}
        />

        {item.type === 'pdf' && (
          <div className="flex flex-col h-full min-h-0">
            {blobUrl ? (
              <iframe
                src={blobUrl}
                title={item.title}
                className="w-full flex-1 bg-white border-0"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <FileUp className="w-10 h-10 text-slate-600 mb-3" />
                <p className="text-sm text-slate-300 font-medium">
                  Upload a PDF from a teacher, book, or paper
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Stored locally in your browser (IndexedDB) and ready to sync to your Google Drive folder.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-500 hover:bg-indigo-400 text-white"
                >
                  Choose PDF File
                </button>
              </div>
            )}
          </div>
        )}

        {item.type === 'audio' && (
          <div className="p-6 max-w-2xl mx-auto w-full space-y-5">
            <div className="rounded-xl border border-surface-border bg-surface-raised p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    {t(lang, 'lectureAudio')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {item.fileName || 'Record straight from your mic or upload an audio file.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {blobUrl && (
                    <button
                      type="button"
                      onClick={handleAudioTranscribe}
                      disabled={transcribing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 disabled:opacity-60 transition"
                      title="Transcribe audio straight into the Transcript / Audio Summary box below"
                    >
                      {transcribing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {transcribing ? t(lang, 'transcribing') : t(lang, 'transcribeAudio')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleRecording}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      recording
                        ? 'bg-rose-500 text-white animate-pulse'
                        : 'bg-surface-hover border border-surface-border text-slate-200 hover:bg-rose-500/20'
                    }`}
                  >
                    {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {recording ? t(lang, 'stopRecording') : t(lang, 'recordMic')}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-indigo-500/20 text-indigo-200 border border-indigo-500/30 hover:bg-indigo-500/30"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    {t(lang, 'upload')}
                  </button>
                </div>
              </div>
              {blobUrl && (
                <audio ref={audioRef} controls src={blobUrl} className="w-full" />
              )}
              {transcribeError && (
                <p className="text-xs text-rose-400">{transcribeError}</p>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-center text-xs uppercase tracking-wider text-slate-400 font-medium">
                {t(lang, 'transcription')}
              </label>
              <textarea
                value={item.transcript || ''}
                onChange={(e) => onUpdate({ transcript: e.target.value, updatedAt: Date.now() })}
                placeholder="Paste a transcript or key spoken points here so Gemini can search across your audios…"
                className="w-full h-44 min-h-[120px] resize-y rounded-xl bg-surface-raised border border-surface-border p-3.5 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        )}

        {item.type === 'youtube' && (
          <div className="p-5 flex flex-col gap-4 h-full min-h-0">
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={item.url || ''}
                onChange={(e) => onUpdate({ url: e.target.value, updatedAt: Date.now() })}
                placeholder="Paste YouTube URL (e.g. https://www.youtube.com/watch?v=...)"
                className="flex-1 rounded-lg bg-surface-raised border border-surface-border px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-lg bg-surface-raised border border-surface-border text-slate-300 hover:text-white"
                  title="Open on YouTube"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
            {ytId ? (
              <div
                ref={ytHostRef}
                className="flex-1 min-h-[280px] rounded-xl overflow-hidden border border-surface-border bg-black"
              />
            ) : (
              <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-surface-border text-slate-500 text-sm">
                Paste a valid YouTube link above to embed the lecture player.
              </div>
            )}
          </div>
        )}

        {item.type === 'link' && (
          <div className="p-6 max-w-2xl mx-auto w-full space-y-4">
            <div className="rounded-xl border border-surface-border bg-surface-raised p-5 space-y-3">
              <label className="text-xs uppercase tracking-wider text-slate-400">URL</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={item.url || ''}
                  onChange={(e) => handleLinkUrlChange(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-lg bg-surface border border-surface-border px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-medium shrink-0"
                  >
                    {t(lang, 'openBtn')} <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              {linkSummaryError && (
                <p className="text-xs text-rose-400">{linkSummaryError}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs uppercase tracking-wider text-slate-400">
                  {t(lang, 'notesLabel')}
                </label>
                <div className="flex items-center gap-2">
                  {item.content.trim() && onCreateNoteFromLink && (
                    <button
                      type="button"
                      onClick={() => {
                        const sourceLine = item.url?.trim()
                          ? `Source: [${item.title}](${item.url.trim()})\n\n`
                          : '';
                        onCreateNoteFromLink(item.title, `${sourceLine}${item.content.trim()}\n`);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      {t(lang, 'geminiCreateNote')}
                    </button>
                  )}
                  {item.url?.trim() && (
                    <button
                      type="button"
                      onClick={handleLinkSummarize}
                      disabled={summarizingLink}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 disabled:opacity-60 transition"
                    >
                      {summarizingLink ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {summarizingLink ? t(lang, 'summarizingLink') : t(lang, 'summarizeLink')}
                    </button>
                  )}
                </div>
              </div>
              <textarea
                value={item.content}
                onChange={(e) => onUpdate({ content: e.target.value, updatedAt: Date.now() })}
                placeholder="Key takeaways, quotes, or formulas from this link…"
                className="w-full h-64 min-h-[140px] resize-y rounded-xl bg-surface-raised border border-surface-border p-4 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        )}

        {item.type === 'image' && (
          <div className="flex flex-col h-full min-h-0">
            <div className="flex-1 flex items-center justify-center p-6 overflow-auto">
              {blobUrl ? (
                <img
                  src={blobUrl}
                  alt={item.title}
                  className="max-w-full max-h-full rounded-lg border border-surface-border shadow-xl"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-3 rounded-xl border border-dashed border-surface-border text-slate-400 hover:text-slate-200 hover:border-indigo-500 text-sm"
                >
                  Click to upload a photo, whiteboard shot, or diagram
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Drag handle to resize Annotations panel */}
      <div
        onPointerDown={startAnnotationsResize}
        className="relative w-px shrink-0 bg-surface-border hover:bg-neutral-400 active:bg-indigo-500 cursor-col-resize transition-colors z-10"
        title="Drag to resize annotations panel"
      >
        <div className="absolute inset-y-0 -left-1.5 -right-1.5 cursor-col-resize" />
      </div>

      {/* Shield overlay during drag so PDF/YouTube iframes never swallow pointer events */}
      {(isResizingAnnotations || isResizingInput) && (
        <div
          className={`fixed inset-0 z-50 select-none ${
            isResizingInput ? 'cursor-row-resize' : 'cursor-col-resize'
          }`}
        />
      )}

      {/* Right side: Linked Annotations / Timestamps / Page Notes */}
      <aside
        className="shrink-0 bg-surface-raised/50 flex flex-col min-h-0"
        style={{ width: `${annotationsWidth}px` }}
      >
        <div className="px-3.5 py-2.5 border-b border-surface-border">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            {t(lang, 'annotationsNotes')}
          </h4>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {displayedAnnotations.length === 0 && (
            <p className="text-xs text-slate-500 italic p-2">
              {t(lang, 'noAnnotationsYet')}
            </p>
          )}
          {displayedAnnotations.map((ann) => (
            <div
              key={ann.id}
              className="group rounded-lg bg-surface border border-surface-border p-2.5 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {typeof ann.page === 'number' && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono text-[10px]">
                      p.{ann.page}
                    </span>
                  )}
                  {typeof ann.timestamp === 'number' && (
                    <button
                      type="button"
                      onClick={() => jumpToTimestamp(ann.timestamp!)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] hover:bg-emerald-500/30"
                      title="Jump to timestamp"
                    >
                      <Clock className="w-2.5 h-2.5" />
                      {formatTimestamp(ann.timestamp)}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => deleteAnnotation(ann.id)}
                  className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition"
                  title="Delete annotation"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{ann.text}</p>
            </div>
          ))}
        </div>

        {/* Drag handle to vertically resize the annotation input area */}
        <div
          onPointerDown={startAnnotationInputResize}
          className="relative h-px shrink-0 bg-surface-border hover:bg-indigo-400 active:bg-indigo-500 cursor-row-resize transition-colors z-10 flex items-center justify-center group"
          title={t(lang, 'dragToResizeInput')}
        >
          <div className="absolute inset-x-0 -top-1.5 -bottom-1.5 cursor-row-resize flex items-center justify-center">
            <span className="w-8 h-1 rounded-full bg-surface-border group-hover:bg-indigo-400 transition-colors" />
          </div>
        </div>

        <div className="p-3 space-y-2 bg-surface/50 shrink-0">
          <div className="flex gap-2">
            {item.type === 'pdf' && (
              <input
                type="number"
                min={1}
                value={newPage}
                onChange={(e) => setNewPage(e.target.value)}
                placeholder="Page #"
                className="w-20 rounded-md bg-surface border border-surface-border px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            )}
            {(item.type === 'youtube' || item.type === 'audio') && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTime}
                  onFocus={() => {
                    isEditingTimeRef.current = true;
                  }}
                  onBlur={() => {
                    isEditingTimeRef.current = false;
                  }}
                  onChange={(e) => {
                    manualTimeRef.current = true;
                    setNewTime(e.target.value);
                  }}
                  placeholder={item.type === 'audio' ? 'Auto or 90' : 'mm:ss'}
                  className="w-24 rounded-md bg-surface border border-surface-border px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                {item.type === 'youtube' && ytId && (
                  <button
                    type="button"
                    onClick={() => {
                      manualTimeRef.current = false;
                      setNewTime(formatTimestamp(ytCurrentSec));
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-mono bg-surface border border-surface-border text-emerald-300 hover:border-emerald-500/40 transition"
                    title="Sync timestamp with current video position"
                  >
                    <Clock className="w-2.5 h-2.5" />
                    {formatTimestamp(ytCurrentSec)}
                  </button>
                )}
              </div>
            )}
          </div>
          <textarea
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) addAnnotation();
            }}
            placeholder={t(lang, 'addAnnotationPlaceholder')}
            style={{ height: `${annotationInputHeight}px` }}
            className="w-full rounded-md bg-surface border border-surface-border px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none leading-relaxed"
          />
          <button
            type="button"
            onClick={addAnnotation}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'addAnnotation')}
          </button>
        </div>
      </aside>
    </div>
  );
};

function parseTimeInput(raw: string): number | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some(Number.isNaN)) return undefined;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const n = Number(s);
  return Number.isNaN(n) ? undefined : n;
}

function deriveTitleFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./i, '');
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .map((seg) => {
        try {
          return decodeURIComponent(seg);
        } catch {
          return seg;
        }
      });
    const last = segments[segments.length - 1];
    if (last && !/^(index|home)\.(html?|php)$/i.test(last)) {
      const cleaned = last
        .replace(/\.(html?|php|aspx?)$/i, '')
        .replace(/[_-]+/g, ' ')
        .replace(/:\s*/g, ': ')
        .trim();
      if (cleaned.length >= 2) {
        return `${cleaned} (${host})`.slice(0, 120);
      }
    }
    return host || null;
  } catch {
    return null;
  }
}
