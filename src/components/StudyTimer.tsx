import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { t, type AppLanguage } from '../lib/i18n';

interface StudyTimerProps {
  language: AppLanguage;
}

type TimerMode = 'countdown' | 'stopwatch';

const PRESET_MINUTES = [5, 15, 25, 45, 60];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.5);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore if Web Audio is blocked
  }
}

export const StudyTimer: React.FC<StudyTimerProps> = ({ language }) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<TimerMode>('countdown');
  const [presetMinutes, setPresetMinutes] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('studyhub_timer_minutes'));
      if (saved >= 1 && saved <= 300) return saved;
    } catch {
      // ignore
    }
    return 25;
  });
  const [customInput, setCustomInput] = useState<string>(() => String(presetMinutes));
  const [remainingSec, setRemainingSec] = useState<number>(presetMinutes * 60);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('studyhub_timer_sound') !== 'false';
    } catch {
      return true;
    }
  });

  // Wall-clock anchors so background tab throttling never drifts the timer
  const endAtMsRef = useRef<number | null>(null);
  const startAtMsRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    try {
      localStorage.setItem('studyhub_timer_sound', String(soundEnabled));
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (mode === 'countdown') {
        if (endAtMsRef.current === null) return;
        const left = Math.ceil((endAtMsRef.current - Date.now()) / 1000);
        if (left <= 0) {
          setRemainingSec(0);
          setRunning(false);
          setFinished(true);
          endAtMsRef.current = null;
          if (soundEnabledRef.current) playGentleChime();
        } else {
          setRemainingSec(left);
        }
      } else {
        if (startAtMsRef.current === null) return;
        setElapsedSec(Math.floor((Date.now() - startAtMsRef.current) / 1000));
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [running, mode]);

  const handleStartPause = () => {
    if (running) {
      setRunning(false);
      endAtMsRef.current = null;
      startAtMsRef.current = null;
      return;
    }
    setFinished(false);
    if (mode === 'countdown') {
      const baseSec = remainingSec > 0 ? remainingSec : presetMinutes * 60;
      if (remainingSec === 0) setRemainingSec(baseSec);
      endAtMsRef.current = Date.now() + baseSec * 1000;
    } else {
      startAtMsRef.current = Date.now() - elapsedSec * 1000;
    }
    setRunning(true);
  };

  const handleReset = () => {
    setRunning(false);
    setFinished(false);
    endAtMsRef.current = null;
    startAtMsRef.current = null;
    if (mode === 'countdown') {
      setRemainingSec(presetMinutes * 60);
    } else {
      setElapsedSec(0);
    }
  };

  const applyPreset = (mins: number) => {
    const clamped = Math.min(300, Math.max(1, Math.round(mins)));
    setRunning(false);
    setFinished(false);
    endAtMsRef.current = null;
    setPresetMinutes(clamped);
    setCustomInput(String(clamped));
    setRemainingSec(clamped * 60);
    try {
      localStorage.setItem('studyhub_timer_minutes', String(clamped));
    } catch {
      // ignore
    }
  };

  const switchMode = (nextMode: TimerMode) => {
    if (nextMode === mode) return;
    setRunning(false);
    setFinished(false);
    endAtMsRef.current = null;
    startAtMsRef.current = null;
    setMode(nextMode);
  };

  const displaySec = mode === 'countdown' ? remainingSec : elapsedSec;
  const isActive =
    running ||
    finished ||
    (mode === 'countdown' ? remainingSec !== presetMinutes * 60 : elapsedSec > 0);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
          finished
            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200 animate-pulse'
            : running
            ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
            : open
            ? 'bg-surface-hover border-indigo-500/40 text-white'
            : 'bg-surface border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white'
        }`}
        title={t(language, 'studyTimer')}
      >
        <Timer
          className={`w-3.5 h-3.5 ${
            finished ? 'text-emerald-400' : running ? 'text-indigo-300' : 'text-indigo-400'
          }`}
        />
        {isActive ? (
          <span className="font-mono tabular-nums">{formatClock(displaySec)}</span>
        ) : (
          <span className="hidden sm:inline">{t(language, 'timer')}</span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-surface-border bg-surface-raised shadow-2xl p-3.5 z-40 space-y-3">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                <Timer className="w-3.5 h-3.5 text-indigo-400" />
                <span>{t(language, 'studyTimer')}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-surface-hover transition"
                  title={soundEnabled ? t(language, 'timerSoundOn') : t(language, 'timerSoundOff')}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-surface-hover transition"
                  title={t(language, 'close')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-surface border border-surface-border">
              <button
                type="button"
                onClick={() => switchMode('countdown')}
                className={`py-1 rounded-md text-[11px] font-medium transition ${
                  mode === 'countdown'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t(language, 'timerCountdown')}
              </button>
              <button
                type="button"
                onClick={() => switchMode('stopwatch')}
                className={`py-1 rounded-md text-[11px] font-medium transition ${
                  mode === 'stopwatch'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t(language, 'timerStopwatch')}
              </button>
            </div>

            {/* Digital readout */}
            <div className="py-2 text-center rounded-lg bg-surface border border-surface-border">
              <div
                className={`text-3xl font-bold font-mono tabular-nums tracking-tight ${
                  finished ? 'text-emerald-400' : 'text-slate-100'
                }`}
              >
                {formatClock(displaySec)}
              </div>
              {finished && (
                <div className="mt-1 text-[11px] font-medium text-emerald-300">
                  {t(language, 'timerSessionComplete')}
                </div>
              )}
            </div>

            {/* Presets & custom minutes (countdown only) */}
            {mode === 'countdown' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1">
                  {PRESET_MINUTES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => applyPreset(m)}
                      className={`flex-1 py-1 rounded-md text-[11px] font-medium border transition ${
                        presetMinutes === m
                          ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                          : 'bg-surface border-surface-border text-slate-300 hover:border-indigo-500/40'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(customInput);
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      applyPreset(parsed);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder={t(language, 'timerCustomMinutes')}
                    className="flex-1 rounded-md bg-surface border border-surface-border px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface border border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white transition"
                  >
                    {t(language, 'timerSet')}
                  </button>
                </form>
              </div>
            )}

            {/* Controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStartPause}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition ${
                  running
                    ? 'bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30'
                    : 'bg-indigo-500 hover:bg-indigo-400 text-white'
                }`}
              >
                {running ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    {t(language, 'timerPause')}
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    {t(language, 'timerStart')}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40 transition"
                title={t(language, 'timerReset')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
