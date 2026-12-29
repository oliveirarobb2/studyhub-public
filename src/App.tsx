import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  Calculator,
  CalendarDays,
  Cloud,
  Contrast,
  FileText,
  FolderKanban,
  GraduationCap,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  Link2,
  List,
  Loader2,
  Mic,
  Moon,
  Network,
  PenLine,
  PenTool,
  Pin,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Youtube,
  FileUp,
  ChevronDown,
  ChevronRight,
  NotebookPen,
} from 'lucide-react';
import type {
  AppSettings,
  CategoryGroup,
  CategoryIconKey,
  ItemAiContext,
  ItemType,
  Space,
  SpaceCategory,
  StudyEvent,
  StudyItem,
  TopicDepth,
} from './types';
import { DEFAULT_CATEGORIES, ITEM_TYPE_LABELS } from './types';
import { itemTypeLabel, t as tr } from './lib/i18n';
import {
  db,
  ensureSeedData,
  loadSettings,
  saveSettings,
  uid,
} from './db';
import { NoteEditor } from './components/NoteEditor';
import { CanvasEditor } from './components/CanvasEditor';
import { MediaViewer } from './components/MediaViewer';
import { GeminiDrawer } from './components/GeminiDrawer';
import { SettingsModal } from './components/SettingsModal';
import { NewSpaceModal, type DeleteSpaceMode } from './components/NewSpaceModal';
import {
  CATEGORY_ICON_MAP,
  CategoryModal,
  type DeleteCategoryMode,
} from './components/CategoryModal';
import { CalculatorWidget, type CalcHistoryEntry } from './components/CalculatorWidget';
import { CalendarView } from './components/CalendarView';
import { KnowledgeGraphView } from './components/KnowledgeGraphView';
import { StudyTimer } from './components/StudyTimer';
import { LoginGate } from './components/LoginGate';
import { IS_DEMO_MODE } from './lib/demo';
import {
  checkServerDriveStatus,
  hasActiveDriveToken,
  isServerDriveConnected,
  restoreLibraryFromDrive,
  syncLibraryToDrive,
} from './lib/googleDrive';

const TYPE_ICONS: Record<ItemType, React.FC<{ className?: string }>> = {
  note: FileText,
  canvas: PenTool,
  pdf: FileUp,
  audio: Mic,
  youtube: Youtube,
  link: Link2,
  image: ImageIcon,
};

const TYPE_COLORS: Record<ItemType, string> = {
  note: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/25',
  canvas: 'text-purple-300 bg-purple-500/15 border-purple-500/25',
  pdf: 'text-rose-300 bg-rose-500/15 border-rose-500/25',
  audio: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/25',
  youtube: 'text-red-300 bg-red-500/15 border-red-500/25',
  link: 'text-sky-300 bg-sky-500/15 border-sky-500/25',
  image: 'text-amber-300 bg-amber-500/15 border-amber-500/25',
};

const CATEGORY_ICONS: Record<SpaceCategory, React.FC<{ className?: string }>> = {
  class: GraduationCap,
  topic: BookMarked,
  project: FolderKanban,
};

type NavFilter = 'all' | 'pinned' | 'sketch' | 'calendar' | 'graph' | string; // space.id
type AppTheme = 'dark' | 'light' | 'gray';

const THEME_ORDER: AppTheme[] = ['dark', 'light', 'gray'];
const THEME_META: Record<AppTheme, { label: string; color: string }> = {
  dark: { label: 'Dark', color: '#0a0a0a' },
  light: { label: 'Light', color: '#f8fafc' },
  gray: { label: 'Gray', color: '#2b2d31' },
};

const SKETCH_SPACE_ID = 'sketch';

export default function App() {
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [items, setItems] = useState<StudyItem[]>([]);
  const [events, setEvents] = useState<StudyEvent[]>([]);
  const [pendingResyncItemId, setPendingResyncItemId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [hydrating, setHydrating] = useState(false);
  const [hydrationMsg, setHydrationMsg] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [totpRequired, setTotpRequired] = useState(false);
  const [tabBlocked, setTabBlocked] = useState(false);
  const tabIdRef = useRef<string>(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random()}`
  );
  const lockChannelRef = useRef<BroadcastChannel | null>(null);

  const [nav, setNav] = useState<NavFilter>('all');
  const [sidebarMode, setSidebarMode] = useState<'sections' | 'graph'>(() => {
    try {
      const saved = localStorage.getItem('studyhub_sidebar_mode');
      if (saved === 'graph' || saved === 'sections') return saved;
    } catch {
      // ignore
    }
    return 'sections';
  });
  const [expandedDomains, setExpandedDomains] = useState<Record<string, boolean>>({});
  const graphDragRef = useRef<
    { kind: 'domain'; domain: string } | { kind: 'subtopic'; domain: string; subtopic: string } | null
  >(null);
  const [graphDrag, setGraphDrag] = useState<
    { kind: 'domain'; domain: string } | { kind: 'subtopic'; domain: string; subtopic: string } | null
  >(null);
  const [graphDrop, setGraphDrop] = useState<{
    kind: 'domain' | 'subtopic';
    domain: string;
    subtopic?: string;
    position: 'before' | 'after';
  } | null>(null);
  const [typeFilter, setTypeFilter] = useState<ItemType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      const saved = localStorage.getItem('studyhub_theme');
      if (saved === 'dark' || saved === 'light' || saved === 'gray') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme !== 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_META[theme].color);
    try {
      localStorage.setItem('studyhub_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const cycleTheme = () => {
    setTheme((prev) => THEME_ORDER[(THEME_ORDER.indexOf(prev) + 1) % THEME_ORDER.length]);
  };

  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const calendarReturnRef = useRef<{ nav: NavFilter; activeItemId: string | null } | null>(null);

  const openOverlayView = (target: 'calendar' | 'graph') => {
    const isOverlay = nav === 'calendar' || nav === 'graph';
    if (!isOverlay || activeItemId !== null) {
      calendarReturnRef.current = {
        nav: isOverlay ? (calendarReturnRef.current?.nav ?? 'all') : nav,
        activeItemId,
      };
    }
    setNav(target);
    setActiveItemId(null);
  };

  const openCalendar = () => openOverlayView('calendar');
  const openGraph = () => openOverlayView('graph');

  const closeCalendar = () => {
    const prev = calendarReturnRef.current;
    calendarReturnRef.current = null;
    if (!prev) {
      setNav('all');
      return;
    }
    const isBuiltInNav = prev.nav === 'all' || prev.nav === 'pinned' || prev.nav === 'sketch';
    const nextNav: NavFilter =
      isBuiltInNav || spaces.some((s) => s.id === prev.nav) ? prev.nav : 'all';
    const nextItemId =
      prev.activeItemId && items.some((i) => i.id === prev.activeItemId)
        ? prev.activeItemId
        : null;
    setNav(nextNav);
    setActiveItemId(nextItemId);
  };
  const [itemHeaderActionsEl, setItemHeaderActionsEl] = useState<HTMLDivElement | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('studyhub_sidebar_width'));
      if (saved >= 200 && saved <= 480) return saved;
    } catch {
      // ignore
    }
    return 240;
  });

  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const startSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsResizingSidebar(true);
    const startX = e.clientX;
    const startW = sidebarWidth;
    let latestW = startW;

    const cleanup = () => {
      setIsResizingSidebar(false);
      try {
        localStorage.setItem('studyhub_sidebar_width', String(latestW));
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
      latestW = Math.min(480, Math.max(200, startW + (ev.clientX - startX)));
      setSidebarWidth(latestW);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };

  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryGroup | null>(null);

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [emptyCreateMenuOpen, setEmptyCreateMenuOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [geminiOpen, setGeminiOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [demoBannerDismissed, setDemoBannerDismissed] = useState<boolean>(() => {
    if (!IS_DEMO_MODE) return true;
    try {
      return sessionStorage.getItem('studyhub_demo_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const [newSpaceOpen, setNewSpaceOpen] = useState(false);
  const [newSpaceCategory, setNewSpaceCategory] = useState<SpaceCategory>('class');
  const [editingSpace, setEditingSpace] = useState<Space | null>(null);
  const [parentForNewSpace, setParentForNewSpace] = useState<Space | null>(null);
  const [expandedSpaces, setExpandedSpaces] = useState<Record<string, boolean>>({});
  const [sidebarDrag, setSidebarDrag] = useState<{
    kind: 'category' | 'space';
    id: string;
  } | null>(null);
  const sidebarDragRef = useRef<{
    kind: 'category' | 'space';
    id: string;
  } | null>(null);
  const [sidebarDrop, setSidebarDrop] = useState<{
    kind: 'category' | 'space';
    id: string;
    position: 'before' | 'after';
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [pendingGeminiImage, setPendingGeminiImage] = useState<{
    dataUrl: string;
    prompt: string;
  } | null>(null);

  const [driveSyncState, setDriveSyncState] = useState<'idle' | 'dirty' | 'syncing' | 'error'>('idle');
  const [driveSyncError, setDriveSyncError] = useState<string | null>(null);
  const [serverDriveConnected, setServerDriveConnected] = useState(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);
  const dirtyVersionRef = useRef(0);
  const lastLocalChangeAtRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const syncStateRef = useRef(driveSyncState);
  syncStateRef.current = driveSyncState;
  const channelRef = useRef<BroadcastChannel | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const broadcastChange = () => {
    try {
      channelRef.current?.postMessage({ type: 'data-changed', at: Date.now() });
    } catch {
      // BroadcastChannel not supported
    }
  };

  const hasDriveReady = () =>
    !IS_DEMO_MODE &&
    (Boolean(settingsRef.current.googleClientId.trim()) || isServerDriveConnected());

  const syncRetryCountRef = useRef(0);
  const SYNC_RETRY_DELAYS_MS = [12000, 25000, 45000];

  const runDriveSync = async (interactive = false) => {
    if (syncingRef.current || !hasDriveReady()) return;
    if (!interactive && !hasActiveDriveToken()) return;
    syncingRef.current = true;
    const versionAtStart = dirtyVersionRef.current;
    setDriveSyncState('syncing');
    setDriveSyncError(null);
    try {
      const current = settingsRef.current;
      const allowCleanup = localStorage.getItem('studyhub_drive_restored') === 'true';
      const { folderId } = await syncLibraryToDrive(
        current.googleClientId,
        current.driveFolderName || 'StudyHub',
        undefined,
        { allowCleanup }
      );
      syncRetryCountRef.current = 0;
      localStorage.setItem('studyhub_drive_restored', 'true');
      const latest = settingsRef.current;
      const next: AppSettings = {
        ...latest,
        driveFolderId: folderId,
        lastSyncedAt: Date.now(),
      };
      setSettings(next);
      saveSettings(next);
      if (dirtyVersionRef.current === versionAtStart) {
        setDriveSyncState('idle');
        syncStateRef.current = 'idle';
      } else {
        setDriveSyncState('dirty');
        syncStateRef.current = 'dirty';
        // More edits happened while syncing — schedule a follow-up push immediately!
        if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = window.setTimeout(() => {
          void runDriveSync(false);
        }, 1200);
      }
    } catch (err: any) {
      const msg = err?.message || 'Drive sync failed.';
      console.error('StudyHub Drive sync error:', err);
      setDriveSyncError(msg);
      setDriveSyncState('error');
      syncStateRef.current = 'error';
      // Safe automatic backoff retry for transient Render cold-start / network hiccups
      // (only when permanent server OAuth is active — never triggers OAuth popups)
      if (
        isServerDriveConnected() &&
        settingsRef.current.autoSync &&
        syncRetryCountRef.current < SYNC_RETRY_DELAYS_MS.length
      ) {
        const delay = SYNC_RETRY_DELAYS_MS[syncRetryCountRef.current];
        syncRetryCountRef.current += 1;
        if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = window.setTimeout(() => {
          void runDriveSync(false);
        }, delay);
      }
    } finally {
      syncingRef.current = false;
    }
  };

  const scheduleAutoSync = (delayMs = 8000) => {
    dirtyVersionRef.current += 1;
    lastLocalChangeAtRef.current = Date.now();
    syncRetryCountRef.current = 0;
    broadcastChange();
    if (!hasDriveReady()) return;
    setDriveSyncState('dirty');
    syncStateRef.current = 'dirty';
    if (!settingsRef.current.autoSync || !hasActiveDriveToken()) return;
    if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = window.setTimeout(() => {
      void runDriveSync(false);
    }, delayMs);
  };

  useEffect(() => {
    try {
      const ch = new BroadcastChannel('studyhub_sync');
      ch.onmessage = () => {
        void reloadData();
      };
      channelRef.current = ch;
    } catch {
      // ignore if unsupported
    }
    const handleOnline = () => {
      if (
        isServerDriveConnected() &&
        settingsRef.current.autoSync &&
        (syncStateRef.current === 'error' || syncStateRef.current === 'dirty')
      ) {
        syncRetryCountRef.current = 0;
        if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = window.setTimeout(() => {
          void runDriveSync(false);
        }, 1500);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
      channelRef.current?.close();
    };
  }, []);

  const modalOpenRef = useRef(false);
  modalOpenRef.current = newSpaceOpen || settingsOpen || categoryModalOpen;

  // Keep separate tabs / devices in sync:
  // whenever you switch back to this tab with no unsynced local edits, pull latest from Drive.
  useEffect(() => {
    const pullOnFocus = async () => {
      if (document.visibilityState !== 'visible') return;
      if (!isServerDriveConnected()) return;
      if (modalOpenRef.current) return;
      if (syncingRef.current || syncStateRef.current === 'dirty') return;
      // Never pull right after a local edit/delete or right after a confirm() dialog closes
      if (Date.now() - lastLocalChangeAtRef.current < 15000) return;
      const versionAtStart = dirtyVersionRef.current;
      try {
        const res = await restoreLibraryFromDrive(
          '',
          settingsRef.current.driveFolderName || 'StudyHub',
          undefined,
          () => dirtyVersionRef.current !== versionAtStart || syncingRef.current
        );
        if (res.aborted) return;
        localStorage.setItem('studyhub_drive_restored', 'true');
        await reloadData();
      } catch {
        // silent background pull
      }
    };
    window.addEventListener('focus', pullOnFocus);
    document.addEventListener('visibilitychange', pullOnFocus);
    return () => {
      window.removeEventListener('focus', pullOnFocus);
      document.removeEventListener('visibilitychange', pullOnFocus);
    };
  }, []);

  const sortSpaces = (list: Space[]): Space[] =>
    [...list].sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

  const reloadData = async () => {
    const [sp, it, ev] = await Promise.all([
      db.spaces.orderBy('createdAt').toArray(),
      db.items.orderBy('updatedAt').reverse().toArray(),
      db.events.toArray(),
    ]);
    setSpaces(sortSpaces(sp));
    setItems(it);
    setEvents(ev);
    setSettings(loadSettings());
  };

  const hydrateFromDriveIfConnected = async () => {
    setHydrating(true);
    try {
      if (IS_DEMO_MODE) {
        await ensureSeedData();
        await reloadData();
        return;
      }
      setHydrationMsg(null);
      const status = await checkServerDriveStatus();
      setServerDriveConnected(status.connected);

      const localItemCount = await db.items.count();

      // Whenever permanent Drive OAuth is connected, ALWAYS pull the latest snapshot from Drive
      // on startup — even if this browser has older cached data — so stale browsers never
      // overwrite newer Drive changes on the first edit.
      if (status.connected) {
        const versionAtStart = dirtyVersionRef.current;
        try {
          setDriveSyncState('syncing');
          syncStateRef.current = 'syncing';
          const res = await restoreLibraryFromDrive(
            '',
            settingsRef.current.driveFolderName || 'StudyHub',
            (msg) => setHydrationMsg(msg),
            () => dirtyVersionRef.current !== versionAtStart
          );
          if (res.aborted) {
            setDriveSyncState('dirty');
            syncStateRef.current = 'dirty';
            await reloadData();
            return;
          }
          localStorage.setItem('studyhub_drive_restored', 'true');
          setDriveSyncState('idle');
          syncStateRef.current = 'idle';
          await reloadData();
          return;
        } catch {
          // No index.json yet in Drive or offline — fall through safely without wiping anything
          setDriveSyncState('idle');
          syncStateRef.current = 'idle';
        }
      }

      if (!status.connected && localItemCount === 0) {
        await ensureSeedData();
      }
      await reloadData();
    } finally {
      setHydrating(false);
      setHydrationMsg(null);
    }
  };

  // Single-tab guard: prevent opening StudyHub in 2 tabs at once in the same browser
  useEffect(() => {
    if (IS_DEMO_MODE) return;
    const myId = tabIdRef.current;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('studyhub_tab_lock');
      lockChannelRef.current = ch;

      ch.onmessage = (e) => {
        const msg = e.data;
        if (!msg || msg.tabId === myId) return;
        if (msg.type === 'who-is-open') {
          ch?.postMessage({ type: 'i-am-open', tabId: myId });
        } else if (msg.type === 'i-am-open') {
          setTabBlocked(true);
        } else if (msg.type === 'takeover') {
          setTabBlocked(true);
        }
      };

      // Ask if another tab is already running
      ch.postMessage({ type: 'who-is-open', tabId: myId });
    } catch {
      // BroadcastChannel unsupported — allow normal use
    }

    return () => {
      ch?.close();
      lockChannelRef.current = null;
    };
  }, []);

  const claimThisTab = () => {
    setTabBlocked(false);
    lockChannelRef.current?.postMessage({
      type: 'takeover',
      tabId: tabIdRef.current,
    });
  };

  const checkAuth = async (): Promise<boolean> => {
    if (IS_DEMO_MODE) {
      setNeedsLogin(false);
      setTotpRequired(false);
      setAuthChecked(true);
      return true;
    }
    try {
      const headers: Record<string, string> = {};
      const t = localStorage.getItem('studyhub_app_token');
      if (t) headers['x-app-token'] = t;
      const res = await fetch('/api/auth/check', { headers });
      if (res.ok) {
        const data = await res.json();
        const blocked = Boolean(data.required && !data.authenticated);
        setTotpRequired(Boolean(data.totpRequired));
        setNeedsLogin(blocked);
        return !blocked;
      }
      setNeedsLogin(false);
      return true;
    } catch {
      setNeedsLogin(false);
      return true;
    } finally {
      setAuthChecked(true);
    }
  };

  useEffect(() => {
    (async () => {
      const authed = await checkAuth();
      if (authed) {
        await hydrateFromDriveIfConnected();
      }
      setReady(true);
    })();
  }, []);

  // Ctrl+K global search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setCreateMenuOpen(false);
        setEmptyCreateMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeItemId) || null,
    [items, activeItemId]
  );

  const activeSpace = useMemo(
    () => spaces.find((s) => s.id === nav) || null,
    [spaces, nav]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const isGraphDom = nav.startsWith('gdom:');
    const isGraphSub = nav.startsWith('gsub:');
    const targetDomain = isGraphDom ? nav.slice(5) : '';
    const [subDomain, subTopic] = isGraphSub ? nav.slice(5).split('::') : ['', ''];

    const list = items.filter((item) => {
      if (nav === 'pinned' && !item.pinned) return false;
      if (nav === 'sketch' && item.spaceId !== SKETCH_SPACE_ID) return false;
      if (isGraphDom) {
        if (targetDomain === '__unmapped__') {
          if (item.aiContext) return false;
        } else if (item.aiContext?.domain !== targetDomain) {
          return false;
        }
      } else if (isGraphSub) {
        if (item.aiContext?.domain !== subDomain || item.aiContext?.subtopic !== subTopic) {
          return false;
        }
      } else if (
        nav !== 'all' &&
        nav !== 'pinned' &&
        nav !== 'sketch' &&
        nav !== 'calendar' &&
        nav !== 'graph' &&
        item.spaceId !== nav
      ) {
        return false;
      }
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (q) {
        const hay = [
          item.title,
          item.content,
          item.transcript || '',
          item.fileName || '',
          item.tags.join(' '),
          item.aiContext?.domain || '',
          item.aiContext?.subtopic || '',
          (item.aiContext?.concepts || []).join(' '),
          item.annotations.map((a) => a.text).join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (isGraphDom || isGraphSub) {
      const depthRank: Record<string, number> = {
        beginner: 0,
        intermediate: 1,
        advanced: 2,
      };
      return [...list].sort((a, b) => {
        const da = depthRank[a.aiContext?.depth || 'intermediate'] ?? 1;
        const db = depthRank[b.aiContext?.depth || 'intermediate'] ?? 1;
        if (da !== db) return da - db;
        return a.title.localeCompare(b.title);
      });
    }
    return list;
  }, [items, nav, typeFilter, searchQuery]);

  // Derived Graph thematic tree for the left sidebar ("Graph" organization mode)
  const graphSidebarTree = useMemo(() => {
    const map = new Map<
      string,
      {
        domain: string;
        count: number;
        depths: { beginner: number; intermediate: number; advanced: number };
        subtopics: Map<
          string,
          { name: string; count: number; depths: { beginner: number; intermediate: number; advanced: number } }
        >;
      }
    >();
    let unmappedCount = 0;

    for (const it of items) {
      if (!it.aiContext) {
        unmappedCount += 1;
        continue;
      }
      const dom = it.aiContext.domain;
      const sub = it.aiContext.subtopic;
      const d = it.aiContext.depth || 'intermediate';
      if (!map.has(dom)) {
        map.set(dom, {
          domain: dom,
          count: 0,
          depths: { beginner: 0, intermediate: 0, advanced: 0 },
          subtopics: new Map(),
        });
      }
      const domEntry = map.get(dom)!;
      domEntry.count += 1;
      domEntry.depths[d] += 1;

      if (!domEntry.subtopics.has(sub)) {
        domEntry.subtopics.set(sub, {
          name: sub,
          count: 0,
          depths: { beginner: 0, intermediate: 0, advanced: 0 },
        });
      }
      const subEntry = domEntry.subtopics.get(sub)!;
      subEntry.count += 1;
      subEntry.depths[d] += 1;
    }

    const applyCustomThenAlpha = (names: string[], custom?: string[]): string[] => {
      const nameSet = new Set(names);
      const ordered = (custom || []).filter((n) => nameSet.has(n));
      const orderedSet = new Set(ordered);
      const remaining = names
        .filter((n) => !orderedSet.has(n))
        .sort((a, b) => a.localeCompare(b));
      return [...ordered, ...remaining];
    };

    const domainOrder = applyCustomThenAlpha(
      Array.from(map.keys()),
      settings.graphDomainOrder
    );

    const domains = domainOrder.map((domName) => {
      const d = map.get(domName)!;
      const subOrder = applyCustomThenAlpha(
        Array.from(d.subtopics.keys()),
        settings.graphSubtopicOrder?.[domName]
      );
      return {
        ...d,
        subtopics: subOrder.map((sName) => d.subtopics.get(sName)!),
      };
    });

    return { domains, unmappedCount };
  }, [items, settings.graphDomainOrder, settings.graphSubtopicOrder]);

  const reorderGraphDomain = (
    srcDomain: string,
    tgtDomain: string,
    position: 'before' | 'after'
  ) => {
    if (srcDomain === tgtDomain) return;
    const currentOrder = graphSidebarTree.domains.map((d) => d.domain);
    const filtered = currentOrder.filter((d) => d !== srcDomain);
    const tgtIdx = filtered.indexOf(tgtDomain);
    if (tgtIdx < 0) return;
    const insertIdx = position === 'before' ? tgtIdx : tgtIdx + 1;
    filtered.splice(insertIdx, 0, srcDomain);
    updateSettings({
      ...settingsRef.current,
      graphDomainOrder: filtered,
    });
    scheduleAutoSync(800);
  };

  const reorderGraphSubtopic = (
    domain: string,
    srcSub: string,
    tgtSub: string,
    position: 'before' | 'after'
  ) => {
    if (srcSub === tgtSub) return;
    const domEntry = graphSidebarTree.domains.find((d) => d.domain === domain);
    if (!domEntry) return;
    const currentOrder = domEntry.subtopics.map((s) => s.name);
    const filtered = currentOrder.filter((s) => s !== srcSub);
    const tgtIdx = filtered.indexOf(tgtSub);
    if (tgtIdx < 0) return;
    const insertIdx = position === 'before' ? tgtIdx : tgtIdx + 1;
    filtered.splice(insertIdx, 0, srcSub);
    updateSettings({
      ...settingsRef.current,
      graphSubtopicOrder: {
        ...(settingsRef.current.graphSubtopicOrder || {}),
        [domain]: filtered,
      },
    });
    scheduleAutoSync(800);
  };

  const switchSidebarMode = (next: 'sections' | 'graph') => {
    setSidebarMode(next);
    try {
      localStorage.setItem('studyhub_sidebar_mode', next);
    } catch {
      // ignore
    }
    if (next === 'sections' && (nav.startsWith('gdom:') || nav.startsWith('gsub:'))) {
      setNav('all');
    } else if (
      next === 'graph' &&
      nav !== 'all' &&
      nav !== 'pinned' &&
      nav !== 'sketch' &&
      nav !== 'calendar' &&
      nav !== 'graph' &&
      !nav.startsWith('gdom:') &&
      !nav.startsWith('gsub:')
    ) {
      setNav('all');
    }
  };

  const lang = settings.language || 'en';
  const categories: CategoryGroup[] = useMemo(
    () =>
      settings.categories && settings.categories.length > 0
        ? settings.categories
        : DEFAULT_CATEGORIES,
    [settings.categories]
  );
  const categoryById = (id: string) => categories.find((c) => c.id === id);

  const matchingSpaces = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw) return [];
    const norm = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const q = norm(raw);
    return spaces.filter((sp) => {
      const catLabel = categoryById(sp.category)?.label || sp.category;
      const hay = norm([sp.name, sp.description || '', catLabel].join(' '));
      return hay.includes(q);
    });
  }, [spaces, searchQuery, categories]);

  const openSpaceFromSearch = (sp: Space) => {
    // Expand category and all ancestor spaces so the target is visible in the sidebar
    setExpandedCats((prev) => ({ ...prev, [sp.category]: true }));
    const ancestors = getBreadcrumbs(sp);
    if (ancestors.length > 1) {
      setExpandedSpaces((prev) => {
        const next = { ...prev };
        for (const a of ancestors.slice(0, -1)) {
          next[a.id] = true;
        }
        return next;
      });
    }
    setNav(sp.id);
    setActiveItemId(null);
    setSearchQuery('');
  };

  const updateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const createCategory = (name: string, accent: string, icon: CategoryIconKey) => {
    const newCat: CategoryGroup = {
      id: uid('cat'),
      label: name,
      plural: name,
      accent,
      icon,
    };
    const nextCats = [...categories, newCat];
    updateSettings({ ...settings, categories: nextCats });
    setExpandedCats((prev) => ({ ...prev, [newCat.id]: true }));
    scheduleAutoSync(800);
  };

  const updateCategory = (
    id: string,
    patch: { label: string; plural: string; accent: string; icon: CategoryIconKey }
  ) => {
    const nextCats = categories.map((c) => (c.id === id ? { ...c, ...patch } : c));
    updateSettings({ ...settings, categories: nextCats });
    scheduleAutoSync(800);
  };

  const deleteCategory = async (
    id: string,
    mode: DeleteCategoryMode,
    moveToCategoryId?: string
  ) => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const nextCats = categories.filter((c) => c.id !== id);
    const affectedSpaces = spaces.filter((s) => s.category === id);

    if (mode === 'move' && moveToCategoryId) {
      setSpaces((prev) =>
        prev.map((s) => (s.category === id ? { ...s, category: moveToCategoryId } : s))
      );
      await Promise.all(
        affectedSpaces.map((s) => db.spaces.update(s.id, { category: moveToCategoryId }))
      );
    } else {
      const spaceIdsToDelete = new Set(affectedSpaces.map((s) => s.id));
      const itemsToDelete = items.filter((i) => spaceIdsToDelete.has(i.spaceId));
      const itemIdsToDelete = new Set(itemsToDelete.map((i) => i.id));
      const blobKeysToDelete = itemsToDelete
        .map((i) => i.blobKey)
        .filter((k): k is string => Boolean(k));

      setSpaces((prev) => prev.filter((s) => !spaceIdsToDelete.has(s.id)));
      setItems((prev) => prev.filter((i) => !itemIdsToDelete.has(i.id)));
      if (spaceIdsToDelete.has(nav)) setNav('all');
      if (activeItemId && itemIdsToDelete.has(activeItemId)) setActiveItemId(null);

      await Promise.all([
        ...(spaceIdsToDelete.size > 0
          ? [db.spaces.bulkDelete(Array.from(spaceIdsToDelete))]
          : []),
        ...(itemIdsToDelete.size > 0
          ? [db.items.bulkDelete(Array.from(itemIdsToDelete))]
          : []),
        ...(blobKeysToDelete.length > 0 ? [db.files.bulkDelete(blobKeysToDelete)] : []),
      ]);
    }

    updateSettings({ ...settings, categories: nextCats });
    scheduleAutoSync(800);
  };

  const reorderCategory = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    if (sourceId === targetId) return;
    const srcIdx = categories.findIndex((c) => c.id === sourceId);
    if (srcIdx === -1) return;
    const next = [...categories];
    const [moved] = next.splice(srcIdx, 1);
    const tgtIdx = next.findIndex((c) => c.id === targetId);
    if (tgtIdx === -1) return;
    next.splice(position === 'after' ? tgtIdx + 1 : tgtIdx, 0, moved);
    updateSettings({ ...settings, categories: next });
    scheduleAutoSync(800);
  };

  const areSpaceSiblings = (a: Space, b: Space): boolean =>
    (a.parentId || undefined) === (b.parentId || undefined) &&
    (a.parentId ? true : a.category === b.category);

  const reorderSpace = async (
    sourceId: string,
    targetSpaceId: string,
    position: 'before' | 'after'
  ) => {
    if (sourceId === targetSpaceId) return;
    const source = spaces.find((s) => s.id === sourceId);
    const target = spaces.find((s) => s.id === targetSpaceId);
    if (!source || !target) return;
    // Strictly reorder within the same parent / category only (never re-parent or change root)
    if (!areSpaceSiblings(source, target)) return;

    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;

    const targetParentId = target.parentId || undefined;
    const targetCategory = target.category;

    const siblings = sortSpaces(
      spaces.filter(
        (s) =>
          s.id !== sourceId &&
          (s.parentId || undefined) === targetParentId &&
          (targetParentId ? true : s.category === targetCategory)
      )
    );

    const idx = siblings.findIndex((s) => s.id === targetSpaceId);
    if (idx === -1) return;
    siblings.splice(position === 'after' ? idx + 1 : idx, 0, source);

    const patches = new Map<string, Space>();
    siblings.forEach((s, i) => {
      patches.set(s.id, { ...s, order: i });
    });

    const nextSpaces = sortSpaces(spaces.map((s) => patches.get(s.id) || s));
    setSpaces(nextSpaces);

    await db.spaces.bulkPut(Array.from(patches.values()));
    scheduleAutoSync(800);
  };

  const createSpace = async (
    name: string,
    category: SpaceCategory,
    color: string,
    description: string,
    parentId?: string
  ) => {
    const siblings = spaces.filter(
      (s) =>
        (s.parentId || undefined) === (parentId || undefined) &&
        (parentId ? true : s.category === category)
    );
    const maxOrder = siblings.reduce(
      (acc, s, idx) => Math.max(acc, typeof s.order === 'number' ? s.order : idx),
      -1
    );
    const sp: Space = {
      id: uid('space'),
      name,
      category,
      color,
      description,
      ...(parentId ? { parentId } : {}),
      order: maxOrder + 1,
      createdAt: Date.now(),
    };
    await db.spaces.add(sp);
    setSpaces((prev) => sortSpaces([...prev, sp]));
    if (parentId) {
      setExpandedSpaces((prev) => ({ ...prev, [parentId]: true }));
    }
    setNav(sp.id);
    setActiveItemId(null);
    scheduleAutoSync(800);
  };

  const updateSpace = (
    id: string,
    patch: { name: string; category: SpaceCategory; color: string; description: string }
  ) => {
    const prevSpace = spaces.find((s) => s.id === id);
    const nameChanged = prevSpace && prevSpace.name !== patch.name;
    setSpaces((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    void db.spaces.update(id, patch);
    if (nameChanged) {
      // Invalidate noteSyncedAt so mirrored .md items in this section refresh their frontmatter section name on Drive
      const isMirrored = (type: ItemType) =>
        type === 'note' || type === 'link' || type === 'youtube';
      const affectedNotes = items.filter((i) => i.spaceId === id && isMirrored(i.type));
      if (affectedNotes.length > 0) {
        setItems((prev) =>
          prev.map((i) =>
            i.spaceId === id && isMirrored(i.type) ? { ...i, noteSyncedAt: undefined } : i
          )
        );
        void Promise.all(
          affectedNotes.map((n) => db.items.update(n.id, { noteSyncedAt: undefined }))
        );
      }
    }
    scheduleAutoSync(800);
  };

  const deleteSpace = async (id: string, mode: DeleteSpaceMode = 'move-up') => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const target = spaces.find((s) => s.id === id);
    const parentId = target?.parentId;

    if (mode === 'delete-all') {
      const spaceIdsToDelete = new Set([id, ...getDescendantIds(id)]);
      const itemsToDelete = items.filter((i) => spaceIdsToDelete.has(i.spaceId));
      const itemIdsToDelete = new Set(itemsToDelete.map((i) => i.id));
      const blobKeysToDelete = itemsToDelete
        .map((i) => i.blobKey)
        .filter((k): k is string => Boolean(k));

      setItems((prev) => prev.filter((i) => !itemIdsToDelete.has(i.id)));
      setSpaces((prev) => prev.filter((s) => !spaceIdsToDelete.has(s.id)));
      if (spaceIdsToDelete.has(nav)) setNav(parentId || 'all');
      if (activeItemId && itemIdsToDelete.has(activeItemId)) setActiveItemId(null);

      await Promise.all([
        db.spaces.bulkDelete(Array.from(spaceIdsToDelete)),
        ...(itemIdsToDelete.size > 0
          ? [db.items.bulkDelete(Array.from(itemIdsToDelete))]
          : []),
        ...(blobKeysToDelete.length > 0 ? [db.files.bulkDelete(blobKeysToDelete)] : []),
      ]);
      scheduleAutoSync(800);
      return;
    }

    // Subsections move their items up to the parent section; main sections move items to Sketch.
    const nextItemSpaceId = parentId || SKETCH_SPACE_ID;
    const affectedItems = items.filter((i) => i.spaceId === id);
    // Re-parent any child subsections up one level
    const affectedChildren = spaces.filter((s) => s.parentId === id);

    const isMirrored = (type: ItemType) =>
      type === 'note' || type === 'link' || type === 'youtube';
    setItems((prev) =>
      prev.map((i) =>
        i.spaceId === id
          ? {
              ...i,
              spaceId: nextItemSpaceId,
              ...(isMirrored(i.type) ? { noteSyncedAt: undefined } : {}),
            }
          : i
      )
    );
    setSpaces((prev) =>
      prev
        .filter((s) => s.id !== id)
        .map((s) => (s.parentId === id ? { ...s, parentId } : s))
    );
    if (nav === id) setNav(parentId || 'all');

    await Promise.all([
      db.spaces.delete(id),
      ...affectedItems.map((i) =>
        db.items.update(i.id, {
          spaceId: nextItemSpaceId,
          ...(isMirrored(i.type) ? { noteSyncedAt: undefined } : {}),
        })
      ),
      ...affectedChildren.map((c) => db.spaces.update(c.id, { parentId })),
    ]);
    scheduleAutoSync(800);
  };

  // Helper: collect all descendant space IDs (for accurate counts)
  const getDescendantIds = (rootId: string): string[] => {
    const result: string[] = [];
    const stack = [rootId];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      for (const s of spaces) {
        if (s.parentId === curr && !result.includes(s.id)) {
          result.push(s.id);
          stack.push(s.id);
        }
      }
    }
    return result;
  };

  const getSpaceItemCount = (spaceId: string): number => {
    const ids = new Set([spaceId, ...getDescendantIds(spaceId)]);
    return items.filter((i) => ids.has(i.spaceId)).length;
  };

  const getBreadcrumbs = (space: Space | null): Space[] => {
    const trail: Space[] = [];
    let curr = space;
    const seen = new Set<string>();
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      trail.unshift(curr);
      curr = curr.parentId ? spaces.find((s) => s.id === curr!.parentId) || null : null;
    }
    return trail;
  };

  // Flatten spaces with depth for indented dropdowns
  const flattenSpaces = (parentId?: string, depth = 0): { space: Space; depth: number }[] => {
    const out: { space: Space; depth: number }[] = [];
    const children = sortSpaces(
      spaces.filter((s) => (s.parentId || undefined) === parentId)
    );
    for (const child of children) {
      out.push({ space: child, depth });
      out.push(...flattenSpaces(child.id, depth + 1));
    }
    return out;
  };

  const createItem = async (type: ItemType, initialPatch: Partial<StudyItem> = {}) => {
    const targetSpaceId =
      nav === 'sketch'
        ? SKETCH_SPACE_ID
        : activeSpace?.id || SKETCH_SPACE_ID;
    const now = Date.now();
    const item: StudyItem = {
      id: uid('item'),
      spaceId: targetSpaceId,
      type,
      title: initialPatch.title || `Untitled ${ITEM_TYPE_LABELS[type]}`,
      content: initialPatch.content || '',
      tags: initialPatch.tags || [],
      pinned: false,
      annotations: [],
      createdAt: now,
      updatedAt: now,
      ...initialPatch,
    };
    await db.items.add(item);
    setItems((prev) => [item, ...prev]);
    setActiveItemId(item.id);
    setCreateMenuOpen(false);
    scheduleAutoSync();
    return item;
  };

  const updateItem = (id: string, patch: Partial<StudyItem>) => {
    const nextPatch = { ...patch, updatedAt: Date.now() };
    // Update React state synchronously so controlled inputs (e.g. NoteEditor textarea)
    // never lose cursor position waiting on IndexedDB.
    setItems((prev) =>
      prev
        .map((it) => (it.id === id ? { ...it, ...nextPatch } : it))
        .sort((a, b) => b.updatedAt - a.updatedAt)
    );
    void db.items.update(id, nextPatch);
    scheduleAutoSync();
  };

  const deleteItem = async (id: string) => {
    const target = items.find((i) => i.id === id);
    if (!target) return;
    // Block background focus-pull before confirm() steals & restores window focus
    lastLocalChangeAtRef.current = Date.now();
    if (!confirm(`Delete "${target.title}"?`)) return;
    lastLocalChangeAtRef.current = Date.now();
    if (target.blobKey) {
      await db.files.delete(target.blobKey);
    }
    await db.items.delete(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (activeItemId === id) setActiveItemId(null);
    // Push deletions quickly so Drive notes/, files/, and index.json stay in sync immediately
    scheduleAutoSync(800);
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    for (const file of files) {
      const lower = file.name.toLowerCase();
      let type: ItemType = 'link';
      let mimeType = file.type;

      if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
        type = 'pdf';
        if (!mimeType) mimeType = 'application/pdf';
      } else if (
        file.type.startsWith('audio/') ||
        file.type === 'application/ogg' ||
        /\.(mp3|wav|ogg|opus|oga|m4a|aac|flac|wma|webm)$/i.test(lower)
      ) {
        type = 'audio';
        if (!mimeType || !mimeType.startsWith('audio/')) {
          mimeType =
            lower.endsWith('.ogg') || lower.endsWith('.opus') || lower.endsWith('.oga')
              ? 'audio/ogg'
              : lower.endsWith('.mp3')
              ? 'audio/mpeg'
              : lower.endsWith('.m4a')
              ? 'audio/mp4'
              : lower.endsWith('.wav')
              ? 'audio/wav'
              : lower.endsWith('.flac')
              ? 'audio/flac'
              : lower.endsWith('.aac')
              ? 'audio/aac'
              : 'audio/webm';
        }
      } else if (
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i.test(lower)
      ) {
        type = 'image';
      } else if (lower.endsWith('.md') || lower.endsWith('.txt')) {
        const text = await file.text();
        await createItem('note', { title: file.name.replace(/\.(md|txt)$/i, ''), content: text });
        continue;
      }

      const key = uid('file');
      await db.files.put({
        id: key,
        blob: mimeType && mimeType !== file.type ? new Blob([file], { type: mimeType }) : file,
        name: file.name,
        mimeType: mimeType || 'application/octet-stream',
        updatedAt: Date.now(),
      });
      await createItem(type, {
        title: file.name.replace(/\.[^.]+$/, ''),
        blobKey: key,
        fileName: file.name,
        mimeType: mimeType || 'application/octet-stream',
      });
    }
  };

  const handleWikiLink = (title: string) => {
    const found = items.find(
      (i) => i.title.toLowerCase() === title.trim().toLowerCase()
    );
    if (found) {
      setActiveItemId(found.id);
    } else {
      createItem('note', { title: title.trim(), content: `# ${title.trim()}\n\n` });
    }
  };

  const handleSendImageToGemini = (dataUrl: string, prompt: string) => {
    setPendingGeminiImage({ dataUrl, prompt });
    setGeminiOpen(true);
  };

  const calcTargetSpaceId =
    activeItem?.spaceId ||
    (nav === 'sketch' ? SKETCH_SPACE_ID : activeSpace?.id || SKETCH_SPACE_ID);

  const exportCalcHistoryToSection = async (entries: CalcHistoryEntry[]) => {
    if (entries.length === 0) return;
    const now = Date.now();
    const stamp = new Date(now).toLocaleString([], {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    const ordered = [...entries].reverse();
    const rows = ordered.map(
      (e, idx) =>
        `| ${idx + 1} | \`${e.expression.replace(/\|/g, '\\|')}\` | \`${e.result}\` | ${e.angleMode.toUpperCase()} |`
    );
    const md = [
      `# Calculations — ${stamp}`,
      ``,
      `| # | Expression | Result | Mode |`,
      `| :---: | :--- | :--- | :---: |`,
      ...rows,
      ``,
    ].join('\n');

    const item: StudyItem = {
      id: uid('item'),
      spaceId: calcTargetSpaceId,
      type: 'note',
      title: `Calculations (${stamp})`,
      content: md,
      tags: ['calculator'],
      pinned: false,
      annotations: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.items.add(item);
    setItems((prev) => [item, ...prev]);
    scheduleAutoSync(800);
  };

  const saveCalcGraphToSection = async (pngBlob: Blob, expressions: string[]) => {
    const now = Date.now();
    const label = expressions.join(', ').slice(0, 60);
    const fileName = `graph-${now}.png`;
    const key = uid('file');
    await db.files.put({
      id: key,
      blob: pngBlob,
      name: fileName,
      mimeType: 'image/png',
      updatedAt: now,
    });
    const item: StudyItem = {
      id: uid('item'),
      spaceId: calcTargetSpaceId,
      type: 'image',
      title: `Graph: ${label}`,
      content: '',
      tags: ['graph', 'calculator'],
      pinned: false,
      blobKey: key,
      fileName,
      mimeType: 'image/png',
      annotations: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.items.add(item);
    setItems((prev) => [item, ...prev]);
    scheduleAutoSync(800);
  };

  const addCalendarEvent = async (ev: Omit<StudyEvent, 'id' | 'createdAt'>) => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const rec: StudyEvent = {
      ...ev,
      id: uid('evt'),
      createdAt: Date.now(),
    };
    await db.events.add(rec);
    setEvents((prev) => [...prev, rec]);
    scheduleAutoSync(800);
  };

  const addCalendarEventsBulk = async (evs: Omit<StudyEvent, 'id' | 'createdAt'>[]) => {
    if (evs.length === 0) return;
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const now = Date.now();
    const recs: StudyEvent[] = evs.map((ev, idx) => ({
      ...ev,
      id: uid(`evt${idx}`),
      createdAt: now + idx,
    }));
    await db.events.bulkAdd(recs);
    setEvents((prev) => [...prev, ...recs]);
    scheduleAutoSync(800);
  };

  const updateCalendarEvent = async (id: string, patch: Partial<StudyEvent>) => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    await db.events.update(id, patch);
    scheduleAutoSync(800);
  };

  const deleteCalendarEvent = async (id: string) => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    setEvents((prev) => prev.filter((e) => e.id !== id));
    await db.events.delete(id);
    scheduleAutoSync(800);
  };

  const saveSyllabusFileAsItem = async (
    file: File,
    spaceId?: string
  ): Promise<StudyItem> => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const targetSpaceId = spaceId || SKETCH_SPACE_ID;
    const lower = file.name.toLowerCase();
    const now = Date.now();
    const title = file.name.replace(/\.[^.]+$/, '') || file.name;

    if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
      const text = await file.text();
      const item: StudyItem = {
        id: uid('item'),
        spaceId: targetSpaceId,
        type: 'note',
        title,
        content: text,
        tags: ['syllabus'],
        pinned: false,
        annotations: [],
        createdAt: now,
        updatedAt: now,
      };
      await db.items.add(item);
      setItems((prev) => [item, ...prev]);
      scheduleAutoSync(800);
      return item;
    }

    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const mimeType = file.type || (isPdf ? 'application/pdf' : 'image/png');
    const key = uid('file');
    await db.files.put({
      id: key,
      blob: mimeType !== file.type ? new Blob([file], { type: mimeType }) : file,
      name: file.name,
      mimeType,
      updatedAt: now,
    });
    const item: StudyItem = {
      id: uid('item'),
      spaceId: targetSpaceId,
      type: isPdf ? 'pdf' : 'image',
      title,
      content: '',
      tags: ['syllabus'],
      pinned: false,
      blobKey: key,
      fileName: file.name,
      mimeType,
      annotations: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.items.add(item);
    setItems((prev) => [item, ...prev]);
    scheduleAutoSync(800);
    return item;
  };

  const applySyllabusSchedule = async (
    sourceItemId: string,
    newEvents: Omit<StudyEvent, 'id' | 'createdAt'>[],
    config: NonNullable<StudyItem['syllabusPlanConfig']>,
    replacePending: boolean
  ) => {
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const now = Date.now();

    const toDeleteIds = replacePending
      ? events
          .filter((e) => e.sourceItemId === sourceItemId && !e.completed)
          .map((e) => e.id)
      : [];

    const created: StudyEvent[] = newEvents.map((ev, idx) => ({
      ...ev,
      sourceItemId,
      id: uid(`evt${idx}`),
      createdAt: now + idx,
    }));

    setEvents((prev) => [
      ...prev.filter((e) => !toDeleteIds.includes(e.id)),
      ...created,
    ]);
    setItems((prev) =>
      prev.map((it) =>
        it.id === sourceItemId ? { ...it, syllabusPlanConfig: config } : it
      )
    );

    await Promise.all([
      ...(toDeleteIds.length > 0 ? [db.events.bulkDelete(toDeleteIds)] : []),
      ...(created.length > 0 ? [db.events.bulkAdd(created)] : []),
      db.items.update(sourceItemId, { syllabusPlanConfig: config }),
    ]);
    scheduleAutoSync(800);
  };

  const deleteSyllabusAndEvents = async (sourceItemId: string) => {
    const target = items.find((i) => i.id === sourceItemId);
    const linkedIds = events
      .filter((e) => e.sourceItemId === sourceItemId)
      .map((e) => e.id);
    if (!target && linkedIds.length === 0) return;

    // Block background focus-pull before confirm() steals & restores window focus
    lastLocalChangeAtRef.current = Date.now();
    const confirmMsg = tr(lang, 'deleteSyllabusConfirm')
      .replace('{title}', target?.title || '')
      .replace('{count}', String(linkedIds.length));
    if (!confirm(confirmMsg)) return;

    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;

    if (linkedIds.length > 0) {
      const linkedSet = new Set(linkedIds);
      setEvents((prev) => prev.filter((e) => !linkedSet.has(e.id)));
    }
    if (target) {
      setItems((prev) => prev.filter((i) => i.id !== sourceItemId));
      if (activeItemId === sourceItemId) setActiveItemId(null);
    }

    await Promise.all([
      ...(linkedIds.length > 0 ? [db.events.bulkDelete(linkedIds)] : []),
      ...(target?.blobKey ? [db.files.delete(target.blobKey)] : []),
      ...(target ? [db.items.delete(sourceItemId)] : []),
    ]);
    scheduleAutoSync(800);
  };

  const saveItemsAiContext = async (
    updates: Array<{ id: string; aiContext: ItemAiContext }>
  ) => {
    if (updates.length === 0) return;
    lastLocalChangeAtRef.current = Date.now();
    dirtyVersionRef.current += 1;
    const byId = new Map(updates.map((u) => [u.id, u.aiContext]));
    setItems((prev) =>
      prev.map((it) => (byId.has(it.id) ? { ...it, aiContext: byId.get(it.id) } : it))
    );
    await Promise.all(
      updates.map((u) => db.items.update(u.id, { aiContext: u.aiContext }))
    );
    scheduleAutoSync(800);
  };

  const createSpaceFromGraph = async (data: {
    name: string;
    category: string;
    color: string;
    description: string;
    parentId?: string;
  }): Promise<Space> => {
    const siblings = spaces.filter(
      (s) =>
        (s.parentId || undefined) === (data.parentId || undefined) &&
        (data.parentId ? true : s.category === data.category)
    );
    const maxOrder = siblings.reduce(
      (acc, s, idx) => Math.max(acc, typeof s.order === 'number' ? s.order : idx),
      -1
    );
    const sp: Space = {
      id: uid('space'),
      name: data.name,
      category: data.category,
      color: data.color,
      description: data.description,
      ...(data.parentId ? { parentId: data.parentId } : {}),
      order: maxOrder + 1,
      createdAt: Date.now(),
    };
    await db.spaces.add(sp);
    setSpaces((prev) => sortSpaces([...prev, sp]));
    if (data.parentId) {
      setExpandedSpaces((prev) => ({ ...prev, [data.parentId!]: true }));
    }
    scheduleAutoSync(800);
    return sp;
  };

  const createSketchNoteFromGraph = async (data: {
    title: string;
    reason: string;
    domain: string;
    subtopic: string;
    depth: TopicDepth;
  }): Promise<StudyItem> => {
    const now = Date.now();
    const content = data.reason
      ? `# ${data.title}\n\n> ${data.reason}\n\n`
      : `# ${data.title}\n\n`;
    const item: StudyItem = {
      id: uid('item'),
      spaceId: SKETCH_SPACE_ID,
      type: 'note',
      title: data.title,
      content,
      tags: [],
      pinned: false,
      annotations: [],
      createdAt: now,
      updatedAt: now,
      aiContext: {
        domain: data.domain,
        subtopic: data.subtopic,
        depth: data.depth,
        concepts: [],
        analyzedAt: now,
        sourceUpdatedAt: now,
      },
    };
    await db.items.add(item);
    setItems((prev) => [item, ...prev]);
    scheduleAutoSync(800);
    return item;
  };

  const spaceById = (id: string) =>
    id === SKETCH_SPACE_ID
      ? { id: SKETCH_SPACE_ID, name: 'Sketch', category: 'topic' as SpaceCategory, color: '#94a3b8', createdAt: 0 }
      : spaces.find((s) => s.id === id);

  if (!ready || !authChecked || hydrating) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-surface p-4">
        <div className="w-full max-w-sm rounded-2xl border border-surface-border bg-surface-raised p-7 shadow-2xl text-center space-y-5">
          <div className="flex flex-col items-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-white border border-surface-border flex items-center justify-center shadow-lg">
              <Layers className="w-7 h-7 text-black" strokeWidth={2.1} />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-100 leading-tight">
                StudyHub
              </h1>
              <p className="text-[11px] text-slate-400">your single source of truth</p>
            </div>
          </div>

          <div className="rounded-xl border border-surface-border bg-surface px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-200">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
              <span className="truncate">
                {hydrationMsg ||
                  (hydrating ? tr(lang, 'syncingLibrary') : tr(lang, 'loadingStudyHub'))}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {tr(lang, 'keepingDataSafe')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (tabBlocked) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-surface p-4">
        <div className="w-full max-w-sm rounded-2xl border border-surface-border bg-surface-raised p-7 shadow-2xl text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-white flex items-center justify-center shadow-lg">
            <Layers className="w-8 h-8 text-black" strokeWidth={2.1} />
          </div>
          <h1 className="text-base font-bold text-slate-100">
            StudyHub is already open in another tab
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            To keep your notes and Google Drive sync conflict-free, StudyHub only runs in one tab
            at a time. Please switch to the other tab, or take over here.
          </p>
          <button
            type="button"
            onClick={claimThisTab}
            className="w-full py-2.5 rounded-lg text-sm font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
          >
            Use This Tab Instead
          </button>
        </div>
      </div>
    );
  }

  if (needsLogin) {
    return (
      <LoginGate
        totpRequired={totpRequired}
        onSuccess={() => {
          setHydrating(true);
          setNeedsLogin(false);
          void hydrateFromDriveIfConnected();
        }}
      />
    );
  }

  return (
    <div
      className="h-screen w-screen flex flex-col bg-surface text-slate-100 overflow-hidden"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) {
          setDragActive(false);
          return;
        }
        void handleDropFiles(e);
      }}
    >
      {/* Top command bar */}
      <header className="h-14 shrink-0 border-b border-surface-border bg-surface-raised px-4 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              setNav('all');
              setActiveItemId(null);
            }}
            className="flex items-center gap-2 shrink-0 group"
          >
            <div className="w-8 h-8 rounded-xl bg-white border border-surface-border flex items-center justify-center shadow-sm shrink-0">
              <Layers className="w-[22px] h-[22px] text-black" strokeWidth={2.1} />
            </div>
            <div className="hidden sm:flex flex-col justify-between h-8 text-left">
              <span className="text-[15px] font-semibold tracking-tight text-slate-100 leading-none pt-0.5">
                StudyHub
              </span>
              <span className="text-[11px] text-neutral-400 leading-none tracking-tight pb-0.5">
                your single source of truth
              </span>
            </div>
          </button>

          {/* Search */}
          <div className="relative flex-1 min-w-[260px] max-w-lg ml-2">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activeItemId) setActiveItemId(null);
                if (nav === 'calendar' || nav === 'graph') setNav('all');
              }}
              placeholder={tr(lang, 'searchPlaceholder')}
              className="w-full rounded-lg bg-surface border border-surface-border pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Knowledge Graph icon toggle (between Search and Calendar) */}
          <button
            type="button"
            onClick={() => {
              if (nav === 'graph' && !activeItemId) {
                closeCalendar();
              } else {
                openGraph();
              }
            }}
            className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition ${
              nav === 'graph' && !activeItemId
                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                : 'bg-surface border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white'
            }`}
            title={tr(lang, 'knowledgeGraph')}
            aria-label={tr(lang, 'knowledgeGraph')}
          >
            <Network className="w-4 h-4 text-indigo-400" />
          </button>

          {/* Study Calendar toggle */}
          <button
            type="button"
            onClick={() => {
              if (nav === 'calendar' && !activeItemId) {
                closeCalendar();
              } else {
                openCalendar();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              nav === 'calendar' && !activeItemId
                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                : 'bg-surface border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white'
            }`}
            title={tr(lang, 'studyCalendar')}
          >
            <CalendarDays className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">{tr(lang, 'calendar')}</span>
          </button>

          {/* Study Session Timer */}
          <StudyTimer language={lang} />

          {/* Quick create dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
            >
              <Plus className="w-3.5 h-3.5" />
              {tr(lang, 'newBtn')}
            </button>
            {createMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setCreateMenuOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-surface-border bg-surface-raised shadow-2xl p-1.5 z-40">
                  {(
                    [
                      ['note', tr(lang, 'newItemNote')],
                      ['canvas', tr(lang, 'newItemCanvas')],
                      ['pdf', tr(lang, 'newItemPdf')],
                      ['audio', tr(lang, 'newItemAudio')],
                      ['youtube', tr(lang, 'newItemYoutube')],
                      ['link', tr(lang, 'newItemLink')],
                      ['image', tr(lang, 'newItemImage')],
                    ] as [ItemType, string][]
                  ).map(([t, label]) => {
                    const Icon = TYPE_ICONS[t];
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => createItem(t)}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-slate-200 hover:bg-surface-hover text-left"
                      >
                        <Icon className="w-3.5 h-3.5 text-indigo-400" />
                        {label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {IS_DEMO_MODE ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 border border-amber-500/35 text-amber-200 hover:bg-amber-500/25 transition"
              title="Isolated demo sandbox — click to reset demo or add your own Gemini key"
            >
              Demo Mode
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!hasDriveReady()) {
                  setSettingsOpen(true);
                } else {
                  void runDriveSync(true);
                }
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-surface border border-surface-border text-slate-300 hover:text-white hover:border-slate-600"
              title={
                driveSyncState === 'error' && driveSyncError
                  ? `Sync error: ${driveSyncError}`
                  : settings.lastSyncedAt
                  ? `Last synced: ${new Date(settings.lastSyncedAt).toLocaleString()} — click to sync now`
                  : serverDriveConnected
                  ? 'Permanent Drive connected — click to sync now'
                  : 'Click to set up or sync Google Drive'
              }
            >
              {driveSyncState === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
              ) : (
                <Cloud
                  className={`w-3.5 h-3.5 ${
                    driveSyncState === 'dirty'
                      ? 'text-amber-400'
                      : driveSyncState === 'error'
                      ? 'text-rose-400'
                      : serverDriveConnected || settings.lastSyncedAt
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                  }`}
                />
              )}
              {driveSyncState === 'syncing'
                ? tr(lang, 'syncing')
                : driveSyncState === 'dirty'
                ? hasActiveDriveToken()
                  ? tr(lang, 'unsynced')
                  : tr(lang, 'syncDrive')
                : driveSyncState === 'error'
                ? tr(lang, 'retrySync')
                : serverDriveConnected || settings.lastSyncedAt
                ? tr(lang, 'driveSynced')
                : tr(lang, 'driveSetup')}
            </button>
          )}

          <button
            type="button"
            onClick={() => setCalcOpen((v) => !v)}
            className={`p-2 rounded-lg transition ${
              calcOpen
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'text-slate-400 hover:text-white hover:bg-surface-hover'
            }`}
            title={tr(lang, 'calculatorTooltip')}
            aria-label="Toggle Scientific Calculator"
          >
            <Calculator className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover transition"
            title={`${tr(lang, 'themeLabel')}: ${
              theme === 'dark'
                ? tr(lang, 'themeDark')
                : theme === 'light'
                ? tr(lang, 'themeLight')
                : tr(lang, 'themeGray')
            }`}
            aria-label={`Switch theme (current: ${THEME_META[theme].label})`}
          >
            {theme === 'dark' ? (
              <Moon className="w-4 h-4" />
            ) : theme === 'light' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Contrast className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover"
            title={tr(lang, 'settings')}
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setGeminiOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              geminiOpen
                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                : 'bg-surface border-surface-border text-slate-200 hover:border-indigo-500/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            Gemini
          </button>
        </div>
      </header>

      {/* Dismissible welcome banner (only in /demo sandbox) */}
      {IS_DEMO_MODE && !demoBannerDismissed && !settings.geminiApiKey.trim() && (
        <div className="shrink-0 bg-surface-raised border-b border-surface-border px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300">
          <p className="flex flex-wrap items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              <strong className="text-neutral-100">Demo Mode:</strong> Running locally in your
              browser with simulated AI replies. Try live chat, OCR &amp; audio transcription by
              adding your own key, or deploy your own copy with{' '}
              <a
                href="https://github.com/oliveirarobb2/studyhub-public"
                target="_blank"
                rel="noreferrer"
                className="text-neutral-200 hover:text-white underline underline-offset-2"
              >
                Google Drive sync
              </a>
              .
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2 font-medium"
            >
              Add Gemini API key
            </button>
          </p>
          <button
            type="button"
            onClick={() => {
              setDemoBannerDismissed(true);
              try {
                sessionStorage.setItem('studyhub_demo_banner_dismissed', 'true');
              } catch {
                // ignore
              }
            }}
            className="text-neutral-500 hover:text-neutral-200 px-1.5 py-0.5 rounded hover:bg-surface-hover transition"
            title="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {/* Main 3-column body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Organizer Sidebar */}
        <aside
          className="shrink-0 bg-surface-raised/60 flex flex-col min-h-0"
          style={{ width: `${sidebarWidth}px` }}
        >
          {/* Sidebar Organization Mode Toggle (Manual Sections vs Knowledge Graph) */}
          <div className="shrink-0 px-3 pt-2.5 pb-1.5 border-b border-surface-border/60">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-surface border border-surface-border">
              <button
                type="button"
                onClick={() => switchSidebarMode('sections')}
                className={`inline-flex items-center justify-center gap-1.5 py-1 rounded-md text-[11px] font-medium transition ${
                  sidebarMode === 'sections'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FolderKanban className="w-3 h-3" />
                {tr(lang, 'sidebarSections')}
              </button>
              <button
                type="button"
                onClick={() => switchSidebarMode('graph')}
                className={`inline-flex items-center justify-center gap-1.5 py-1 rounded-md text-[11px] font-medium transition ${
                  sidebarMode === 'graph'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Network className="w-3 h-3" />
                {tr(lang, 'sidebarGraph')}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-5">
          {/* Primary views */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setNav('all');
                setActiveItemId(null);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                nav === 'all'
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-slate-300 hover:bg-surface-hover'
              }`}
            >
              <span className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                {tr(lang, 'allItems')}
              </span>
              <span className="text-[11px] text-slate-500">{items.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNav('pinned');
                setActiveItemId(null);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                nav === 'pinned'
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-slate-300 hover:bg-surface-hover'
              }`}
            >
              <span className="flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 text-amber-400" />
                {tr(lang, 'pinned')}
              </span>
              <span className="text-[11px] text-slate-500">
                {items.filter((i) => i.pinned).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNav('sketch');
                setActiveItemId(null);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                nav === 'sketch'
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-slate-300 hover:bg-surface-hover'
              }`}
            >
              <span className="flex items-center gap-2">
                <NotebookPen className="w-3.5 h-3.5 text-slate-400" />
                {tr(lang, 'sketch')}
              </span>
              <span className="text-[11px] text-slate-500">
                {items.filter((i) => i.spaceId === SKETCH_SPACE_ID).length}
              </span>
            </button>
          </div>

          {/* Dynamic Spaces Categories OR Knowledge Graph Thematic Tree */}
          {sidebarMode === 'graph' ? (
            <div className="space-y-2">
              {graphSidebarTree.domains.length === 0 ? (
                <div className="rounded-lg border border-dashed border-surface-border p-3 text-center space-y-2">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {tr(lang, 'graphSidebarEmpty')}
                  </p>
                  <button
                    type="button"
                    onClick={() => openGraph()}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
                  >
                    <Network className="w-3 h-3" />
                    {tr(lang, 'openGraphToMap')}
                  </button>
                </div>
              ) : (
                <>
                  {graphSidebarTree.domains.map((dom, domIdx) => {
                    const isExpanded = Boolean(expandedDomains[dom.domain]);
                    const domNavKey = `gdom:${dom.domain}`;
                    const isDomActive = nav === domNavKey && !activeItemId;
                    const isDomDropBefore =
                      graphDrop?.kind === 'domain' &&
                      graphDrop.domain === dom.domain &&
                      graphDrop.position === 'before';
                    const isDomDropAfter =
                      graphDrop?.kind === 'domain' &&
                      graphDrop.domain === dom.domain &&
                      graphDrop.position === 'after';

                    return (
                      <div
                        key={dom.domain}
                        onDragOver={(e) => {
                          const drag = graphDragRef.current;
                          if (!drag || drag.kind !== 'domain' || drag.domain === dom.domain) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const srcIdx = graphSidebarTree.domains.findIndex(
                            (d) => d.domain === drag.domain
                          );
                          const pos: 'before' | 'after' = srcIdx < domIdx ? 'after' : 'before';
                          setGraphDrop({ kind: 'domain', domain: dom.domain, position: pos });
                        }}
                        onDrop={(e) => {
                          const drag = graphDragRef.current;
                          if (!drag || drag.kind !== 'domain' || drag.domain === dom.domain) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const srcIdx = graphSidebarTree.domains.findIndex(
                            (d) => d.domain === drag.domain
                          );
                          const pos: 'before' | 'after' = srcIdx < domIdx ? 'after' : 'before';
                          reorderGraphDomain(drag.domain, dom.domain, pos);
                          graphDragRef.current = null;
                          setGraphDrag(null);
                          setGraphDrop(null);
                        }}
                        className={`space-y-0.5 rounded-md transition ${
                          isDomDropBefore ? 'border-t-2 border-indigo-400 pt-0.5' : ''
                        } ${isDomDropAfter ? 'border-b-2 border-indigo-400 pb-0.5' : ''} ${
                          graphDrag?.kind === 'domain' && graphDrag.domain === dom.domain
                            ? 'opacity-45'
                            : ''
                        }`}
                      >
                        <div
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', `gdom:${dom.domain}`);
                            const drag = { kind: 'domain' as const, domain: dom.domain };
                            graphDragRef.current = drag;
                            setGraphDrag(drag);
                          }}
                          onDragEnd={() => {
                            graphDragRef.current = null;
                            setGraphDrag(null);
                            setGraphDrop(null);
                          }}
                          className="flex items-center gap-1 cursor-grab active:cursor-grabbing"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDomains((prev) => ({
                                ...prev,
                                [dom.domain]: !isExpanded,
                              }))
                            }
                            className="p-0.5 text-slate-500 hover:text-slate-200 transition"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNav(domNavKey);
                              setActiveItemId(null);
                            }}
                            className={`flex-1 flex items-center justify-between px-2 py-1 rounded-lg text-xs font-semibold transition min-w-0 ${
                              isDomActive
                                ? 'bg-indigo-500/20 text-indigo-200'
                                : 'text-slate-200 hover:bg-surface-hover'
                            }`}
                          >
                            <span className="truncate">{dom.domain}</span>
                            <span className="flex items-center gap-1 shrink-0 ml-1.5">
                              {dom.depths.beginner > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              )}
                              {dom.depths.intermediate > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                              )}
                              {dom.depths.advanced > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              )}
                              <span className="text-[11px] font-normal text-slate-500 ml-0.5">
                                {dom.count}
                              </span>
                            </span>
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="pl-4 space-y-0.5">
                            {dom.subtopics.map((sub, subIdx) => {
                              const subNavKey = `gsub:${dom.domain}::${sub.name}`;
                              const isSubActive = nav === subNavKey && !activeItemId;
                              const dotColor =
                                sub.depths.advanced > 0
                                  ? '#f59e0b'
                                  : sub.depths.intermediate > 0
                                  ? '#6366f1'
                                  : '#10b981';
                              const isSubDropBefore =
                                graphDrop?.kind === 'subtopic' &&
                                graphDrop.domain === dom.domain &&
                                graphDrop.subtopic === sub.name &&
                                graphDrop.position === 'before';
                              const isSubDropAfter =
                                graphDrop?.kind === 'subtopic' &&
                                graphDrop.domain === dom.domain &&
                                graphDrop.subtopic === sub.name &&
                                graphDrop.position === 'after';
                              const isDraggingThisSub =
                                graphDrag?.kind === 'subtopic' &&
                                graphDrag.domain === dom.domain &&
                                graphDrag.subtopic === sub.name;

                              return (
                                <button
                                  key={sub.name}
                                  type="button"
                                  draggable
                                  onDragStart={(e) => {
                                    e.stopPropagation();
                                    e.dataTransfer.effectAllowed = 'move';
                                    e.dataTransfer.setData(
                                      'text/plain',
                                      `gsub:${dom.domain}::${sub.name}`
                                    );
                                    const drag = {
                                      kind: 'subtopic' as const,
                                      domain: dom.domain,
                                      subtopic: sub.name,
                                    };
                                    graphDragRef.current = drag;
                                    setGraphDrag(drag);
                                  }}
                                  onDragEnd={() => {
                                    graphDragRef.current = null;
                                    setGraphDrag(null);
                                    setGraphDrop(null);
                                  }}
                                  onDragOver={(e) => {
                                    const drag = graphDragRef.current;
                                    // Strictly sibling subtopics within the SAME domain — never re-parent
                                    if (
                                      !drag ||
                                      drag.kind !== 'subtopic' ||
                                      drag.domain !== dom.domain ||
                                      drag.subtopic === sub.name
                                    ) {
                                      return;
                                    }
                                    e.preventDefault();
                                    e.stopPropagation();
                                    const srcIdx = dom.subtopics.findIndex(
                                      (s) => s.name === drag.subtopic
                                    );
                                    const pos: 'before' | 'after' =
                                      srcIdx < subIdx ? 'after' : 'before';
                                    setGraphDrop({
                                      kind: 'subtopic',
                                      domain: dom.domain,
                                      subtopic: sub.name,
                                      position: pos,
                                    });
                                  }}
                                  onDrop={(e) => {
                                    const drag = graphDragRef.current;
                                    if (
                                      !drag ||
                                      drag.kind !== 'subtopic' ||
                                      drag.domain !== dom.domain ||
                                      drag.subtopic === sub.name
                                    ) {
                                      return;
                                    }
                                    e.preventDefault();
                                    e.stopPropagation();
                                    const srcIdx = dom.subtopics.findIndex(
                                      (s) => s.name === drag.subtopic
                                    );
                                    const pos: 'before' | 'after' =
                                      srcIdx < subIdx ? 'after' : 'before';
                                    reorderGraphSubtopic(
                                      dom.domain,
                                      drag.subtopic,
                                      sub.name,
                                      pos
                                    );
                                    graphDragRef.current = null;
                                    setGraphDrag(null);
                                    setGraphDrop(null);
                                  }}
                                  onClick={() => {
                                    setNav(subNavKey);
                                    setActiveItemId(null);
                                  }}
                                  className={`w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs transition cursor-grab active:cursor-grabbing ${
                                    isSubActive
                                      ? 'bg-indigo-500/20 text-indigo-200 font-medium'
                                      : 'text-slate-300 hover:bg-surface-hover'
                                  } ${isSubDropBefore ? 'border-t-2 border-indigo-400' : ''} ${
                                    isSubDropAfter ? 'border-b-2 border-indigo-400' : ''
                                  } ${isDraggingThisSub ? 'opacity-45' : ''}`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: dotColor }}
                                    />
                                    <span className="truncate">{sub.name}</span>
                                  </span>
                                  <span className="text-[11px] text-slate-500 shrink-0 ml-1">
                                    {sub.count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {graphSidebarTree.unmappedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNav('gdom:__unmapped__');
                        setActiveItemId(null);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition mt-2 border border-dashed border-surface-border/70 ${
                        nav === 'gdom:__unmapped__' && !activeItemId
                          ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40'
                          : 'text-slate-400 hover:bg-surface-hover hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{tr(lang, 'graphUnmapped')}</span>
                      <span className="text-[11px] text-slate-500">
                        {graphSidebarTree.unmappedCount}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openGraph()}
                    className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium text-indigo-300 hover:text-indigo-200 hover:bg-indigo-500/15 border border-dashed border-indigo-500/30 transition mt-2"
                  >
                    <Network className="w-3 h-3" />
                    {tr(lang, 'openGraphToMap')}
                  </button>
                </>
              )}
            </div>
          ) : (
          <div className="space-y-3">
            {categories.map((catObj) => {
              const cat = catObj.id;
              const CatIcon = CATEGORY_ICON_MAP[catObj.icon] || FolderKanban;
              const catSpaces = sortSpaces(
                spaces.filter((s) => s.category === cat && !s.parentId)
              );
              const expanded = expandedCats[cat] ?? false;

              const renderSpaceNode = (sp: Space, depth = 0): React.ReactNode => {
                const children = sortSpaces(spaces.filter((c) => c.parentId === sp.id));
                const count = getSpaceItemCount(sp.id);
                const active = nav === sp.id;
                const isExpanded = expandedSpaces[sp.id] ?? false;
                const isSpaceDropBefore =
                  sidebarDrop?.kind === 'space' &&
                  sidebarDrop.id === sp.id &&
                  sidebarDrop.position === 'before';
                const isSpaceDropAfter =
                  sidebarDrop?.kind === 'space' &&
                  sidebarDrop.id === sp.id &&
                  sidebarDrop.position === 'after';

                return (
                  <div key={sp.id}>
                    <div
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', `space:${sp.id}`);
                        const drag = { kind: 'space' as const, id: sp.id };
                        sidebarDragRef.current = drag;
                        setSidebarDrag(drag);
                      }}
                      onDragOver={(e) => {
                        const drag = sidebarDragRef.current;
                        if (!drag || drag.kind !== 'space' || drag.id === sp.id) return;
                        const draggedSpace = spaces.find((s) => s.id === drag.id);
                        if (!draggedSpace || !areSpaceSiblings(draggedSpace, sp)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const sibs = sortSpaces(
                          spaces.filter(
                            (s) =>
                              (s.parentId || undefined) === (sp.parentId || undefined) &&
                              (sp.parentId ? true : s.category === sp.category)
                          )
                        );
                        const srcIdx = sibs.findIndex((s) => s.id === drag.id);
                        const tgtIdx = sibs.findIndex((s) => s.id === sp.id);
                        const pos: 'before' | 'after' = srcIdx < tgtIdx ? 'after' : 'before';
                        setSidebarDrop({ kind: 'space', id: sp.id, position: pos });
                      }}
                      onDrop={(e) => {
                        const drag = sidebarDragRef.current;
                        if (!drag || drag.kind !== 'space' || drag.id === sp.id) return;
                        const draggedSpace = spaces.find((s) => s.id === drag.id);
                        if (!draggedSpace || !areSpaceSiblings(draggedSpace, sp)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const sibs = sortSpaces(
                          spaces.filter(
                            (s) =>
                              (s.parentId || undefined) === (sp.parentId || undefined) &&
                              (sp.parentId ? true : s.category === sp.category)
                          )
                        );
                        const srcIdx = sibs.findIndex((s) => s.id === drag.id);
                        const tgtIdx = sibs.findIndex((s) => s.id === sp.id);
                        const pos: 'before' | 'after' = srcIdx < tgtIdx ? 'after' : 'before';
                        void reorderSpace(drag.id, sp.id, pos);
                        sidebarDragRef.current = null;
                        setSidebarDrag(null);
                        setSidebarDrop(null);
                      }}
                      onDragEnd={() => {
                        sidebarDragRef.current = null;
                        setSidebarDrag(null);
                        setSidebarDrop(null);
                      }}
                      className={`group w-full flex items-center justify-between pr-2 py-1 rounded-lg text-xs transition cursor-grab active:cursor-grabbing ${
                        active
                          ? 'bg-surface-hover text-white font-medium'
                          : 'text-slate-300 hover:bg-surface-hover/60'
                      } ${isSpaceDropBefore ? 'border-t-2 border-indigo-400' : ''} ${
                        isSpaceDropAfter ? 'border-b-2 border-indigo-400' : ''
                      } ${
                        sidebarDrag?.kind === 'space' && sidebarDrag.id === sp.id
                          ? 'opacity-45'
                          : ''
                      }`}
                      style={{ paddingLeft: `${8 + depth * 12}px` }}
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        {children.length > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedSpaces((prev) => ({
                                ...prev,
                                [sp.id]: !isExpanded,
                              }));
                            }}
                            className="p-0.5 text-slate-500 hover:text-slate-200 shrink-0"
                            title={isExpanded ? 'Collapse' : 'Expand'}
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setNav(sp.id);
                            setActiveItemId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setNav(sp.id);
                              setActiveItemId(null);
                            }
                          }}
                          title={sp.name}
                          className="flex-1 flex items-center gap-2 truncate text-left py-0.5 select-none"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: sp.color }}
                          />
                          <span className="truncate">{sp.name}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingSpace(null);
                          setParentForNewSpace(sp);
                          setNewSpaceOpen(true);
                        }}
                        className="hidden group-hover:inline-flex p-1 rounded text-slate-500 hover:text-indigo-300 transition shrink-0"
                        title={`Add subsection inside ${sp.name}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setParentForNewSpace(null);
                          setEditingSpace(sp);
                          setNewSpaceOpen(true);
                        }}
                        className="hidden group-hover:inline-flex p-1 rounded text-slate-500 hover:text-slate-200 transition shrink-0"
                        title={`Edit ${sp.name}`}
                      >
                        <PenLine className="w-3 h-3" />
                      </button>
                      <span className="text-[11px] text-slate-500 ml-1">{count}</span>
                    </div>

                    {children.length > 0 && isExpanded && (
                      <div className="space-y-0.5 mt-0.5">
                        {children.map((child) => renderSpaceNode(child, depth + 1))}
                      </div>
                    )}
                  </div>
                );
              };
              const isCatDropBefore =
                sidebarDrop?.kind === 'category' &&
                sidebarDrop.id === cat &&
                sidebarDrop.position === 'before';
              const isCatDropAfter =
                sidebarDrop?.kind === 'category' &&
                sidebarDrop.id === cat &&
                sidebarDrop.position === 'after';

              return (
                <div
                  key={cat}
                  onDragOver={(e) => {
                    const drag = sidebarDragRef.current;
                    if (!drag || drag.kind !== 'category' || drag.id === cat) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const srcIdx = categories.findIndex((c) => c.id === drag.id);
                    const tgtIdx = categories.findIndex((c) => c.id === cat);
                    const pos: 'before' | 'after' = srcIdx < tgtIdx ? 'after' : 'before';
                    setSidebarDrop({ kind: 'category', id: cat, position: pos });
                  }}
                  onDrop={(e) => {
                    const drag = sidebarDragRef.current;
                    if (!drag || drag.kind !== 'category' || drag.id === cat) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const srcIdx = categories.findIndex((c) => c.id === drag.id);
                    const tgtIdx = categories.findIndex((c) => c.id === cat);
                    const pos: 'before' | 'after' = srcIdx < tgtIdx ? 'after' : 'before';
                    reorderCategory(drag.id, cat, pos);
                    sidebarDragRef.current = null;
                    setSidebarDrag(null);
                    setSidebarDrop(null);
                  }}
                  className={`space-y-1 rounded-md transition ${
                    isCatDropBefore ? 'border-t-2 border-indigo-400 pt-1' : ''
                  } ${isCatDropAfter ? 'border-b-2 border-indigo-400 pb-1' : ''} ${
                    sidebarDrag?.kind === 'category' && sidebarDrag.id === cat
                      ? 'opacity-45'
                      : ''
                  }`}
                >
                  <div
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', `cat:${cat}`);
                      const drag = { kind: 'category' as const, id: cat };
                      sidebarDragRef.current = drag;
                      setSidebarDrag(drag);
                    }}
                    onDragEnd={() => {
                      sidebarDragRef.current = null;
                      setSidebarDrag(null);
                      setSidebarDrop(null);
                    }}
                    className="group/cat flex items-center justify-between px-1.5 py-0.5 rounded-md cursor-grab active:cursor-grabbing hover:bg-surface-hover/40 transition"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedCats((prev) => ({ ...prev, [cat]: !expanded }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedCats((prev) => ({ ...prev, [cat]: !expanded }));
                        }
                      }}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 truncate select-none"
                    >
                      {expanded ? (
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 shrink-0" />
                      )}
                      <CatIcon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{catObj.plural}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(catObj);
                          setCategoryModalOpen(true);
                        }}
                        className="hidden group-hover/cat:inline-flex p-0.5 rounded text-slate-500 hover:text-slate-200 hover:bg-surface-hover"
                        title={`${tr(lang, 'editCategory')} (${catObj.plural})`}
                      >
                        <PenLine className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSpace(null);
                          setParentForNewSpace(null);
                          setNewSpaceCategory(cat);
                          setNewSpaceOpen(true);
                        }}
                        className="p-0.5 rounded text-slate-500 hover:text-slate-200 hover:bg-surface-hover"
                        title={`New ${catObj.label}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="space-y-0.5">
                      {catSpaces.map((sp) => renderSpaceNode(sp, 0))}
                      {catSpaces.length === 0 && (
                        <p className="text-[11px] text-slate-600 px-2.5 py-1 italic">
                          {tr(lang, 'noneYet')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setEditingCategory(null);
                setCategoryModalOpen(true);
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-200 hover:bg-surface-hover/70 border border-dashed border-surface-border/70 transition"
            >
              <Plus className="w-3 h-3" />
              {tr(lang, 'newCategory')}
            </button>
          </div>
          )}

          </div>

          <footer className="shrink-0 px-3 py-2.5 border-t border-surface-border/60 text-[11.5px] leading-snug text-neutral-500 text-center">
            <p>Built by Antigravity, powered by Gemini</p>
            <p>Orchestrated by Rob Oliveira</p>
          </footer>
        </aside>

        {/* Drag handle to resize sidebar (with wider invisible hit target) */}
        <div
          onPointerDown={startSidebarResize}
          className="relative w-px shrink-0 bg-surface-border hover:bg-neutral-400 active:bg-indigo-500 cursor-col-resize transition-colors z-10"
          title="Drag to resize sidebar"
        >
          <div className="absolute inset-y-0 -left-1.5 -right-1.5 cursor-col-resize" />
        </div>

        {/* Shield overlay during drag so PDF/YouTube iframes never swallow pointer events */}
        {isResizingSidebar && (
          <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
        )}

        {/* Center Workspace */}
        <main className="flex-1 min-w-0 flex flex-col bg-surface overflow-hidden relative">
          {/* Drag-and-drop overlay */}
          {dragActive && (
            <div className="absolute inset-0 z-40 bg-indigo-500/15 backdrop-blur-sm border-2 border-dashed border-indigo-400 flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-10 h-10 text-indigo-300 mb-2" />
              <p className="text-sm font-semibold text-indigo-100">
                Drop PDF, audio, image, or Markdown to add to{' '}
                {activeSpace ? activeSpace.name : 'StudyHub'}
              </p>
            </div>
          )}

          {activeItem ? (
            /* Active item view */
            <div className="flex flex-col h-full min-h-0">
              <div className="px-4 py-2.5 border-b border-surface-border bg-surface-raised/50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setActiveItemId(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover shrink-0"
                    title="Back to space"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border shrink-0 ${
                      TYPE_COLORS[activeItem.type]
                    }`}
                  >
                    {React.createElement(TYPE_ICONS[activeItem.type], {
                      className: 'w-3 h-3',
                    })}
                    {itemTypeLabel(lang, activeItem.type)}
                  </span>
                  <input
                    type="text"
                    value={activeItem.title}
                    onChange={(e) => updateItem(activeItem.id, { title: e.target.value })}
                    className="flex-1 min-w-[140px] bg-transparent text-sm font-semibold text-slate-100 focus:outline-none border-b border-transparent focus:border-indigo-500 px-1"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(activeItem.type === 'pdf' || activeItem.type === 'image') && (
                    <div ref={setItemHeaderActionsEl} className="flex items-center gap-2" />
                  )}
                  <select
                    value={activeItem.spaceId}
                    onChange={(e) => updateItem(activeItem.id, { spaceId: e.target.value })}
                    className="rounded-md bg-surface border border-surface-border px-2 py-1 text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
                    title="Move to Space"
                  >
                    <option value={SKETCH_SPACE_ID}>{tr(lang, 'sketchUnassigned')}</option>
                    {flattenSpaces().map(({ space: s, depth }) => (
                      <option key={s.id} value={s.id}>
                        {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                        {s.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      updateItem(activeItem.id, { pinned: !activeItem.pinned })
                    }
                    className={`p-1.5 rounded-lg border transition ${
                      activeItem.pinned
                        ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                        : 'bg-surface border-surface-border text-slate-400 hover:text-white'
                    }`}
                    title={activeItem.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteItem(activeItem.id)}
                    className="p-1.5 rounded-lg bg-surface border border-surface-border text-slate-400 hover:text-rose-400 hover:border-rose-500/40"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Modified linked syllabus banner */}
              {(() => {
                const linkedCount = events.filter(
                  (e) => e.sourceItemId === activeItem.id
                ).length;
                const lastSynced = activeItem.syllabusPlanConfig?.lastSyncedAt ?? 0;
                if (linkedCount === 0 || lastSynced === 0 || activeItem.updatedAt <= lastSynced) {
                  return null;
                }
                return (
                  <div className="shrink-0 px-4 py-2 border-b border-amber-500/30 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 text-amber-200">
                      <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                      {tr(lang, 'syllabusModifiedBanner')} ({linkedCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingResyncItemId(activeItem.id);
                        openCalendar();
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {tr(lang, 'updateScheduleWithAi')}
                    </button>
                  </div>
                );
              })()}

              {/* Body editor/viewer */}
              <div className="flex-1 min-h-0 overflow-hidden">
                {activeItem.type === 'note' ? (
                  <NoteEditor
                    itemId={activeItem.id}
                    title={activeItem.title}
                    spaceName={spaceById(activeItem.spaceId)?.name}
                    language={lang}
                    value={activeItem.content}
                    onChange={(next) => updateItem(activeItem.id, { content: next })}
                    onWikiLinkClick={handleWikiLink}
                  />
                ) : activeItem.type === 'canvas' ? (
                  <CanvasEditor
                    initialDataUrl={activeItem.content || undefined}
                    onSaveDataUrl={(url) => updateItem(activeItem.id, { content: url })}
                    onSendToGemini={handleSendImageToGemini}
                  />
                ) : (
                  <MediaViewer
                    item={activeItem}
                    settings={settings}
                    onUpdate={(patch) => updateItem(activeItem.id, patch)}
                    onAskGeminiImage={handleSendImageToGemini}
                    onCreateNoteFromLink={(noteTitle, noteContent) => {
                      void createItem('note', {
                        spaceId: activeItem.spaceId,
                        title: noteTitle,
                        content: noteContent,
                      });
                    }}
                    headerActionsContainer={itemHeaderActionsEl}
                  />
                )}
              </div>
            </div>
          ) : nav === 'calendar' ? (
            <CalendarView
              events={events}
              spaces={spaces}
              items={items}
              flattenedSpaces={flattenSpaces()}
              settings={settings}
              language={lang}
              initialResyncItemId={pendingResyncItemId}
              onConsumeResyncItemId={() => setPendingResyncItemId(null)}
              onAddEvent={addCalendarEvent}
              onAddEventsBulk={addCalendarEventsBulk}
              onUpdateEvent={updateCalendarEvent}
              onDeleteEvent={deleteCalendarEvent}
              onSaveSyllabusFile={saveSyllabusFileAsItem}
              onApplySyllabusSchedule={applySyllabusSchedule}
              onDeleteSyllabusAndEvents={deleteSyllabusAndEvents}
              onOpenSpace={(spaceId) => {
                calendarReturnRef.current = null;
                setNav(spaceId);
                setActiveItemId(null);
              }}
              onOpenItem={(itemId) => {
                setActiveItemId(itemId);
              }}
              onClose={closeCalendar}
            />
          ) : nav === 'graph' ? (
            <KnowledgeGraphView
              spaces={spaces}
              categories={categories}
              items={items}
              flattenedSpaces={flattenSpaces()}
              settings={settings}
              language={lang}
              onSaveItemsAiContext={saveItemsAiContext}
              onCreateSpace={createSpaceFromGraph}
              onCreateSketchNote={createSketchNoteFromGraph}
              onOpenSpace={(spaceId) => {
                calendarReturnRef.current = null;
                setNav(spaceId);
                setActiveItemId(null);
              }}
              onOpenItem={(itemId) => {
                setActiveItemId(itemId);
              }}
              onClose={closeCalendar}
            />
          ) : (
            /* Space / Library browser */
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
              {/* Header */}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  {activeSpace && getBreadcrumbs(activeSpace).length > 1 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
                      {getBreadcrumbs(activeSpace).map((bc, idx, arr) => (
                        <React.Fragment key={bc.id}>
                          <button
                            type="button"
                            onClick={() => setNav(bc.id)}
                            className={
                              idx === arr.length - 1
                                ? 'text-slate-200 font-medium'
                                : 'hover:text-indigo-300 transition'
                            }
                          >
                            {bc.name}
                          </button>
                          {idx < arr.length - 1 && <span className="text-slate-600">›</span>}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                  {nav.startsWith('gsub:') && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
                      <button
                        type="button"
                        onClick={() => setNav(`gdom:${nav.slice(5).split('::')[0]}`)}
                        className="hover:text-indigo-300 transition"
                      >
                        {nav.slice(5).split('::')[0]}
                      </button>
                      <span className="text-slate-600">›</span>
                      <span className="text-slate-200 font-medium">
                        {nav.slice(5).split('::')[1]}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-2.5">
                    {activeSpace && (
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: activeSpace.color }}
                      />
                    )}
                    {(nav.startsWith('gdom:') || nav.startsWith('gsub:')) && (
                      <Network className="w-4 h-4 text-indigo-400" />
                    )}
                    <h1 className="text-xl font-bold text-slate-100">
                      {nav === 'pinned'
                        ? tr(lang, 'pinnedItems')
                        : nav === 'sketch'
                        ? tr(lang, 'sketch')
                        : nav === 'gdom:__unmapped__'
                        ? tr(lang, 'graphUnmapped')
                        : nav.startsWith('gdom:')
                        ? nav.slice(5)
                        : nav.startsWith('gsub:')
                        ? nav.slice(5).split('::')[1]
                        : activeSpace
                        ? activeSpace.name
                        : tr(lang, 'allMaterials')}
                    </h1>
                    {activeSpace && (
                      <button
                        type="button"
                        onClick={() => {
                          setParentForNewSpace(null);
                          setEditingSpace(activeSpace);
                          setNewSpaceOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover transition"
                        title="Edit section title & description"
                      >
                        <PenLine className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {(nav === 'sketch' || activeSpace?.description) && (
                    <p className="text-xs text-slate-400 mt-1">
                      {nav === 'sketch'
                        ? tr(lang, 'sketchDesc')
                        : activeSpace?.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {activeSpace && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSpace(null);
                        setParentForNewSpace(activeSpace);
                        setNewSpaceOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-surface-raised border border-surface-border text-slate-200 hover:border-indigo-500/50 hover:text-indigo-200 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {tr(lang, 'subsection')}
                    </button>
                  )}
                  <div className="inline-flex rounded-lg bg-surface-raised p-0.5 border border-surface-border">
                    <button
                      type="button"
                      onClick={() => setLayout('grid')}
                      className={`p-1.5 rounded-md ${
                        layout === 'grid' ? 'bg-indigo-500 text-white' : 'text-slate-400'
                      }`}
                      title="Grid view"
                    >
                      <Grid2x2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayout('list')}
                      className={`p-1.5 rounded-md ${
                        layout === 'list' ? 'bg-indigo-500 text-white' : 'text-slate-400'
                      }`}
                      title="List view"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Matching sections & subsections for current search */}
              {matchingSpaces.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {tr(lang, 'sections')} ({matchingSpaces.length})
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {matchingSpaces.map((sp) => {
                      const trail = getBreadcrumbs(sp);
                      const parentPath =
                        trail.length > 1
                          ? trail
                              .slice(0, -1)
                              .map((b) => b.name)
                              .join(' › ')
                          : categoryById(sp.category)?.label || sp.category;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => openSpaceFromSearch(sp)}
                          className="group flex items-center justify-between rounded-xl border border-surface-border bg-surface-raised hover:border-indigo-500/50 hover:bg-surface-hover/70 px-3.5 py-2.5 text-left transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: sp.color }}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-100 group-hover:text-indigo-200 truncate transition">
                                {sp.name}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {parentPath}
                                {sp.description ? ` · ${sp.description}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] text-slate-500 ml-2 shrink-0">
                            {getSpaceItemCount(sp.id)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Subtopics inside active Graph Domain */}
              {nav.startsWith('gdom:') &&
                nav !== 'gdom:__unmapped__' &&
                (() => {
                  const activeDomainName = nav.slice(5);
                  const domEntry = graphSidebarTree.domains.find(
                    (d) => d.domain === activeDomainName
                  );
                  if (!domEntry || domEntry.subtopics.length === 0) return null;
                  return (
                    <div className="space-y-2">
                      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {tr(lang, 'subsections')}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {domEntry.subtopics.map((sub) => {
                          const dotColor =
                            sub.depths.advanced > 0
                              ? '#f59e0b'
                              : sub.depths.intermediate > 0
                              ? '#6366f1'
                              : '#10b981';
                          return (
                            <button
                              key={sub.name}
                              type="button"
                              onClick={() => {
                                setExpandedDomains((prev) => ({
                                  ...prev,
                                  [domEntry.domain]: true,
                                }));
                                setNav(`gsub:${domEntry.domain}::${sub.name}`);
                              }}
                              className="group flex items-center justify-between rounded-xl border border-surface-border bg-surface-raised hover:border-indigo-500/50 hover:bg-surface-hover/70 px-3.5 py-2.5 text-left transition"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <p className="text-xs font-semibold text-slate-100 group-hover:text-indigo-200 truncate transition">
                                  {sub.name}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 ml-2 shrink-0">
                                {sub.depths.beginner > 0 && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                )}
                                {sub.depths.intermediate > 0 && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                                )}
                                {sub.depths.advanced > 0 && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                )}
                                <span className="text-[11px] text-slate-500 ml-0.5">
                                  {sub.count}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

              {/* Subsections inside active Space */}
              {activeSpace &&
                spaces.filter((s) => s.parentId === activeSpace.id).length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {tr(lang, 'subsections')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {sortSpaces(spaces.filter((s) => s.parentId === activeSpace.id))
                        .map((sub) => (
                          <div
                            key={sub.id}
                            className="group flex items-center justify-between rounded-xl border border-surface-border bg-surface-raised hover:border-indigo-500/50 hover:bg-surface-hover/70 px-3.5 py-2.5 transition"
                          >
                            <button
                              type="button"
                              onClick={() => setNav(sub.id)}
                              className="flex-1 flex items-center gap-2.5 min-w-0 text-left"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: sub.color }}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-100 truncate">
                                  {sub.name}
                                </p>
                                {sub.description && (
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {sub.description}
                                  </p>
                                )}
                              </div>
                            </button>
                            <div className="flex items-center gap-1 ml-2 shrink-0">
                              <span className="text-[11px] text-slate-500">
                                {getSpaceItemCount(sub.id)}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setParentForNewSpace(null);
                                  setEditingSpace(sub);
                                  setNewSpaceOpen(true);
                                }}
                                className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-500 hover:text-slate-200 transition"
                                title={`Edit ${sub.name}`}
                              >
                                <PenLine className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

              {/* Type filter pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  ['all', 'note', 'canvas', 'pdf', 'audio', 'youtube', 'link', 'image'] as const
                ).map((t) => {
                  const active = typeFilter === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium transition border ${
                        active
                          ? 'bg-indigo-500 border-indigo-500 text-white'
                          : 'bg-surface-raised border-surface-border text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t === 'all' ? tr(lang, 'allTypes') : itemTypeLabel(lang, t)}
                    </button>
                  );
                })}
              </div>

              {/* Items grid / list */}
              {filteredItems.length === 0 ? (
                matchingSpaces.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-surface-border p-12 text-center space-y-3">
                    <p className="text-sm text-slate-300 font-medium">
                      {tr(lang, 'noItemsMatch')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {tr(lang, 'dropHint')}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      {typeFilter !== 'all' ? (
                        <button
                          type="button"
                          onClick={() => createItem(typeFilter)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
                        >
                          {React.createElement(TYPE_ICONS[typeFilter], {
                            className: 'w-3.5 h-3.5',
                          })}
                          + {tr(lang, 'newBtn')} {itemTypeLabel(lang, typeFilter)}
                        </button>
                      ) : (
                        <div className="relative inline-block">
                          <button
                            type="button"
                            onClick={() => setEmptyCreateMenuOpen((v) => !v)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {tr(lang, 'newBtn')}
                          </button>
                          {emptyCreateMenuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setEmptyCreateMenuOpen(false)}
                              />
                              <div className="absolute left-1/2 -translate-x-1/2 mt-1.5 w-52 rounded-xl border border-surface-border bg-surface-raised shadow-2xl p-1.5 z-40">
                                {(
                                  [
                                    ['note', tr(lang, 'newItemNote')],
                                    ['canvas', tr(lang, 'newItemCanvas')],
                                    ['pdf', tr(lang, 'newItemPdf')],
                                    ['audio', tr(lang, 'newItemAudio')],
                                    ['youtube', tr(lang, 'newItemYoutube')],
                                    ['link', tr(lang, 'newItemLink')],
                                    ['image', tr(lang, 'newItemImage')],
                                  ] as [ItemType, string][]
                                ).map(([itemType, label]) => {
                                  const Icon = TYPE_ICONS[itemType];
                                  return (
                                    <button
                                      key={itemType}
                                      type="button"
                                      onClick={() => {
                                        setEmptyCreateMenuOpen(false);
                                        void createItem(itemType);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-slate-200 hover:bg-surface-hover text-left"
                                    >
                                      <Icon className="w-3.5 h-3.5 text-indigo-400" />
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null
              ) : layout === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredItems.map((item) => {
                    const Icon = TYPE_ICONS[item.type];
                    const sp = spaceById(item.spaceId);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveItemId(item.id)}
                        className="group text-left rounded-xl border border-surface-border bg-surface-raised hover:border-indigo-500/50 hover:bg-surface-hover/70 p-4 transition flex flex-col gap-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                              TYPE_COLORS[item.type]
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                            {itemTypeLabel(lang, item.type)}
                          </span>
                          {item.pinned && <Pin className="w-3.5 h-3.5 text-amber-400" />}
                        </div>

                        <h3 className="text-sm font-semibold text-slate-100 line-clamp-2 group-hover:text-indigo-200 transition">
                          {item.title}
                        </h3>

                        {item.type === 'note' && item.content && (
                          <p className="text-xs text-slate-400 line-clamp-2">
                            {item.content.replace(/[#*`$>]/g, '').trim()}
                          </p>
                        )}
                        {item.type === 'canvas' && item.content && (
                          <div className="h-20 rounded-lg bg-[#0c0c0c] border border-surface-border overflow-hidden flex items-center justify-center">
                            <img
                              src={item.content}
                              alt={item.title}
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        )}

                        <div className="mt-auto pt-1 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            {sp && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: sp.color }}
                              />
                            )}
                            <span className="truncate">{sp?.name || 'General'}</span>
                          </span>
                          <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-surface-border bg-surface-raised overflow-hidden divide-y divide-surface-border">
                  {filteredItems.map((item) => {
                    const Icon = TYPE_ICONS[item.type];
                    const sp = spaceById(item.spaceId);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveItemId(item.id)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-4 hover:bg-surface-hover text-left transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`p-1.5 rounded-lg border shrink-0 ${
                              TYPE_COLORS[item.type]
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-sm font-medium text-slate-100 truncate">
                            {item.title}
                          </span>
                          {item.pinned && (
                            <Pin className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-xs text-slate-500 shrink-0">
                          <span className="hidden sm:inline-flex items-center gap-1.5">
                            {sp && (
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: sp.color }}
                              />
                            )}
                            {sp?.name}
                          </span>
                          <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Gemini Drawer */}
        <GeminiDrawer
          open={geminiOpen}
          onClose={() => setGeminiOpen(false)}
          activeItem={activeItem}
          allItems={items}
          settings={settings}
          pendingImage={pendingGeminiImage}
          onConsumePendingImage={() => setPendingGeminiImage(null)}
          onInsertIntoActiveNote={(text) => {
            if (activeItem && activeItem.type === 'note') {
              updateItem(activeItem.id, { content: activeItem.content + text });
            }
          }}
          onSaveToTranscript={(text) => {
            if (activeItem && activeItem.type === 'audio') {
              updateItem(activeItem.id, { transcript: text.trim() });
            }
          }}
          onCreateNoteFromReply={(text) => {
            const targetSpaceId =
              activeItem?.spaceId || (nav === 'sketch' ? SKETCH_SPACE_ID : activeSpace?.id || SKETCH_SPACE_ID);
            const noteTitle = activeItem
              ? `${activeItem.title} — Transcript`
              : 'Gemini Note';
            const backlink = activeItem ? `Source: [[${activeItem.title}]]\n\n` : '';
            void createItem('note', {
              spaceId: targetSpaceId,
              title: noteTitle,
              content: `${backlink}${text.trim()}\n`,
            });
          }}
        />
      </div>

      {/* Floating Scientific Calculator & Grapher */}
      <CalculatorWidget
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
        language={lang}
        targetSpaceName={spaceById(calcTargetSpaceId)?.name || tr(lang, 'sketch')}
        canInsertIntoNote={Boolean(activeItem && activeItem.type === 'note')}
        onInsertIntoNote={(text) => {
          if (activeItem && activeItem.type === 'note') {
            updateItem(activeItem.id, { content: activeItem.content + text });
          }
        }}
        onExportHistoryToSection={exportCalcHistoryToSection}
        onSaveGraphToSection={saveCalcGraphToSection}
      />

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={updateSettings}
        onDataImported={reloadData}
      />

      <NewSpaceModal
        open={newSpaceOpen}
        language={lang}
        categories={categories}
        defaultCategory={newSpaceCategory}
        editingSpace={editingSpace}
        parentSpace={parentForNewSpace}
        parentName={
          editingSpace?.parentId
            ? spaces.find((s) => s.id === editingSpace.parentId)?.name
            : undefined
        }
        itemCount={editingSpace ? getSpaceItemCount(editingSpace.id) : 0}
        subsectionCount={editingSpace ? getDescendantIds(editingSpace.id).length : 0}
        onClose={() => {
          lastLocalChangeAtRef.current = Date.now();
          setNewSpaceOpen(false);
          setEditingSpace(null);
          setParentForNewSpace(null);
        }}
        onCreate={createSpace}
        onUpdate={updateSpace}
        onDelete={deleteSpace}
      />

      <CategoryModal
        open={categoryModalOpen}
        language={lang}
        editingCategory={editingCategory}
        otherCategories={categories.filter((c) => c.id !== editingCategory?.id)}
        spaceCount={
          editingCategory ? spaces.filter((s) => s.category === editingCategory.id).length : 0
        }
        itemCount={
          editingCategory
            ? items.filter((i) =>
                spaces.some((s) => s.category === editingCategory.id && s.id === i.spaceId)
              ).length
            : 0
        }
        onClose={() => {
          lastLocalChangeAtRef.current = Date.now();
          setCategoryModalOpen(false);
          setEditingCategory(null);
        }}
        onCreate={createCategory}
        onUpdate={updateCategory}
        onDelete={deleteCategory}
      />
    </div>
  );
}
