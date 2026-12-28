import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  Download,
  Globe,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { AppSettings } from '../types';
import { db, exportLibraryIndex, resetDemoData } from '../db';
import { IS_DEMO_MODE } from '../lib/demo';
import {
  LANGUAGE_LABELS,
  t,
  type AppLanguage,
} from '../lib/i18n';
import {
  checkServerDriveStatus,
  restoreLibraryFromDrive,
  syncLibraryToDrive,
  type ServerDriveStatus,
} from '../lib/googleDrive';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  onDataImported: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onSaveSettings,
  onDataImported,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [syncing, setSyncing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [serverDrive, setServerDrive] = useState<ServerDriveStatus | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      if (!IS_DEMO_MODE) {
        void checkServerDriveStatus().then(setServerDrive);
      }
    }
  }, [open, settings]);

  if (!open) return null;

  const lang: AppLanguage = draft.language || 'en';

  const handleSave = () => {
    onSaveSettings(draft);
    setStatus({ kind: 'ok', text: t(lang, 'settingsSaved') });
  };

  const handleLanguageChange = (nextLang: AppLanguage) => {
    const updated: AppSettings = { ...draft, language: nextLang };
    setDraft(updated);
    onSaveSettings(updated);
  };

  const handleSyncDrive = async () => {
    setSyncing(true);
    setStatus(null);
    setProgress('Connecting to Google Drive…');
    try {
      const { folderId, uploadedFiles, syncedNotes, removedCount } = await syncLibraryToDrive(
        draft.googleClientId,
        draft.driveFolderName || 'StudyHub',
        (msg) => setProgress(msg),
        { allowCleanup: localStorage.getItem('studyhub_drive_restored') === 'true' }
      );
      const updated: AppSettings = {
        ...draft,
        driveFolderId: folderId,
        lastSyncedAt: Date.now(),
      };
      setDraft(updated);
      onSaveSettings(updated);
      onDataImported();
      setStatus({
        kind: 'ok',
        text: `Synced ${syncedNotes} note(s), uploaded ${uploadedFiles} new file(s)${
          removedCount > 0 ? `, moved ${removedCount} deleted item(s) to Drive Trash` : ''
        }, and updated index.json.`,
      });
    } catch (err: any) {
      setStatus({ kind: 'err', text: err?.message || 'Google Drive sync failed.' });
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  };

  const handleRestoreDrive = async () => {
    setRestoring(true);
    setStatus(null);
    setProgress('Connecting to Google Drive…');
    try {
      const { spaceCount, itemCount, downloadedFiles } = await restoreLibraryFromDrive(
        draft.googleClientId,
        draft.driveFolderName || 'StudyHub',
        (msg) => setProgress(msg)
      );
      localStorage.setItem('studyhub_drive_restored', 'true');
      onDataImported();
      setStatus({
        kind: 'ok',
        text: `Restored ${spaceCount} spaces, ${itemCount} items, and ${downloadedFiles} file(s) from Google Drive.`,
      });
    } catch (err: any) {
      setStatus({ kind: 'err', text: err?.message || 'Restore from Google Drive failed.' });
    } finally {
      setRestoring(false);
      setProgress(null);
    }
  };

  const handleExportJson = async () => {
    const data = await exportLibraryIndex();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyhub-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ kind: 'ok', text: 'Exported StudyHub JSON backup.' });
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (Array.isArray(data.spaces)) {
        await db.spaces.bulkPut(data.spaces);
      }
      if (Array.isArray(data.items)) {
        await db.items.bulkPut(data.items);
      }
      onDataImported();
      setStatus({ kind: 'ok', text: 'Backup imported successfully.' });
    } catch {
      setStatus({ kind: 'err', text: 'Invalid backup JSON file.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl border border-surface-border bg-surface-raised shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
          <h2 className="text-base font-semibold text-slate-100">
            {IS_DEMO_MODE ? t(lang, 'demoSettingsTitle') : t(lang, 'settingsTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Language section */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-100">{t(lang, 'language')}</h3>
            </div>
            <p className="text-xs text-slate-400">{t(lang, 'languageDesc')}</p>
            <div className="grid grid-cols-3 gap-2">
              {(['en', 'pt', 'es'] as AppLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLanguageChange(code)}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition ${
                    lang === code
                      ? 'bg-indigo-500 border-indigo-500 text-white shadow-sm'
                      : 'bg-surface border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40'
                  }`}
                >
                  {LANGUAGE_LABELS[code]}
                </button>
              ))}
            </div>
          </section>

          <hr className="border-surface-border" />
          {IS_DEMO_MODE ? (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Interactive Demo Sandbox
                </h3>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                This demo runs <strong>100% inside your browser</strong> using an isolated local
                database. It has zero connection to any server, Google Drive, or private data.
                Want full <strong>Google Drive sync</strong>, password &amp; 2FA? Visit the{' '}
                <a
                  href="https://github.com/oliveirarobb2/studyhub-public"
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-300 underline underline-offset-2 hover:text-indigo-200"
                >
                  GitHub repository
                </a>{' '}
                for step-by-step instructions to build and deploy your own free copy.
              </p>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm('Reset demo workspace back to the default sample notes?')) return;
                  await resetDemoData();
                  onDataImported();
                  setStatus({ kind: 'ok', text: 'Demo workspace reset to default samples.' });
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-200 border border-amber-500/35 hover:bg-amber-500/25 transition"
              >
                Reset Demo Data
              </button>
            </section>
          ) : (
            /* Google Drive section */
            <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Google Drive (replaces Supabase)
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Your notes, spaces, and annotations live locally in IndexedDB for instant offline
              speed, and sync to a clean <code className="text-slate-200">StudyHub/</code> folder
              in your own Google Drive via the <code className="text-slate-200">drive.file</code>{' '}
              scope.
            </p>
            {serverDrive?.configured && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-emerald-100">
                  {serverDrive.connected ? (
                    <span>
                      <strong>Permanent Drive active</strong> — syncing silently with zero popups
                      {serverDrive.hasEnvRefreshToken ? ' (env token).' : ' (local token).'}
                    </span>
                  ) : (
                    <span>
                      Server OAuth configured. Connect once for{' '}
                      <strong>permanent auto-sync</strong> across sessions.
                    </span>
                  )}
                </div>
                <a
                  href="/api/drive/auth"
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition"
                >
                  {serverDrive.connected ? 'Reconnect' : 'Connect Permanently'}
                </a>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-slate-400">
                  Google OAuth Client ID
                </label>
                <input
                  type="text"
                  value={draft.googleClientId}
                  onChange={(e) => setDraft({ ...draft, googleClientId: e.target.value })}
                  placeholder="xxxx.apps.googleusercontent.com"
                  className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-slate-400">
                  Drive Folder Name
                </label>
                <input
                  type="text"
                  value={draft.driveFolderName}
                  onChange={(e) => setDraft({ ...draft, driveFolderName: e.target.value })}
                  placeholder="StudyHub"
                  className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleSyncDrive}
                disabled={syncing || restoring}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {t(lang, 'syncToDrive')}
              </button>
              <button
                type="button"
                onClick={handleRestoreDrive}
                disabled={syncing || restoring}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-500/20 text-sky-200 border border-sky-500/40 hover:bg-sky-500/30 disabled:opacity-50"
                title="Download spaces, notes, PDFs, photos & audio from Google Drive"
              >
                {restoring ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudDownload className="w-3.5 h-3.5" />
                )}
                {t(lang, 'restoreFromDrive')}
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-surface-hover border border-surface-border text-slate-200 hover:text-white"
              >
                <Download className="w-3.5 h-3.5" />
                {t(lang, 'exportJson')}
              </button>
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-surface-hover border border-surface-border text-slate-200 hover:text-white"
              >
                <Upload className="w-3.5 h-3.5" />
                {t(lang, 'importJson')}
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportJson(f);
                  e.target.value = '';
                }}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={draft.autoSync}
                onChange={(e) => setDraft({ ...draft, autoSync: e.target.checked })}
                className="accent-emerald-500 rounded"
              />
              Auto-sync changes to Google Drive (quietly, 10s after edits while connected)
            </label>

            {progress && (
              <p className="text-[11px] text-indigo-300 flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                {progress}
              </p>
            )}

            {draft.lastSyncedAt && (
              <p className="text-[11px] text-slate-500">
                Last synced: {new Date(draft.lastSyncedAt).toLocaleString()}
              </p>
            )}
          </section>
          )}

          <hr className="border-surface-border" />

          {/* Gemini section */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-100">Gemini API</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {IS_DEMO_MODE ? (
                <>
                  Without a key, StudyHub uses <strong>simulated demo replies</strong>. Want to test
                  real chat, OCR, or audio transcription? Paste your own free key from{' '}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-300 underline"
                  >
                    Google AI Studio
                  </a>{' '}
                  — calls go <strong>directly from your browser to Google</strong> and never touch
                  our server.
                </>
              ) : (
                <>
                  On Render, set <code className="text-slate-200">GEMINI_API_KEY</code> as an
                  environment variable so the key stays on your Node server. For local testing, you
                  can also paste a key below.
                </>
              )}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-slate-400">
                  API Key (optional override)
                </label>
                <input
                  type="password"
                  value={draft.geminiApiKey}
                  onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-slate-400">
                  Model
                </label>
                <select
                  value={draft.geminiModel}
                  onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                  className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (recommended)</option>
                  <option value="gemini-2.5-pro">gemini-2.5-pro (deep reasoning)</option>
                </select>
              </div>
            </div>
          </section>

          {status && (
            <div
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs border ${
                status.kind === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              }`}
            >
              {status.kind === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {status.text}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-surface-border bg-surface/50">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-surface-hover"
          >
            {t(lang, 'close')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white"
          >
            {t(lang, 'saveSettings')}
          </button>
        </div>
      </div>
    </div>
  );
};
