import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Grid,
  Highlighter,
  PenTool,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';

interface CanvasEditorProps {
  initialDataUrl?: string;
  onSaveDataUrl: (dataUrl: string) => void;
  onSendToGemini: (dataUrl: string, prompt: string) => void;
}

type Tool = 'pen' | 'highlighter' | 'eraser';
type PaperStyle = 'grid' | 'lined' | 'blank';

const COLORS = ['#f8fafc', '#818cf8', '#34d399', '#fbbf24', '#f87171', '#38bdf8'];

export const CanvasEditor: React.FC<CanvasEditorProps> = ({
  initialDataUrl,
  onSaveDataUrl,
  onSendToGemini,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);

  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#f8fafc');
  const [size, setSize] = useState(3);
  const [paper, setPaper] = useState<PaperStyle>('grid');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [statusNote, setStatusNote] = useState('Stylus ready — pen pressure supported');

  const syncUndoButtons = () => {
    setCanUndo(historyRef.current.length > 1);
    setCanRedo(redoRef.current.length > 0);
  };

  const buildCompositeDataUrl = (paperStyle: PaperStyle = paper): string => {
    const canvas = canvasRef.current;
    if (!canvas) return '';
    const temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    const ctx = temp.getContext('2d');
    if (!ctx) return canvas.toDataURL('image/png');

    // Solid black background so white/light ink is always clearly visible
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(0, 0, temp.width, temp.height);

    // Draw selected paper pattern
    if (paperStyle === 'grid') {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= temp.width; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, temp.height);
        ctx.stroke();
      }
      for (let y = 0; y <= temp.height; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(temp.width, y + 0.5);
        ctx.stroke();
      }
    } else if (paperStyle === 'lined') {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      for (let y = 32; y <= temp.height; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(temp.width, y + 0.5);
        ctx.stroke();
      }
    }

    // Draw strokes on top
    ctx.drawImage(canvas, 0, 0);
    return temp.toDataURL('image/png');
  };

  const pushSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Keep internal undo/redo history transparent so paper style switches stay clean
    const rawUrl = canvas.toDataURL('image/png');
    historyRef.current.push(rawUrl);
    if (historyRef.current.length > 25) historyRef.current.shift();
    redoRef.current = [];
    syncUndoButtons();
    // Save composited PNG (with black bg + grid/lines) for Drive & previews
    onSaveDataUrl(buildCompositeDataUrl());
  };

  const drawImageToCanvas = (dataUrl: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // If the saved PNG had an opaque dark background + grid/lines baked in (for Drive previews),
      // lift the background pixels back to transparent on the live stroke layer so toggling
      // grid / lined / blank always works cleanly!
      try {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        // Quick check on first pixel: if opaque and dark, strip baked bg/grid/line pixels
        if (d[3] === 255 && d[0] < 60 && d[1] < 60 && d[2] < 60) {
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i];
            const g = d[i + 1];
            const b = d[i + 2];
            const maxC = Math.max(r, g, b);
            const spread = maxC - Math.min(r, g, b);
            // Matches #0c0c0c background and subtle gray grid/lined overlay pixels
            if (maxC <= 58 && spread <= 18) {
              d[i + 3] = 0;
            }
          }
          ctx.putImageData(imgData, 0, 0);
          // Seed undo history with the clean transparent stroke layer
          historyRef.current = [canvas.toDataURL('image/png')];
        }
      } catch {
        // ignore if canvas read is unavailable
      }
    };
    img.src = dataUrl;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(container.clientWidth, 900);
    const height = Math.max(container.clientHeight, 600);
    canvas.width = width;
    canvas.height = height;

    historyRef.current = [];
    redoRef.current = [];

    if (initialDataUrl) {
      drawImageToCanvas(initialDataUrl);
      historyRef.current.push(initialDataUrl);
    } else {
      historyRef.current.push(canvas.toDataURL('image/png'));
    }
    syncUndoButtons();
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCoords(e);
    lastPointRef.current = pt;

    if (e.pointerType === 'pen') {
      setStatusNote(`Pen detected (pressure ${Math.round((e.pressure || 0.5) * 100)}%)`);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCoords(e);
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.65;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = size * 5;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else if (tool === 'highlighter') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = size * 4.5;
      ctx.strokeStyle = color;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(1, size * (0.55 + pressure * 1.1));
      ctx.strokeStyle = color;
    }

    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();

    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    pushSnapshot();
  };

  const handleUndo = () => {
    if (historyRef.current.length <= 1) return;
    const current = historyRef.current.pop()!;
    redoRef.current.push(current);
    const prev = historyRef.current[historyRef.current.length - 1];
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onSaveDataUrl(buildCompositeDataUrl());
    };
    img.src = prev;
    syncUndoButtons();
  };

  const handleRedo = () => {
    if (redoRef.current.length === 0) return;
    const next = redoRef.current.pop()!;
    historyRef.current.push(next);
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onSaveDataUrl(buildCompositeDataUrl());
    };
    img.src = next;
    syncUndoButtons();
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pushSnapshot();
  };

  const handleDownload = () => {
    const url = buildCompositeDataUrl();
    if (!url) return;
    const link = document.createElement('a');
    link.download = 'studyhub-canvas.png';
    link.href = url;
    link.click();
  };

  const handleGeminiRead = () => {
    const url = buildCompositeDataUrl();
    if (!url) return;
    onSendToGemini(
      url,
      'Transcribe the handwritten text and equations from this canvas verbatim. Format math in LaTeX ($...$ inline, $$...$$ block). Output ONLY the transcribed content — no intro, no summary, no commentary.'
    );
  };

  const bgStyle: React.CSSProperties =
    paper === 'grid'
      ? {
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.08) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }
      : paper === 'lined'
      ? {
          backgroundImage:
            'linear-gradient(to bottom, rgba(148,163,184,0.1) 1px, transparent 1px)',
          backgroundSize: '100% 32px',
        }
      : {};

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-surface-border bg-surface-raised/60">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-surface p-0.5 border border-surface-border">
            {(
              [
                { id: 'pen', icon: PenTool, label: 'Pen' },
                { id: 'highlighter', icon: Highlighter, label: 'Mark' },
                { id: 'eraser', icon: Eraser, label: 'Erase' },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                    tool === t.id
                      ? 'bg-indigo-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 px-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c);
                  if (tool === 'eraser') setTool('pen');
                }}
                className={`w-5 h-5 rounded-full border-2 transition ${
                  color === c ? 'border-indigo-400 scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
                title={`Color ${c}`}
              />
            ))}
          </div>

          <input
            type="range"
            min={1}
            max={12}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="w-20 accent-indigo-500"
            title={`Stroke size: ${size}px`}
          />

          <button
            type="button"
            onClick={() => {
              const nextPaper: PaperStyle =
                paper === 'grid' ? 'lined' : paper === 'lined' ? 'blank' : 'grid';
              setPaper(nextPaper);
              onSaveDataUrl(buildCompositeDataUrl(nextPaper));
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-surface-hover border border-surface-border text-slate-300 hover:text-white"
            title="Cycle paper background"
          >
            <Grid className="w-3.5 h-3.5" />
            {paper}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            className="p-1.5 rounded-md bg-surface-hover border border-surface-border text-slate-300 disabled:opacity-40 hover:text-white"
            title="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            className="p-1.5 rounded-md bg-surface-hover border border-surface-border text-slate-300 disabled:opacity-40 hover:text-white"
            title="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="p-1.5 rounded-md bg-surface-hover border border-surface-border text-slate-300 hover:text-rose-400"
            title="Clear canvas"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="p-1.5 rounded-md bg-surface-hover border border-surface-border text-slate-300 hover:text-white"
            title="Download PNG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGeminiRead}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Read → LaTeX
          </button>
        </div>
      </div>

      {/* Canvas area */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 relative overflow-hidden bg-[#0c0c0c]"
        style={bgStyle}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full touch-none cursor-crosshair block"
        />
        <span className="absolute bottom-2.5 right-3 text-[11px] text-slate-500 bg-surface/80 px-2 py-0.5 rounded border border-surface-border pointer-events-none">
          {statusNote}
        </span>
      </div>
    </div>
  );
};
