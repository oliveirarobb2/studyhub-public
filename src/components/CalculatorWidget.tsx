import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  Copy,
  Delete,
  Eye,
  EyeOff,
  FilePlus2,
  GripHorizontal,
  ImagePlus,
  LineChart,
  Plus,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  evaluateExpression,
  findRealRoots,
  formatCalcNumber,
  hasVariableX,
  type AngleMode,
} from '../lib/mathEval';
import { t, type AppLanguage } from '../lib/i18n';

export interface CalcHistoryEntry {
  id: string;
  expression: string;
  result: string;
  angleMode: AngleMode;
  createdAt: number;
}

interface GraphFunc {
  id: string;
  expr: string;
  color: string;
  visible: boolean;
}

interface CalculatorWidgetProps {
  open: boolean;
  onClose: () => void;
  language?: AppLanguage;
  targetSpaceName: string;
  canInsertIntoNote: boolean;
  onInsertIntoNote: (text: string) => void;
  onExportHistoryToSection: (entries: CalcHistoryEntry[]) => Promise<void> | void;
  onSaveGraphToSection: (pngBlob: Blob, expressions: string[]) => Promise<void> | void;
}

const GRAPH_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];
const HISTORY_STORAGE_KEY = 'studyhub_calc_history_v1';
const HEIGHT_STORAGE_KEY = 'studyhub_calc_height_v1';
const MIN_CALC_HEIGHT = 490;

export const CalculatorWidget: React.FC<CalculatorWidgetProps> = ({
  open,
  onClose,
  language = 'en',
  targetSpaceName,
  canInsertIntoNote,
  onInsertIntoNote,
  onExportHistoryToSection,
  onSaveGraphToSection,
}) => {
  const [tab, setTab] = useState<'calc' | 'graph'>('calc');
  const [angleMode, setAngleMode] = useState<AngleMode>('deg');
  const [expr, setExpr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastAns, setLastAns] = useState<number>(0);
  const [solvedBanner, setSolvedBanner] = useState<{
    expr: string;
    rootsText: string;
    roots: number[];
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedHistoryToast, setSavedHistoryToast] = useState(false);
  const [savedGraphToast, setSavedGraphToast] = useState(false);

  const [history, setHistory] = useState<CalcHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 100)));
    } catch {
      // ignore
    }
  }, [history]);

  // Floating position & vertical height
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(20, window.innerWidth - 440) : 80,
    y: 72,
  }));
  const [calcHeight, setCalcHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(HEIGHT_STORAGE_KEY));
      if (saved >= MIN_CALC_HEIGHT && saved <= 1200) return saved;
    } catch {
      // ignore
    }
    return 560;
  });

  const startResizeHeight = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = calcHeight;
    let latestH = startH;

    const onMove = (ev: PointerEvent) => {
      const maxH = Math.max(MIN_CALC_HEIGHT, window.innerHeight - pos.y - 8);
      latestH = Math.round(
        Math.min(maxH, Math.max(MIN_CALC_HEIGHT, startH + (ev.clientY - startY)))
      );
      setCalcHeight(latestH);
    };

    const cleanup = () => {
      try {
        localStorage.setItem(HEIGHT_STORAGE_KEY, String(latestH));
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const inputRef = useRef<HTMLInputElement>(null);

  // Graph state
  const [funcs, setFuncs] = useState<GraphFunc[]>([
    { id: 'fn_1', expr: 'sin(x)', color: GRAPH_COLORS[0], visible: true },
    { id: 'fn_2', expr: '0.2*x^2 - 2', color: GRAPH_COLORS[1], visible: false },
  ]);
  const [plottedRoots, setPlottedRoots] = useState<number[]>([]);
  const [viewport, setViewport] = useState({ cx: 0, cy: 0, scale: 32 }); // px per unit
  const [hoverX, setHoverX] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [themeVersion, setThemeVersion] = useState(0);

  // Observe theme changes so the graph canvas repaints with matching colors
  useEffect(() => {
    const obs = new MutationObserver(() => setThemeVersion((v) => v + 1));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => obs.disconnect();
  }, []);

  // Live preview of current calculator expression
  const isEquationInput = useMemo(
    () => Boolean(expr.trim()) && hasVariableX(expr),
    [expr]
  );

  const livePreview = useMemo(() => {
    if (!expr.trim() || isEquationInput) return null;
    try {
      const val = evaluateExpression(expr, { angleMode, ans: lastAns });
      return formatCalcNumber(val);
    } catch {
      return null;
    }
  }, [expr, angleMode, lastAns, isEquationInput]);

  const startDragWindow = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = pos.x;
    const origY = pos.y;

    const onMove = (ev: PointerEvent) => {
      const width = tab === 'graph' ? 430 : 390;
      const nextX = Math.min(
        Math.max(8, origX + (ev.clientX - startX)),
        Math.max(8, window.innerWidth - width - 8)
      );
      const nextY = Math.min(
        Math.max(8, origY + (ev.clientY - startY)),
        Math.max(8, window.innerHeight - 120)
      );
      setPos({ x: nextX, y: nextY });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const evaluateCurrent = () => {
    const trimmed = expr.trim();
    if (!trimmed) return;

    // If expression contains variable x, solve f(x) = 0 and plot it in Graph tab!
    if (hasVariableX(trimmed)) {
      try {
        const { normalizedExpr, roots, truncated } = findRealRoots(trimmed, {
          angleMode,
          ans: lastAns,
        });
        setError(null);

        const rootsText =
          roots.length === 0
            ? 'No real roots found'
            : `x = ${roots.map((r) => formatCalcNumber(r)).join(', ')}${
                truncated ? ' …' : ''
              }`;

        if (roots.length > 0) {
          setLastAns(roots[0]);
        }

        const displayEq = trimmed.includes('=') ? trimmed : `${trimmed} = 0`;
        const entry: CalcHistoryEntry = {
          id: `calc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          expression: displayEq,
          result: rootsText,
          angleMode,
          createdAt: Date.now(),
        };
        setHistory((prev) => [entry, ...prev].slice(0, 100));
        setSolvedBanner({ expr: normalizedExpr, rootsText, roots });

        // Automatically plot the function on the Graph tab and highlight its roots
        setFuncs((prev) => {
          const rest = prev.slice(1).map((f) => ({ ...f, visible: false }));
          return [
            {
              id: prev[0]?.id || 'fn_1',
              expr: normalizedExpr,
              color: GRAPH_COLORS[0],
              visible: true,
            },
            ...rest,
          ];
        });
        setPlottedRoots(roots);

        // Auto-frame the graph viewport around the discovered roots
        if (roots.length > 0) {
          const minR = Math.min(...roots);
          const maxR = Math.max(...roots);
          const span = Math.max(8, (maxR - minR) * 1.6);
          const cx = (minR + maxR) / 2;
          const nextScale = Math.min(80, Math.max(0.5, 360 / span));
          setViewport({ cx, cy: 0, scale: nextScale });
        } else {
          setViewport({ cx: 0, cy: 0, scale: 32 });
        }
      } catch (err: any) {
        setError(err?.message || 'Invalid equation');
      }
      return;
    }

    try {
      const val = evaluateExpression(trimmed, { angleMode, ans: lastAns });
      const formatted = formatCalcNumber(val);
      setLastAns(val);
      setError(null);
      setSolvedBanner(null);
      const entry: CalcHistoryEntry = {
        id: `calc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        expression: trimmed,
        result: formatted,
        angleMode,
        createdAt: Date.now(),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 100));
      setExpr(formatted);
    } catch (err: any) {
      setError(err?.message || 'Invalid expression');
    }
  };

  const insertToken = (token: string) => {
    setError(null);
    const isFuncCall = token.length > 1 && token.endsWith('(');
    const el = inputRef.current;
    if (!el) {
      setExpr((prev) => prev + (isFuncCall ? `${token})` : token));
      return;
    }
    const start = el.selectionStart ?? expr.length;
    const end = el.selectionEnd ?? expr.length;
    const selected = expr.slice(start, end);

    let inserted: string;
    let cursor: number;
    if (isFuncCall) {
      if (selected) {
        inserted = `${token}${selected})`;
        cursor = start + inserted.length;
      } else {
        inserted = `${token})`;
        cursor = start + token.length; // Place cursor right inside fn(|)
      }
    } else {
      inserted = token;
      cursor = start + token.length;
    }

    const next = expr.slice(0, start) + inserted + expr.slice(end);
    setExpr(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursor, cursor);
    });
  };

  const backspace = () => {
    setError(null);
    const el = inputRef.current;
    if (!el) {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    const start = el.selectionStart ?? expr.length;
    const end = el.selectionEnd ?? expr.length;
    if (start !== end) {
      const next = expr.slice(0, start) + expr.slice(end);
      setExpr(next);
      requestAnimationFrame(() => el.setSelectionRange(start, start));
    } else if (start > 0) {
      const next = expr.slice(0, start - 1) + expr.slice(start);
      setExpr(next);
      requestAnimationFrame(() => el.setSelectionRange(start - 1, start - 1));
    }
  };

  const copyText = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1400);
  };

  const handleExportHistory = async () => {
    if (history.length === 0) return;
    await onExportHistoryToSection(history);
    setSavedHistoryToast(true);
    window.setTimeout(() => setSavedHistoryToast(false), 2000);
  };

  // Draw interactive graph canvas
  useEffect(() => {
    if (!open || tab !== 'graph') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 390;
    const cssH = canvas.clientHeight || 250;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const theme = document.documentElement.dataset.theme || 'dark';
    const palette =
      theme === 'light'
        ? {
            bg: '#ffffff',
            grid: '#e2e8f0',
            axis: '#64748b',
            label: '#475569',
            crosshair: '#94a3b8',
          }
        : theme === 'gray'
        ? {
            bg: '#232529',
            grid: '#383b42',
            axis: '#8b92a1',
            label: '#a1a8b5',
            crosshair: '#6b7280',
          }
        : {
            bg: '#0c0c0c',
            grid: '#1f1f1f',
            axis: '#64748b',
            label: '#94a3b8',
            crosshair: '#475569',
          };

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, cssW, cssH);

    const { cx, cy, scale } = viewport;
    const toScreenX = (x: number) => cssW / 2 + (x - cx) * scale;
    const toScreenY = (y: number) => cssH / 2 - (y - cy) * scale;
    const toWorldX = (sx: number) => cx + (sx - cssW / 2) / scale;
    const toWorldY = (sy: number) => cy - (sy - cssH / 2) / scale;

    // Adaptive grid step (1, 2, 5 * 10^n)
    const rawStep = 55 / scale;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;

    const minX = toWorldX(0);
    const maxX = toWorldX(cssW);
    const minY = toWorldY(cssH);
    const maxY = toWorldY(0);

    // Grid lines
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const startX = Math.floor(minX / step) * step;
    for (let x = startX; x <= maxX; x += step) {
      const sx = Math.round(toScreenX(x)) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cssH);
    }
    const startY = Math.floor(minY / step) * step;
    for (let y = startY; y <= maxY; y += step) {
      const sy = Math.round(toScreenY(y)) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(cssW, sy);
    }
    ctx.stroke();

    // Axes
    ctx.strokeStyle = palette.axis;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    const axisX = toScreenX(0);
    const axisY = toScreenY(0);
    if (axisX >= 0 && axisX <= cssW) {
      ctx.moveTo(axisX, 0);
      ctx.lineTo(axisX, cssH);
    }
    if (axisY >= 0 && axisY <= cssH) {
      ctx.moveTo(0, axisY);
      ctx.lineTo(cssW, axisY);
    }
    ctx.stroke();

    // Tick labels
    ctx.fillStyle = palette.label;
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const labelYPos = Math.min(Math.max(axisY + 12, 12), cssH - 4);
    for (let x = startX; x <= maxX; x += step) {
      if (Math.abs(x) < step * 1e-4) continue;
      const sx = toScreenX(x);
      if (sx < 14 || sx > cssW - 18) continue;
      const label = Number(x.toPrecision(4)).toString();
      ctx.fillText(label, sx + 3, labelYPos);
    }
    const labelXPos = Math.min(Math.max(axisX + 4, 4), cssW - 30);
    for (let y = startY; y <= maxY; y += step) {
      if (Math.abs(y) < step * 1e-4) continue;
      const sy = toScreenY(y);
      if (sy < 12 || sy > cssH - 8) continue;
      const label = Number(y.toPrecision(4)).toString();
      ctx.fillText(label, labelXPos, sy - 3);
    }

    // Plot each visible function
    for (const fn of funcs) {
      if (!fn.visible || !fn.expr.trim()) continue;
      ctx.strokeStyle = fn.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let drawing = false;
      let prevSy: number | null = null;
      const samples = cssW * 2;
      for (let i = 0; i <= samples; i++) {
        const sx = (i / samples) * cssW;
        const x = toWorldX(sx);
        let y: number;
        try {
          y = evaluateExpression(fn.expr, { angleMode, ans: lastAns, x });
        } catch {
          drawing = false;
          prevSy = null;
          continue;
        }
        if (!Number.isFinite(y)) {
          drawing = false;
          prevSy = null;
          continue;
        }
        const sy = toScreenY(y);
        // Break path across vertical asymptotes (e.g. tan(x), 1/x)
        if (prevSy !== null && Math.abs(sy - prevSy) > cssH * 0.85) {
          drawing = false;
        }
        if (sy < -cssH * 2 || sy > cssH * 3) {
          drawing = false;
          prevSy = sy;
          continue;
        }
        if (!drawing) {
          ctx.moveTo(sx, sy);
          drawing = true;
        } else {
          ctx.lineTo(sx, sy);
        }
        prevSy = sy;
      }
      ctx.stroke();
    }

    // Highlight solved roots on x-axis when plotting the solved function
    if (plottedRoots.length > 0 && axisY >= -8 && axisY <= cssH + 8) {
      for (const r of plottedRoots) {
        const sx = toScreenX(r);
        if (sx < -6 || sx > cssW + 6) continue;
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(sx, axisY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.bg;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Hover crosshair & dots
    if (hoverX !== null) {
      const sx = toScreenX(hoverX);
      if (sx >= 0 && sx <= cssW) {
        ctx.save();
        ctx.strokeStyle = palette.crosshair;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, cssH);
        ctx.stroke();
        ctx.restore();

        for (const fn of funcs) {
          if (!fn.visible || !fn.expr.trim()) continue;
          try {
            const y = evaluateExpression(fn.expr, { angleMode, ans: lastAns, x: hoverX });
            if (Number.isFinite(y)) {
              const sy = toScreenY(y);
              if (sy >= 0 && sy <= cssH) {
                ctx.fillStyle = fn.color;
                ctx.beginPath();
                ctx.arc(sx, sy, 4, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }
  }, [open, tab, funcs, viewport, angleMode, lastAns, hoverX, themeVersion, plottedRoots]);

  const startPanGraph = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origCx = viewport.cx;
    const origCy = viewport.cy;
    const scale = viewport.scale;

    const onMove = (ev: PointerEvent) => {
      setViewport((prev) => ({
        ...prev,
        cx: origCx - (ev.clientX - startX) / scale,
        cy: origCy + (ev.clientY - startY) / scale,
      }));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleGraphWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;

    setViewport((prev) => {
      const nextScale = Math.min(400, Math.max(4, prev.scale * factor));
      const worldX = prev.cx + (mx - rect.width / 2) / prev.scale;
      const worldY = prev.cy - (my - rect.height / 2) / prev.scale;
      return {
        scale: nextScale,
        cx: worldX - (mx - rect.width / 2) / nextScale,
        cy: worldY + (my - rect.height / 2) / nextScale,
      };
    });
  };

  const handleGraphMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const x = viewport.cx + (mx - rect.width / 2) / viewport.scale;
    setHoverX(x);
  };

  const handleSaveGraph = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const activeExprs = funcs
      .filter((f) => f.visible && f.expr.trim())
      .map((f) => f.expr.trim());
    if (activeExprs.length === 0) return;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) return;
    await onSaveGraphToSection(blob, activeExprs);
    setSavedGraphToast(true);
    window.setTimeout(() => setSavedGraphToast(false), 2000);
  };

  const hoverReadouts = useMemo(() => {
    if (hoverX === null) return [];
    return funcs
      .filter((f) => f.visible && f.expr.trim())
      .map((f) => {
        try {
          const y = evaluateExpression(f.expr, { angleMode, ans: lastAns, x: hoverX });
          return { id: f.id, color: f.color, y: formatCalcNumber(y) };
        } catch {
          return { id: f.id, color: f.color, y: 'err' };
        }
      });
  }, [hoverX, funcs, angleMode, lastAns]);

  if (!open) return null;

  const effectiveHeight =
    typeof window !== 'undefined'
      ? Math.min(calcHeight, Math.max(MIN_CALC_HEIGHT, window.innerHeight - pos.y - 8))
      : calcHeight;

  return (
    <div
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        height: `${effectiveHeight}px`,
      }}
      className={`fixed z-40 rounded-2xl border border-surface-border bg-surface-raised shadow-2xl overflow-hidden flex flex-col select-none ${
        tab === 'graph' ? 'w-[430px]' : 'w-[390px]'
      } max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)]`}
    >
      {/* Draggable header */}
      <div
        onPointerDown={startDragWindow}
        className="flex items-center justify-between gap-2 px-3 py-2 border-b border-surface-border bg-surface/80 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5">
          <GripHorizontal className="w-3.5 h-3.5 text-slate-500" />
          <div className="inline-flex rounded-lg bg-surface p-0.5 border border-surface-border">
            <button
              type="button"
              onClick={() => setTab('calc')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                tab === 'calc'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Calculator className="w-3 h-3" />
              {t(language, 'calcTab')}
            </button>
            <button
              type="button"
              onClick={() => setTab('graph')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition ${
                tab === 'graph'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LineChart className="w-3 h-3" />
              {t(language, 'graphTab')}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAngleMode((m) => (m === 'deg' ? 'rad' : 'deg'))}
            className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border border-surface-border bg-surface text-indigo-300 hover:border-indigo-500/50 transition"
            title="Toggle Degrees / Radians"
          >
            {angleMode.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover transition"
            title="Close calculator"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {tab === 'calc' ? (
        <div className="flex-1 min-h-0 p-3 flex flex-col gap-2.5 overflow-hidden">
          {/* Display & expression input */}
          <div className="shrink-0 rounded-xl border border-surface-border bg-surface p-2.5 space-y-1">
            <input
              ref={inputRef}
              type="text"
              value={expr}
              onChange={(e) => {
                setExpr(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  evaluateCurrent();
                } else if (e.key === 'Escape') {
                  setExpr('');
                  setError(null);
                } else if (e.key === 'ArrowUp' && !expr && history.length > 0) {
                  e.preventDefault();
                  setExpr(history[0].expression);
                }
              }}
              placeholder="e.g. sin(30) + pi, or x^2 - 4 to solve f(x)=0"
              className="w-full bg-transparent text-right font-mono text-base text-slate-100 placeholder-slate-500 focus:outline-none select-text"
            />
            <div className="flex items-center justify-between gap-2 text-[11px] min-h-[18px]">
              <span className="text-rose-400 truncate">{error || ''}</span>
              {isEquationInput ? (
                <span className="font-mono text-indigo-300 shrink-0">
                  Press = to solve f(x)=0 &amp; plot
                </span>
              ) : (
                <span className="font-mono text-slate-400 shrink-0">
                  {livePreview !== null && livePreview !== expr.trim() ? `= ${livePreview}` : ''}
                </span>
              )}
            </div>
            {solvedBanner && (
              <div className="mt-1 pt-1.5 border-t border-surface-border flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-emerald-300 truncate" title={solvedBanner.rootsText}>
                  {solvedBanner.rootsText}
                </span>
                <button
                  type="button"
                  onClick={() => setTab('graph')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 shrink-0 transition"
                >
                  <LineChart className="w-3 h-3" />
                  Graph
                </button>
              </div>
            )}
          </div>

          {/* Scientific keypad */}
          <div className="shrink-0 grid grid-cols-5 gap-1.5 text-xs font-mono">
            {(
              [
                ['sin', 'sin('],
                ['cos', 'cos('],
                ['tan', 'tan('],
                ['log', 'log('],
                ['ln', 'ln('],
                ['asin', 'asin('],
                ['acos', 'acos('],
                ['atan', 'atan('],
                ['√', 'sqrt('],
                ['xʸ', '^'],
                ['(', '('],
                [')', ')'],
                ['π', 'pi'],
                ['e', 'e'],
                ['x', 'x'],
              ] as [string, string][]
            ).map(([label, tok]) => (
              <button
                key={label}
                type="button"
                onClick={() => insertToken(tok)}
                className={`py-1.5 rounded-lg border transition ${
                  label === 'x'
                    ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300 font-semibold hover:bg-indigo-500/25'
                    : 'bg-surface border-surface-border text-slate-300 hover:bg-surface-hover hover:text-white'
                }`}
                title={label === 'x' ? 'Variable x (solve f(x)=0 & plot)' : undefined}
              >
                {label}
              </button>
            ))}

            {/* Numbers & operators */}
            {['7', '8', '9'].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => insertToken(n)}
                className="py-2 rounded-lg bg-surface-hover/70 border border-surface-border text-slate-100 font-semibold hover:bg-surface-hover transition"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              onClick={() => insertToken('/')}
              className="py-2 rounded-lg bg-surface border border-surface-border text-indigo-300 font-semibold hover:bg-indigo-500/15 transition"
            >
              ÷
            </button>
            <button
              type="button"
              onClick={backspace}
              className="py-2 rounded-lg bg-surface border border-surface-border text-slate-300 hover:text-rose-300 hover:bg-rose-500/10 transition flex items-center justify-center"
              title="Backspace"
            >
              <Delete className="w-3.5 h-3.5" />
            </button>

            {['4', '5', '6'].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => insertToken(n)}
                className="py-2 rounded-lg bg-surface-hover/70 border border-surface-border text-slate-100 font-semibold hover:bg-surface-hover transition"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              onClick={() => insertToken('*')}
              className="py-2 rounded-lg bg-surface border border-surface-border text-indigo-300 font-semibold hover:bg-indigo-500/15 transition"
            >
              ×
            </button>
            <button
              type="button"
              onClick={() => {
                setExpr('');
                setError(null);
              }}
              className="py-2 rounded-lg bg-surface border border-surface-border text-rose-300 font-semibold hover:bg-rose-500/15 transition"
              title="Clear"
            >
              C
            </button>

            {['1', '2', '3'].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => insertToken(n)}
                className="py-2 rounded-lg bg-surface-hover/70 border border-surface-border text-slate-100 font-semibold hover:bg-surface-hover transition"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              onClick={() => insertToken('-')}
              className="py-2 rounded-lg bg-surface border border-surface-border text-indigo-300 font-semibold hover:bg-indigo-500/15 transition"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => insertToken('ans')}
              className="py-2 rounded-lg bg-surface border border-surface-border text-slate-300 hover:text-white hover:bg-surface-hover transition text-[11px]"
              title={`Insert last answer (${formatCalcNumber(lastAns)})`}
            >
              Ans
            </button>

            <button
              type="button"
              onClick={() => insertToken('0')}
              className="py-2 rounded-lg bg-surface-hover/70 border border-surface-border text-slate-100 font-semibold hover:bg-surface-hover transition"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => insertToken('.')}
              className="py-2 rounded-lg bg-surface-hover/70 border border-surface-border text-slate-100 font-semibold hover:bg-surface-hover transition"
            >
              .
            </button>
            <button
              type="button"
              onClick={() => insertToken('%')}
              className="py-2 rounded-lg bg-surface border border-surface-border text-slate-300 hover:bg-surface-hover transition"
            >
              %
            </button>
            <button
              type="button"
              onClick={() => insertToken('+')}
              className="py-2 rounded-lg bg-surface border border-surface-border text-indigo-300 font-semibold hover:bg-indigo-500/15 transition"
            >
              +
            </button>
            <button
              type="button"
              onClick={evaluateCurrent}
              className="py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-bold transition"
              title="Calculate (Enter)"
            >
              =
            </button>
          </div>

          {/* History + Export to Section */}
          <div className="flex-1 min-h-0 pt-1.5 border-t border-surface-border flex flex-col gap-1.5">
            <div className="shrink-0 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t(language, 'history')} ({history.length})
              </span>
              <div className="flex items-center gap-1.5">
                {history.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleExportHistory}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 transition"
                      title={`${t(language, 'saveTo')} "${targetSpaceName}"`}
                    >
                      {savedHistoryToast ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          {t(language, 'saved')}
                        </>
                      ) : (
                        <>
                          <FilePlus2 className="w-3 h-3" />
                          {t(language, 'saveTo')} {targetSpaceName}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Clear history"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {history.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic py-1">
                {t(language, 'noCalculations')}
              </p>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="group flex items-center justify-between gap-2 rounded-lg bg-surface border border-surface-border px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setExpr(h.expression)}
                      className="flex-1 min-w-0 text-left font-mono truncate"
                      title="Click to reuse expression"
                    >
                      <span className="text-slate-400">{h.expression}</span>
                      <span className="text-slate-500 mx-1">=</span>
                      <span className="text-slate-100 font-semibold">{h.result}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0 opacity-70 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => copyText(h.result, h.id)}
                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-surface-hover"
                        title="Copy result"
                      >
                        {copiedId === h.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      {canInsertIntoNote && (
                        <button
                          type="button"
                          onClick={() =>
                            onInsertIntoNote(`\n\`${h.expression} = ${h.result}\`\n`)
                          }
                          className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/30"
                          title="Insert into active note"
                        >
                          Insert
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Graph Tab */
        <div className="flex-1 min-h-0 p-3 space-y-2.5 overflow-y-auto">
          {/* Interactive Graph Canvas */}
          <div className="relative rounded-xl overflow-hidden border border-surface-border">
            <canvas
              ref={canvasRef}
              onPointerDown={startPanGraph}
              onWheel={handleGraphWheel}
              onMouseMove={handleGraphMouseMove}
              onMouseLeave={() => setHoverX(null)}
              className="w-full h-[250px] block cursor-grab active:cursor-grabbing"
            />
            {/* Zoom controls */}
            <div className="absolute top-2 right-2 flex items-center gap-1 bg-surface-raised/90 backdrop-blur-sm border border-surface-border rounded-lg p-0.5">
              <button
                type="button"
                onClick={() =>
                  setViewport((v) => ({ ...v, scale: Math.min(400, v.scale * 1.3) }))
                }
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-surface-hover"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setViewport((v) => ({ ...v, scale: Math.max(4, v.scale / 1.3) }))
                }
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-surface-hover"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewport({ cx: 0, cy: 0, scale: 32 })}
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-surface-hover"
                title="Reset view"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Hover coordinate readout */}
            {hoverX !== null && hoverReadouts.length > 0 && (
              <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center gap-2 px-2 py-1 rounded-md bg-surface-raised/90 backdrop-blur-sm border border-surface-border text-[10px] font-mono pointer-events-none">
                <span className="text-slate-400">x={hoverX.toFixed(2)}</span>
                {hoverReadouts.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1 text-slate-200">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    y={r.y}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Function inputs */}
          <div className="space-y-1.5">
            {funcs.map((fn, idx) => (
              <div
                key={fn.id}
                className="flex items-center gap-1.5 rounded-lg bg-surface border border-surface-border px-2 py-1"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: fn.color }}
                />
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  f{idx + 1}(x)=
                </span>
                <input
                  type="text"
                  value={fn.expr}
                  onChange={(e) => {
                    if (idx === 0) setPlottedRoots([]);
                    setFuncs((prev) =>
                      prev.map((f) => (f.id === fn.id ? { ...f, expr: e.target.value } : f))
                    );
                  }}
                  placeholder="e.g. sin(x), x^2 - 4, ln(x)"
                  className="flex-1 min-w-0 bg-transparent text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none select-text"
                />
                <button
                  type="button"
                  onClick={() =>
                    setFuncs((prev) =>
                      prev.map((f) => (f.id === fn.id ? { ...f, visible: !f.visible } : f))
                    )
                  }
                  className="p-1 rounded text-slate-400 hover:text-white"
                  title={fn.visible ? 'Hide curve' : 'Show curve'}
                >
                  {fn.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </button>
                {funcs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setFuncs((prev) => prev.filter((f) => f.id !== fn.id))}
                    className="p-1 rounded text-slate-500 hover:text-rose-400"
                    title="Remove function"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Graph footer actions */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            {funcs.length < GRAPH_COLORS.length ? (
              <button
                type="button"
                onClick={() =>
                  setFuncs((prev) => [
                    ...prev,
                    {
                      id: `fn_${Date.now()}`,
                      expr: '',
                      color: GRAPH_COLORS[prev.length % GRAPH_COLORS.length],
                      visible: true,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-surface border border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40 transition"
              >
                <Plus className="w-3 h-3" />
                {t(language, 'addFunc')}
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={handleSaveGraph}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 transition"
              title={`${t(language, 'saveGraphTo')} "${targetSpaceName}"`}
            >
              {savedGraphToast ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  {t(language, 'saved')}
                </>
              ) : (
                <>
                  <ImagePlus className="w-3 h-3" />
                  {t(language, 'saveGraphTo')} {targetSpaceName}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Bottom vertical resize handle (clamped so it never collapses past calculator start) */}
      <div
        onPointerDown={startResizeHeight}
        className="shrink-0 h-3 flex items-center justify-center cursor-ns-resize border-t border-surface-border/60 bg-surface/40 hover:bg-surface-hover/70 transition group"
        title="Drag to resize calculator vertically"
      >
        <div className="w-10 h-1 rounded-full bg-surface-border group-hover:bg-indigo-400 transition" />
      </div>
    </div>
  );
};
