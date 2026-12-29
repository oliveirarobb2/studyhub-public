import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  FileText,
  FileUp,
  Loader2,
  PenLine,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  Space,
  StudyEvent,
  StudyEventKind,
  StudyItem,
} from '../types';
import { db } from '../db';
import { askGemini } from '../lib/gemini';
import { t, type AppLanguage } from '../lib/i18n';

interface CalendarViewProps {
  events: StudyEvent[];
  spaces: Space[];
  items: StudyItem[];
  flattenedSpaces: { space: Space; depth: number }[];
  settings: AppSettings;
  language: AppLanguage;
  initialResyncItemId?: string | null;
  onConsumeResyncItemId?: () => void;
  onAddEvent: (ev: Omit<StudyEvent, 'id' | 'createdAt'>) => Promise<void> | void;
  onAddEventsBulk: (evs: Omit<StudyEvent, 'id' | 'createdAt'>[]) => Promise<void> | void;
  onUpdateEvent: (id: string, patch: Partial<StudyEvent>) => Promise<void> | void;
  onDeleteEvent: (id: string) => Promise<void> | void;
  onSaveSyllabusFile: (file: File, spaceId?: string) => Promise<StudyItem>;
  onApplySyllabusSchedule: (
    sourceItemId: string,
    evs: Omit<StudyEvent, 'id' | 'createdAt'>[],
    config: NonNullable<StudyItem['syllabusPlanConfig']>,
    replacePending: boolean
  ) => Promise<void> | void;
  onDeleteSyllabusAndEvents: (sourceItemId: string) => Promise<void> | void;
  onOpenSpace: (spaceId: string) => void;
  onOpenItem: (itemId: string) => void;
  onClose?: () => void;
}

const KIND_STYLES: Record<StudyEventKind, { badge: string; dot: string }> = {
  study: {
    badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    dot: '#6366f1',
  },
  exam: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dot: '#f43f5e',
  },
  assignment: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dot: '#f59e0b',
  },
  review: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dot: '#10b981',
  },
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return toIsoDate(dt);
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

const LOCALE_MAP: Record<AppLanguage, string> = {
  en: 'en-US',
  pt: 'pt-BR',
  es: 'es-ES',
};

const WEEKDAY_KEYS = [
  { idx: 0, en: 'Sun', pt: 'Dom', es: 'Dom' },
  { idx: 1, en: 'Mon', pt: 'Seg', es: 'Lun' },
  { idx: 2, en: 'Tue', pt: 'Ter', es: 'Mar' },
  { idx: 3, en: 'Wed', pt: 'Qua', es: 'Mié' },
  { idx: 4, en: 'Thu', pt: 'Qui', es: 'Jue' },
  { idx: 5, en: 'Fri', pt: 'Sex', es: 'Vie' },
  { idx: 6, en: 'Sat', pt: 'Sáb', es: 'Sáb' },
];

interface DraftAiEvent {
  date: string;
  title: string;
  description: string;
  kind: StudyEventKind;
  selected: boolean;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  events,
  spaces,
  items,
  flattenedSpaces,
  settings,
  language,
  initialResyncItemId,
  onConsumeResyncItemId,
  onAddEvent,
  onAddEventsBulk,
  onUpdateEvent,
  onDeleteEvent,
  onSaveSyllabusFile,
  onApplySyllabusSchedule,
  onDeleteSyllabusAndEvents,
  onOpenSpace,
  onOpenItem,
  onClose,
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [spaceFilter, setSpaceFilter] = useState<string>('all');

  // Manual form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formTime, setFormTime] = useState('');
  const [formKind, setFormKind] = useState<StudyEventKind>('study');
  const [formSpaceId, setFormSpaceId] = useState('');
  const [formDesc, setFormDesc] = useState('');

  // AI Syllabus Planner modal state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [selectedSourceItemId, setSelectedSourceItemId] = useState<string>('');
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [syllabusFileName, setSyllabusFileName] = useState<string | null>(null);
  const [syllabusDataUrl, setSyllabusDataUrl] = useState<string | null>(null);
  const [syllabusText, setSyllabusText] = useState('');
  const [aiSpaceId, setAiSpaceId] = useState('');
  const [aiStartDate, setAiStartDate] = useState(todayIso);
  const [aiEndDate, setAiEndDate] = useState(() => addDaysIso(todayIso, 30));
  const [aiStudyDays, setAiStudyDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [aiInstructions, setAiInstructions] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiProposals, setAiProposals] = useState<DraftAiEvent[]>([]);
  const syllabusInputRef = useRef<HTMLInputElement>(null);

  const locale = LOCALE_MAP[language] || 'en-US';
  const spaceById = (id?: string) => (id ? spaces.find((s) => s.id === id) : undefined);
  const itemById = (id?: string) => (id ? items.find((i) => i.id === id) : undefined);

  // Eligible StudyHub files that can serve as a syllabus (PDF, Image, Note)
  const syllabusCandidateItems = useMemo(
    () =>
      items.filter(
        (i) => i.type === 'pdf' || i.type === 'image' || i.type === 'note'
      ),
    [items]
  );

  // Linked syllabus files that currently have events in the calendar
  const linkedSyllabi = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of events) {
      if (ev.sourceItemId) {
        counts.set(ev.sourceItemId, (counts.get(ev.sourceItemId) || 0) + 1);
      }
    }
    const list: { item: StudyItem; count: number; isModified: boolean }[] = [];
    for (const [itemId, count] of counts.entries()) {
      const it = items.find((i) => i.id === itemId);
      if (!it) continue;
      const lastSynced = it.syllabusPlanConfig?.lastSyncedAt ?? 0;
      const isModified = lastSynced > 0 && it.updatedAt > lastSynced;
      list.push({ item: it, count, isModified });
    }
    return list;
  }, [events, items]);

  const loadExistingItemIntoPlanner = async (itemId: string) => {
    setSelectedSourceItemId(itemId);
    setPendingUploadFile(null);
    setAiError(null);
    setAiProposals([]);
    const it = items.find((i) => i.id === itemId);
    if (!it) {
      setSyllabusFileName(null);
      setSyllabusDataUrl(null);
      setSyllabusText('');
      return;
    }

    const cfg = it.syllabusPlanConfig;
    if (cfg) {
      setAiSpaceId(cfg.spaceId || (it.spaceId !== 'sketch' ? it.spaceId : ''));
      setAiStartDate(cfg.startDate || todayIso);
      setAiEndDate(cfg.endDate || addDaysIso(todayIso, 30));
      setAiStudyDays(cfg.studyDays?.length ? cfg.studyDays : [1, 2, 3, 4, 5]);
      setAiInstructions(cfg.instructions || '');
    } else {
      setAiSpaceId(it.spaceId !== 'sketch' ? it.spaceId : '');
    }

    if (it.type === 'note') {
      setSyllabusFileName(it.title);
      setSyllabusDataUrl(null);
      setSyllabusText(it.content || '');
      return;
    }

    if (it.blobKey) {
      const stored = await db.files.get(it.blobKey);
      if (stored?.blob) {
        const mime =
          it.mimeType ||
          stored.mimeType ||
          (it.type === 'pdf' ? 'application/pdf' : 'image/png');
        const typedBlob =
          stored.blob.type && stored.blob.type !== 'application/octet-stream'
            ? stored.blob
            : new Blob([stored.blob], { type: mime });
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('Could not read file.'));
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(typedBlob);
        });
        setSyllabusFileName(it.fileName || it.title);
        setSyllabusDataUrl(dataUrl);
        setSyllabusText('');
        return;
      }
    }
    setAiError('Could not load the stored file locally.');
  };

  // Auto-open AI Planner when triggered from a modified file's banner in App.tsx
  useEffect(() => {
    if (!initialResyncItemId) return;
    setAiModalOpen(true);
    void loadExistingItemIntoPlanner(initialResyncItemId);
    onConsumeResyncItemId?.();
  }, [initialResyncItemId]);

  const kindLabel = (kind: StudyEventKind) => {
    switch (kind) {
      case 'exam':
        return t(language, 'kindExam');
      case 'assignment':
        return t(language, 'kindAssignment');
      case 'review':
        return t(language, 'kindReview');
      default:
        return t(language, 'kindStudy');
    }
  };

  const filteredEvents = useMemo(() => {
    if (spaceFilter === 'all') return events;
    return events.filter((e) => e.spaceId === spaceFilter);
  }, [events, spaceFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, StudyEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
    }
    return map;
  }, [filteredEvents]);

  // Build 42-day (6-week) calendar grid
  const calendarCells = useMemo(() => {
    const first = new Date(viewMonth.year, viewMonth.month, 1);
    const startOffset = first.getDay(); // 0 = Sun
    const cells: { iso: string; day: number; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(viewMonth.year, viewMonth.month, 1 - startOffset + i);
      cells.push({
        iso: toIsoDate(d),
        day: d.getDate(),
        inMonth: d.getMonth() === viewMonth.month,
      });
    }
    return cells;
  }, [viewMonth]);

  const monthTitle = useMemo(() => {
    const d = new Date(viewMonth.year, viewMonth.month, 1);
    const label = d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [viewMonth, locale]);

  const selectedDayTitle = useMemo(() => {
    const d = parseIsoDate(selectedDate);
    const label = d.toLocaleDateString(locale, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [selectedDate, locale]);

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];

  const goPrevMonth = () => {
    setViewMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNextMonth = () => {
    setViewMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    );
  };

  const goToday = () => {
    const now = new Date();
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
    setSelectedDate(todayIso);
  };

  const openNewManualForm = (dateIso = selectedDate) => {
    setEditingEventId(null);
    setFormTitle('');
    setFormDate(dateIso);
    setFormTime('');
    setFormKind('study');
    setFormSpaceId(spaceFilter !== 'all' ? spaceFilter : '');
    setFormDesc('');
    setFormOpen(true);
  };

  const openEditForm = (ev: StudyEvent) => {
    setEditingEventId(ev.id);
    setFormTitle(ev.title);
    setFormDate(ev.date);
    setFormTime(ev.time || '');
    setFormKind(ev.kind);
    setFormSpaceId(ev.spaceId || '');
    setFormDesc(ev.description || '');
    setFormOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formDate) return;
    const sp = spaceById(formSpaceId || undefined);
    const payload = {
      title: formTitle.trim(),
      date: formDate,
      time: formTime.trim() || undefined,
      kind: formKind,
      spaceId: formSpaceId || undefined,
      color: sp?.color,
      description: formDesc.trim() || undefined,
    };

    if (editingEventId) {
      await onUpdateEvent(editingEventId, payload);
    } else {
      await onAddEvent({
        ...payload,
        completed: false,
      });
    }
    setSelectedDate(formDate);
    const d = parseIsoDate(formDate);
    setViewMonth({ year: d.getFullYear(), month: d.getMonth() });
    setFormOpen(false);
    setEditingEventId(null);
  };

  const handleSyllabusFile = async (file: File) => {
    setAiError(null);
    setSelectedSourceItemId('');
    setPendingUploadFile(file);
    setSyllabusFileName(file.name);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
      const text = await file.text();
      setSyllabusText(text);
      setSyllabusDataUrl(null);
      return;
    }
    if (
      file.type === 'application/pdf' ||
      lower.endsWith('.pdf') ||
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif)$/i.test(lower)
    ) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Could not read file.'));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      setSyllabusDataUrl(dataUrl);
      return;
    }
    setPendingUploadFile(null);
    setAiError('Unsupported file format. Please upload a PDF, image, TXT, or Markdown file.');
  };

  const toggleStudyDay = (dayIdx: number) => {
    setAiStudyDays((prev) =>
      prev.includes(dayIdx)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayIdx)
          : prev
        : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  const existingLinkedEvents = useMemo(
    () =>
      selectedSourceItemId
        ? events.filter((e) => e.sourceItemId === selectedSourceItemId)
        : [],
    [events, selectedSourceItemId]
  );
  const isResyncMode = existingLinkedEvents.length > 0;

  const handleGenerateAiPlan = async () => {
    if (!syllabusDataUrl && !syllabusText.trim()) {
      setAiError('Upload a syllabus file, select an existing StudyHub file, or paste the syllabus text first.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setAiProposals([]);

    try {
      const dayNames = aiStudyDays
        .map((idx) => WEEKDAY_KEYS.find((w) => w.idx === idx)?.en)
        .filter(Boolean)
        .join(', ');
      const linkedSpace = spaceById(aiSpaceId || undefined);

      const completedEvents = existingLinkedEvents.filter((e) => e.completed);
      const pendingEvents = existingLinkedEvents.filter((e) => !e.completed);

      const resyncContext = isResyncMode
        ? [
            ``,
            `IMPORTANT — THIS IS AN UPDATE TO AN EXISTING LINKED SCHEDULE:`,
            completedEvents.length > 0
              ? `Already COMPLETED sessions (DO NOT repeat these topics; they stay on the calendar automatically):\n${completedEvents
                  .map((e) => `- ${e.date} [${e.kind}] ${e.title}`)
                  .join('\n')}`
              : '',
            pendingEvents.length > 0
              ? `Previous PENDING sessions (will be replaced by your updated schedule below):\n${pendingEvents
                  .map((e) => `- ${e.date} [${e.kind}] ${e.title}`)
                  .join('\n')}`
              : '',
            `Generate ONLY the updated remaining/pending events reflecting all changes in the updated syllabus.`,
          ]
            .filter(Boolean)
            .join('\n')
        : '';

      const prompt = [
        `You are an expert academic study planner.`,
        `Analyze the attached/provided university course syllabus (ementa / temario) and build a clear, realistic study schedule.`,
        ``,
        `Rules:`,
        `1. Return ONLY a valid JSON array — no markdown fences, no intro, no explanation.`,
        `2. Each element must follow this exact schema:`,
        `   { "date": "YYYY-MM-DD", "title": "Short topic title", "description": "Specific subtopics or exercises to study", "kind": "study" | "exam" | "assignment" | "review" }`,
        `3. If the syllabus specifies exact exam or assignment dates, preserve those exact dates with kind "exam" or "assignment" and schedule a "review" session 1-2 days before each exam.`,
        `4. Distribute all course units/topics evenly across the date range from ${aiStartDate} to ${aiEndDate}, preferring these weekdays: ${dayNames}.`,
        `5. Write titles and descriptions in the SAME language as the syllabus (or ${language.toUpperCase()} if unclear).`,
        linkedSpace ? `6. Course / Section name: "${linkedSpace.name}".` : '',
        aiInstructions.trim() ? `7. Extra user instructions: ${aiInstructions.trim()}` : '',
        resyncContext,
      ]
        .filter(Boolean)
        .join('\n');

      const result = await askGemini({
        prompt,
        mode: 'item',
        contextText: syllabusText.trim()
          ? `SYLLABUS TEXT:\n${syllabusText.trim()}`
          : `Syllabus file: ${syllabusFileName || 'uploaded document'}`,
        attachmentDataUrl: syllabusDataUrl || undefined,
        settings,
      });

      const raw = result.reply.trim();
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        throw new Error(
          'AI did not return a structured schedule. Make sure a valid Gemini API key is configured and try again.'
        );
      }

      const parsed = JSON.parse(jsonMatch[0]);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('No study sessions were extracted from the syllabus.');
      }

      const validKinds = new Set<StudyEventKind>(['study', 'exam', 'assignment', 'review']);
      const normalized: DraftAiEvent[] = parsed
        .filter((item: any) => item && typeof item.title === 'string' && typeof item.date === 'string')
        .map((item: any) => {
          const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(item.date.trim())
            ? item.date.trim()
            : aiStartDate;
          const kind: StudyEventKind = validKinds.has(item.kind) ? item.kind : 'study';
          return {
            date: cleanDate,
            title: item.title.trim().slice(0, 120),
            description: typeof item.description === 'string' ? item.description.trim() : '',
            kind,
            selected: true,
          };
        })
        .sort((a, b) => a.date.localeCompare(b.date));

      if (normalized.length === 0) {
        throw new Error('Could not parse valid dated events from AI output.');
      }

      setAiProposals(normalized);
    } catch (err: any) {
      setAiError(err?.message || 'Failed to generate study plan.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmAiPlan = async () => {
    const chosen = aiProposals.filter((p) => p.selected);
    if (chosen.length === 0) return;
    const sp = spaceById(aiSpaceId || undefined);

    // If user uploaded a new syllabus file, save it as a real StudyItem (and sync to Drive!)
    let linkedItemId = selectedSourceItemId || undefined;
    if (!linkedItemId && pendingUploadFile) {
      const savedItem = await onSaveSyllabusFile(pendingUploadFile, aiSpaceId || undefined);
      linkedItemId = savedItem.id;
    }

    const mappedEvents: Omit<StudyEvent, 'id' | 'createdAt'>[] = chosen.map((p) => ({
      date: p.date,
      title: p.title,
      description: p.description || undefined,
      kind: p.kind,
      spaceId: aiSpaceId || undefined,
      color: sp?.color,
      completed: false,
      aiGenerated: true,
      ...(linkedItemId ? { sourceItemId: linkedItemId } : {}),
    }));

    if (linkedItemId) {
      await onApplySyllabusSchedule(
        linkedItemId,
        mappedEvents,
        {
          spaceId: aiSpaceId || undefined,
          startDate: aiStartDate,
          endDate: aiEndDate,
          studyDays: aiStudyDays,
          instructions: aiInstructions.trim() || undefined,
          lastSyncedAt: Date.now(),
        },
        isResyncMode
      );
    } else {
      await onAddEventsBulk(mappedEvents);
    }

    const firstDate = parseIsoDate(chosen[0].date);
    setViewMonth({ year: firstDate.getFullYear(), month: firstDate.getMonth() });
    setSelectedDate(chosen[0].date);
    setAiModalOpen(false);
    setAiProposals([]);
    setPendingUploadFile(null);
  };

  const selectedAiCount = aiProposals.filter((p) => p.selected).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-surface overflow-hidden">
      {/* Top Calendar toolbar */}
      <div className="shrink-0 px-6 py-4 border-b border-surface-border bg-surface-raised/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-indigo-400" />
            <h1 className="text-lg font-bold text-slate-100">{t(language, 'studyCalendar')}</h1>
          </div>

          <div className="flex items-center gap-1 ml-2">
            <button
              type="button"
              onClick={goPrevMonth}
              className="p-1.5 rounded-lg bg-surface border border-surface-border text-slate-300 hover:text-white hover:bg-surface-hover transition"
              title="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="min-w-[150px] text-center text-sm font-semibold text-slate-100">
              {monthTitle}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              className="p-1.5 rounded-lg bg-surface border border-surface-border text-slate-300 hover:text-white hover:bg-surface-hover transition"
              title="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="ml-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-surface border border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40 transition"
            >
              {t(language, 'today')}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={spaceFilter}
            onChange={(e) => setSpaceFilter(e.target.value)}
            className="rounded-lg bg-surface border border-surface-border px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">{t(language, 'allSections')}</option>
            {flattenedSpaces.map(({ space: s, depth }) => (
              <option key={s.id} value={s.id}>
                {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => openNewManualForm(selectedDate)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-surface-border text-slate-200 hover:text-white hover:border-indigo-500/40 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(language, 'addEvent')}
          </button>

          <button
            type="button"
            onClick={() => {
              setAiError(null);
              setAiProposals([]);
              setSelectedSourceItemId('');
              setPendingUploadFile(null);
              setSyllabusFileName(null);
              setSyllabusDataUrl(null);
              setSyllabusText('');
              setAiSpaceId(spaceFilter !== 'all' ? spaceFilter : '');
              setAiModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {t(language, 'aiSyllabusPlan')}
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-surface border border-surface-border text-slate-400 hover:text-white hover:bg-surface-hover transition"
              title={t(language, 'close')}
              aria-label={t(language, 'close')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Linked Syllabi bar (shows syllabus files connected to calendar schedules) */}
      {linkedSyllabi.length > 0 && (
        <div className="shrink-0 px-6 py-2 border-b border-surface-border bg-surface/60 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            {t(language, 'linkedSyllabi')}:
          </span>
          {linkedSyllabi.map(({ item: srcItem, count, isModified }) => (
            <div
              key={srcItem.id}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                isModified
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
                  : 'border-surface-border bg-surface-raised text-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenItem(srcItem.id)}
                className="inline-flex items-center gap-1 hover:underline truncate max-w-[180px]"
                title={srcItem.title}
              >
                <FileText className="w-3 h-3 shrink-0 text-indigo-400" />
                <span className="truncate">{srcItem.title}</span>
              </button>
              <span className="text-[10px] font-mono text-slate-400">({count})</span>
              <button
                type="button"
                onClick={() => {
                  setAiModalOpen(true);
                  void loadExistingItemIntoPlanner(srcItem.id);
                }}
                className={`inline-flex items-center justify-center p-1 rounded transition ${
                  isModified
                    ? 'bg-amber-500/25 text-amber-200 hover:bg-amber-500/35'
                    : 'bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                }`}
                title={t(language, 'reSyncSchedule')}
                aria-label={t(language, 'reSyncSchedule')}
              >
                <RefreshCw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void onDeleteSyllabusAndEvents(srcItem.id);
                }}
                className="inline-flex items-center justify-center p-1 rounded bg-rose-500/10 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200 transition"
                title={t(language, 'deleteSyllabusAndTasks')}
                aria-label={t(language, 'deleteSyllabusAndTasks')}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main split: Monthly Grid + Selected Day Agenda */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Monthly Grid */}
        <div className="flex-1 min-w-0 flex flex-col p-4 overflow-y-auto">
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAY_KEYS.map((w) => (
              <div
                key={w.idx}
                className="text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400 py-1"
              >
                {w[language]}
              </div>
            ))}
          </div>

          <div className="flex-1 grid grid-cols-7 grid-rows-6 gap-1.5 min-h-[460px]">
            {calendarCells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso)}
                  onDoubleClick={() => {
                    setSelectedDate(cell.iso);
                    openNewManualForm(cell.iso);
                  }}
                  className={`flex flex-col items-stretch text-left rounded-xl border p-1.5 transition overflow-hidden ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : cell.inMonth
                      ? 'border-surface-border bg-surface-raised/60 hover:bg-surface-hover/60'
                      : 'border-surface-border/40 bg-surface/40 opacity-45 hover:opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-xs font-semibold w-6 h-6 rounded-full flex items-center justify-center ${
                        isToday
                          ? 'bg-indigo-500 text-white'
                          : isSelected
                          ? 'text-indigo-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="text-[10px] text-slate-500 font-mono">
                        {dayEvents.filter((e) => e.completed).length}/{dayEvents.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5 overflow-hidden">
                    {dayEvents.slice(0, 3).map((ev) => {
                      const dotColor = ev.color || spaceById(ev.spaceId)?.color || KIND_STYLES[ev.kind].dot;
                      return (
                        <div
                          key={ev.id}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] truncate bg-surface/80 border border-surface-border/60 ${
                            ev.completed ? 'line-through opacity-55 text-slate-400' : 'text-slate-200'
                          }`}
                          title={ev.title}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate">{ev.title}</span>
                        </div>
                      );
                    })}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] text-slate-400 px-1 font-medium">
                        +{dayEvents.length - 3} more
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Day Agenda & Manual Editor */}
        <aside className="w-80 lg:w-96 shrink-0 border-l border-surface-border bg-surface-raised/50 flex flex-col min-h-0">
          <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100 truncate">
                {selectedDayTitle}
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">{selectedDate}</p>
            </div>
            <button
              type="button"
              onClick={() => openNewManualForm(selectedDate)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 transition shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(language, 'addEvent')}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {formOpen && (
              <form
                onSubmit={handleSaveManual}
                className="rounded-xl border border-indigo-500/40 bg-surface p-3.5 space-y-2.5 shadow-lg"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-300">
                    {editingEventId ? t(language, 'saveChanges') : t(language, 'addEvent')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="p-0.5 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  autoFocus
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t(language, 'eventTitle')}
                  className="w-full rounded-lg bg-surface-raised border border-surface-border px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  required
                />

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="rounded-lg bg-surface-raised border border-surface-border px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                    required
                  />
                  <input
                    type="time"
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="rounded-lg bg-surface-raised border border-surface-border px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={formKind}
                    onChange={(e) => setFormKind(e.target.value as StudyEventKind)}
                    className="rounded-lg bg-surface-raised border border-surface-border px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="study">{t(language, 'kindStudy')}</option>
                    <option value="exam">{t(language, 'kindExam')}</option>
                    <option value="assignment">{t(language, 'kindAssignment')}</option>
                    <option value="review">{t(language, 'kindReview')}</option>
                  </select>

                  <select
                    value={formSpaceId}
                    onChange={(e) => setFormSpaceId(e.target.value)}
                    className="rounded-lg bg-surface-raised border border-surface-border px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">{t(language, 'eventSection')}</option>
                    {flattenedSpaces.map(({ space: s, depth }) => (
                      <option key={s.id} value={s.id}>
                        {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder={t(language, 'eventNotes')}
                  rows={2}
                  className="w-full rounded-lg bg-surface-raised border border-surface-border px-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
                />

                <div className="flex justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="px-2.5 py-1 rounded-md text-xs text-slate-400 hover:text-white hover:bg-surface-hover"
                  >
                    {t(language, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-md text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white"
                  >
                    {t(language, 'saveChanges')}
                  </button>
                </div>
              </form>
            )}

            {selectedDayEvents.length === 0 && !formOpen ? (
              <div className="rounded-xl border border-dashed border-surface-border p-6 text-center space-y-2">
                <p className="text-xs text-slate-400">{t(language, 'noEventsDay')}</p>
                <button
                  type="button"
                  onClick={() => openNewManualForm(selectedDate)}
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t(language, 'addEvent')}
                </button>
              </div>
            ) : (
              selectedDayEvents.map((ev) => {
                const sp = spaceById(ev.spaceId);
                return (
                  <div
                    key={ev.id}
                    className={`group rounded-xl border border-surface-border bg-surface p-3 space-y-2 transition ${
                      ev.completed ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateEvent(ev.id, { completed: !ev.completed })}
                        className="mt-0.5 text-slate-400 hover:text-emerald-400 transition shrink-0"
                        title="Toggle completed"
                      >
                        {ev.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <p
                          className={`text-xs font-semibold leading-snug ${
                            ev.completed ? 'line-through text-slate-400' : 'text-slate-100'
                          }`}
                        >
                          {ev.title}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                              KIND_STYLES[ev.kind].badge
                            }`}
                          >
                            {kindLabel(ev.kind)}
                          </span>
                          {ev.time && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400">
                              <Clock className="w-2.5 h-2.5" />
                              {ev.time}
                            </span>
                          )}
                          {ev.aiGenerated && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-indigo-300">
                              <Sparkles className="w-2.5 h-2.5" />
                              AI
                            </span>
                          )}
                          {sp && (
                            <button
                              type="button"
                              onClick={() => onOpenSpace(sp.id)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-raised border border-surface-border text-[10px] text-slate-300 hover:border-indigo-500/50 transition"
                              title={`Open ${sp.name}`}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: sp.color }}
                              />
                              {sp.name}
                            </button>
                          )}
                          {ev.sourceItemId && itemById(ev.sourceItemId) && (
                            <button
                              type="button"
                              onClick={() => onOpenItem(ev.sourceItemId!)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-raised border border-surface-border text-[10px] text-indigo-300 hover:border-indigo-500/50 transition max-w-[140px]"
                              title={`${t(language, 'sourceFile')}: ${itemById(ev.sourceItemId)?.title}`}
                            >
                              <FileText className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{itemById(ev.sourceItemId)?.title}</span>
                            </button>
                          )}
                        </div>

                        {ev.description && (
                          <p className="text-[11px] text-slate-400 leading-relaxed whitespace-pre-wrap">
                            {ev.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(ev)}
                          className="p-1 rounded text-slate-400 hover:text-white hover:bg-surface-hover"
                          title="Edit"
                        >
                          <PenLine className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev.id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* AI Syllabus Planner Modal */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-surface-border bg-surface-raised shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  {t(language, 'aiSyllabusPlan')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              {aiProposals.length === 0 ? (
                <>
                  {/* File upload */}
                  <div className="space-y-2">
                    <input
                      ref={syllabusInputRef}
                      type="file"
                      accept="application/pdf,image/*,.txt,.md,text/plain,text/markdown"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleSyllabusFile(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => syllabusInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-indigo-500/15 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/25 transition"
                      >
                        <FileUp className="w-4 h-4" />
                        {t(language, 'uploadSyllabus')}
                      </button>
                      {syllabusFileName && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-surface border border-surface-border text-slate-200">
                          {syllabusFileName}
                          <button
                            type="button"
                            onClick={() => {
                              setSyllabusFileName(null);
                              setSyllabusDataUrl(null);
                              setPendingUploadFile(null);
                              setSelectedSourceItemId('');
                            }}
                            className="text-slate-400 hover:text-rose-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      )}
                    </div>

                    {syllabusCandidateItems.length > 0 && (
                      <div className="space-y-1">
                        <label className="text-[11px] uppercase tracking-wider text-slate-400">
                          {t(language, 'selectExistingFile')}
                        </label>
                        <select
                          value={selectedSourceItemId}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val) {
                              void loadExistingItemIntoPlanner(val);
                            } else {
                              setSelectedSourceItemId('');
                              setSyllabusFileName(null);
                              setSyllabusDataUrl(null);
                              setSyllabusText('');
                            }
                          }}
                          className="w-full rounded-lg bg-surface border border-surface-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="">—</option>
                          {syllabusCandidateItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              [{it.type.toUpperCase()}] {it.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <textarea
                      value={syllabusText}
                      onChange={(e) => setSyllabusText(e.target.value)}
                      placeholder={t(language, 'orPasteSyllabus')}
                      rows={4}
                      className="w-full rounded-xl bg-surface border border-surface-border p-3 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-y"
                    />
                  </div>

                  {/* Schedule preferences */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] uppercase tracking-wider text-slate-400">
                        {t(language, 'eventSection')}
                      </label>
                      <select
                        value={aiSpaceId}
                        onChange={(e) => setAiSpaceId(e.target.value)}
                        className="w-full rounded-lg bg-surface border border-surface-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="">—</option>
                        {flattenedSpaces.map(({ space: s, depth }) => (
                          <option key={s.id} value={s.id}>
                            {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] uppercase tracking-wider text-slate-400">
                        {t(language, 'startDate')}
                      </label>
                      <input
                        type="date"
                        value={aiStartDate}
                        onChange={(e) => setAiStartDate(e.target.value)}
                        className="w-full rounded-lg bg-surface border border-surface-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] uppercase tracking-wider text-slate-400">
                        {t(language, 'endDate')}
                      </label>
                      <input
                        type="date"
                        value={aiEndDate}
                        onChange={(e) => setAiEndDate(e.target.value)}
                        className="w-full rounded-lg bg-surface border border-surface-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] uppercase tracking-wider text-slate-400">
                      {t(language, 'studyDays')}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAY_KEYS.map((w) => {
                        const active = aiStudyDays.includes(w.idx);
                        return (
                          <button
                            key={w.idx}
                            type="button"
                            onClick={() => toggleStudyDay(w.idx)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                              active
                                ? 'bg-indigo-500 border-indigo-500 text-white'
                                : 'bg-surface border-surface-border text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {w[language]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] uppercase tracking-wider text-slate-400">
                      {t(language, 'extraInstructions')}
                    </label>
                    <input
                      type="text"
                      value={aiInstructions}
                      onChange={(e) => setAiInstructions(e.target.value)}
                      placeholder="e.g. 2h per day, include review before exams…"
                      className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </>
              ) : (
                /* Preview proposed schedule before saving */
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      <strong>{selectedAiCount}</strong> / {aiProposals.length} events selected
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiProposals([])}
                      className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
                    >
                      {t(language, 'back')}
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-[45vh] overflow-y-auto pr-1">
                    {aiProposals.map((p, idx) => (
                      <label
                        key={`${p.date}_${idx}`}
                        className="flex items-start gap-2.5 rounded-xl border border-surface-border bg-surface p-2.5 cursor-pointer hover:border-indigo-500/40 transition"
                      >
                        <input
                          type="checkbox"
                          checked={p.selected}
                          onChange={() =>
                            setAiProposals((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, selected: !item.selected } : item
                              )
                            )
                          }
                          className="mt-0.5 accent-indigo-500"
                        />
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-mono text-indigo-300">{p.date}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                KIND_STYLES[p.kind].badge
                              }`}
                            >
                              {kindLabel(p.kind)}
                            </span>
                            <span className="text-xs font-semibold text-slate-100">{p.title}</span>
                          </div>
                          {p.description && (
                            <p className="text-[11px] text-slate-400">{p.description}</p>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {aiError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                  {aiError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-surface-border bg-surface/50">
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-surface-hover"
              >
                {t(language, 'cancel')}
              </button>

              {aiProposals.length === 0 ? (
                <button
                  type="button"
                  onClick={handleGenerateAiPlan}
                  disabled={aiLoading || (!syllabusDataUrl && !syllabusText.trim())}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white transition"
                >
                  {aiLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {t(language, 'generatingPlan')}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      {t(language, 'generatePlan')}
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmAiPlan}
                  disabled={selectedAiCount === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 transition"
                >
                  <Check className="w-3.5 h-3.5" />
                  {isResyncMode
                    ? t(language, 'applyScheduleUpdate')
                    : t(language, 'addSelectedToCalendar')}{' '}
                  ({selectedAiCount})
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
