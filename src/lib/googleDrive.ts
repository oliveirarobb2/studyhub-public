import type { StudyItem, Space, StoredFile, StudyEvent, CategoryGroup } from '../types';
import { db, loadSettings, saveSettings } from '../db';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

let cachedToken: string | null = null;
let cachedTokenExpiry = 0;
let serverDriveConnected = false;

export interface ServerDriveStatus {
  configured: boolean;
  connected: boolean;
  hasEnvRefreshToken: boolean;
  clientId?: string;
}

function getAuthHeaders(): Record<string, string> {
  try {
    const t = localStorage.getItem('studyhub_app_token');
    return t ? { 'x-app-token': t } : {};
  } catch {
    return {};
  }
}

export async function checkServerDriveStatus(): Promise<ServerDriveStatus> {
  try {
    const res = await fetch('/api/drive/status', { headers: getAuthHeaders() });
    if (!res.ok) return { configured: false, connected: false, hasEnvRefreshToken: false };
    const data = (await res.json()) as ServerDriveStatus;
    serverDriveConnected = Boolean(data.connected);
    return data;
  } catch {
    return { configured: false, connected: false, hasEnvRefreshToken: false };
  }
}

async function tryGetServerAccessToken(): Promise<string | null> {
  try {
    const res = await fetch('/api/drive/token', { headers: getAuthHeaders() });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.access_token) {
      cachedToken = data.access_token;
      cachedTokenExpiry = Date.now() + 50 * 60 * 1000;
      serverDriveConnected = true;
      return data.access_token as string;
    }
    return null;
  } catch {
    return null;
  }
}

/** Returns true when Drive can sync silently (live token OR permanent server OAuth). */
export function hasActiveDriveToken(): boolean {
  return Boolean(cachedToken) || serverDriveConnected;
}

/** Returns true when server-side permanent OAuth is connected. */
export function isServerDriveConnected(): boolean {
  return serverDriveConnected;
}

function loadGisScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load Google Identity script.'))
      );
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity script.'));
    document.head.appendChild(script);
  });
}

export async function requestDriveAccessToken(
  clientId: string,
  options?: { silent?: boolean }
): Promise<string> {
  // 1. Prefer permanent server-side refresh token (zero popups ever!)
  const serverToken = await tryGetServerAccessToken();
  if (serverToken) return serverToken;

  // 2. Reuse a still-valid cached token without opening any popup
  if (cachedToken && Date.now() < cachedTokenExpiry) {
    return cachedToken;
  }

  // 3. Never open an interactive OAuth popup during background auto-sync
  //    (e.g. if Render is temporarily redeploying or cold-starting)
  if (options?.silent || serverDriveConnected) {
    throw new Error(
      'Google Drive server token temporarily unavailable. Will retry automatically.'
    );
  }

  // 4. Fallback to browser-only Google Identity Services popup (interactive only)
  if (!clientId.trim()) {
    throw new Error('Add your Google OAuth Client ID in Settings → Google Drive first.');
  }
  await loadGisScript();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google sign-in was cancelled.'));
          return;
        }
        cachedToken = resp.access_token;
        cachedTokenExpiry = Date.now() + 50 * 60 * 1000;
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken({ prompt: cachedToken ? '' : 'consent' });
  });
}

async function driveFetch(token: string, url: string, options: RequestInit = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    cachedToken = null;
    cachedTokenExpiry = 0;
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Drive API error (${res.status}): ${text}`);
  }
  return res.json();
}

export async function ensureFolder(
  token: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const parentClause = parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`;
  const q = encodeURIComponent(
    `name='${folderName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder'${parentClause} and trashed=false`
  );
  const search = await driveFetch(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
  );
  if (search.files?.length > 0) {
    return search.files[0].id as string;
  }
  const metadata: Record<string, unknown> = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) metadata.parents = [parentId];

  const created = await driveFetch(token, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  return created.id as string;
}

async function upsertJsonFile(
  token: string,
  folderId: string,
  fileName: string,
  data: unknown
): Promise<string> {
  const q = encodeURIComponent(
    `name='${fileName.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`
  );
  const search = await driveFetch(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
  );
  const existingId = search.files?.[0]?.id as string | undefined;

  const boundary = 'studyhub_boundary_' + Date.now();
  const metadata = existingId
    ? { name: fileName }
    : { name: fileName, parents: [folderId], mimeType: 'application/json' };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(data, null, 2)}\r\n` +
    `--${boundary}--`;

  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`Failed uploading ${fileName}: ${await res.text()}`);
  }
  const result = await res.json();
  return result.id as string;
}

async function uploadBinaryFile(
  token: string,
  folderId: string,
  fileName: string,
  blob: Blob,
  mimeType: string,
  knownFileId?: string
): Promise<string> {
  const metadata = knownFileId
    ? { name: fileName }
    : {
        name: fileName,
        parents: [folderId],
        mimeType: mimeType || blob.type || 'application/octet-stream',
      };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', blob, fileName);

  const url = knownFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(knownFileId)}?uploadType=multipart&fields=id`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';

  const res = await fetch(url, {
    method: knownFileId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  // Self-heal: if a cached fileId was trashed/deleted in Drive (404), create a fresh one
  if (res.status === 404 && knownFileId) {
    return uploadBinaryFile(token, folderId, fileName, blob, mimeType, undefined);
  }

  if (!res.ok) {
    throw new Error(`Failed uploading ${fileName}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.id as string;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Failed converting blob to data URL'));
    reader.onerror = () => reject(new Error('Failed converting blob to data URL'));
    reader.readAsDataURL(blob);
  });
}

async function downloadDriveFile(token: string, fileId: string): Promise<Blob> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Failed downloading file (${res.status}).`);
  }
  return res.blob();
}

async function upsertTextFile(
  token: string,
  folderId: string,
  fileName: string,
  content: string,
  mimeType = 'text/markdown',
  knownFileId?: string
): Promise<string> {
  let existingId = knownFileId;
  if (!existingId) {
    const q = encodeURIComponent(
      `name='${fileName.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`
    );
    const search = await driveFetch(
      token,
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
    );
    existingId = search.files?.[0]?.id as string | undefined;
  }

  const boundary = 'studyhub_text_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const metadata = existingId
    ? { name: fileName }
    : { name: fileName, parents: [folderId], mimeType };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  // Self-heal: if a cached fileId was trashed/deleted in Drive (404), recreate it cleanly
  if (res.status === 404 && knownFileId) {
    return upsertTextFile(token, folderId, fileName, content, mimeType, undefined);
  }

  if (!res.ok) {
    throw new Error(`Failed uploading ${fileName}: ${await res.text()}`);
  }
  const result = await res.json();
  return result.id as string;
}

async function listFolderFiles(
  token: string,
  folderId: string
): Promise<{ id: string; name: string }[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const data = await driveFetch(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=files(id,name)`
  );
  return Array.isArray(data.files) ? data.files : [];
}

async function trashDriveFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (!res.ok) {
    throw new Error(`Failed trashing file ${fileId}: ${await res.text()}`);
  }
}

/**
 * Full backup sync to Google Drive:
 *  - Ensures `<folderName>/`, `<folderName>/files/`, and `<folderName>/notes/`
 *  - Uploads any new PDF, image, or audio blobs into `files/`
 *  - Mirrors every Note as a readable `.md` file inside `notes/`
 *  - Moves Drive files/notes that were deleted locally to Drive Trash
 *  - Writes updated `index.json` manifest with all spaces, notes, annotations & Drive IDs
 */
export async function syncLibraryToDrive(
  clientId: string,
  folderName: string,
  onProgress?: (msg: string) => void,
  options?: { allowCleanup?: boolean; silent?: boolean }
): Promise<{
  folderId: string;
  fileId: string;
  itemCount: number;
  uploadedFiles: number;
  syncedNotes: number;
  removedCount: number;
}> {
  const allowCleanup = options?.allowCleanup !== false;
  const token = await requestDriveAccessToken(clientId, { silent: options?.silent });
  onProgress?.('Preparing StudyHub folders in Google Drive…');
  const folderId = await ensureFolder(token, folderName);
  const [filesFolderId, notesFolderId] = await Promise.all([
    ensureFolder(token, 'files', folderId),
    ensureFolder(token, 'notes', folderId),
  ]);

  const [spaces, items, events] = await Promise.all([
    db.spaces.toArray(),
    db.items.toArray(),
    db.events.toArray(),
  ]);

  // Safety guard: never allow an UNRESTORED fresh client to wipe Drive
  if (!allowCleanup && items.length === 0 && spaces.length === 0) {
    throw new Error(
      'Sync aborted for safety: your local library is empty. Click "Restore from Drive" first so Drive files are not trashed.'
    );
  }

  const spaceName = (id: string) =>
    id === 'sketch' ? 'Sketch' : spaces.find((s) => s.id === id)?.name || 'General';

  let uploadedFiles = 0;
  let syncedNotes = 0;
  const updatedItems: StudyItem[] = [];

  for (const item of items) {
    let nextItem: StudyItem = { ...item };

    // 1. Upload binary attachments (PDF, image, audio) to files/
    if (item.blobKey && !item.driveFileId) {
      const stored = await db.files.get(item.blobKey);
      if (stored?.blob) {
        uploadedFiles += 1;
        const safeName = `${item.id}_${(item.fileName || stored.name || 'file').replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        )}`;
        onProgress?.(`Uploading ${item.fileName || stored.name}…`);
        const driveId = await uploadBinaryFile(
          token,
          filesFolderId,
          safeName,
          stored.blob,
          item.mimeType || stored.mimeType
        );
        nextItem.driveFileId = driveId;
        await db.items.update(item.id, { driveFileId: driveId });
      }
    }

    // 1.5. Upload/update Canvas drawings as real .png files in files/ (keeps index.json small!)
    let manifestItem: StudyItem = nextItem;
    if (item.type === 'canvas' && item.content && item.content.startsWith('data:image/')) {
      const needsCanvasUpload =
        !item.driveFileId || !item.canvasSyncedAt || item.updatedAt > item.canvasSyncedAt;
      if (needsCanvasUpload) {
        const pngBlob = dataUrlToBlob(item.content);
        if (pngBlob) {
          uploadedFiles += 1;
          const safeTitle = (item.title || 'Canvas')
            .replace(/[^a-zA-Z0-9._-]+/g, '_')
            .slice(0, 60);
          const safeName = `${item.id}_${safeTitle || 'Canvas'}.png`;
          onProgress?.(`Uploading canvas "${item.title}"…`);
          const driveId = await uploadBinaryFile(
            token,
            filesFolderId,
            safeName,
            pngBlob,
            'image/png',
            item.driveFileId
          );
          nextItem.driveFileId = driveId;
          nextItem.canvasSyncedAt = item.updatedAt;
          await db.items.update(item.id, {
            driveFileId: driveId,
            canvasSyncedAt: item.updatedAt,
          });
        }
      }
      // Keep index.json lightweight by stripping the inline PNG once stored in files/
      if (nextItem.driveFileId) {
        manifestItem = { ...nextItem, content: '' };
      }
    }
    if (item.type === 'note' || item.type === 'link' || item.type === 'youtube') {
      const needsNoteUpload =
        !item.noteDriveFileId || !item.noteSyncedAt || item.updatedAt > item.noteSyncedAt;
      if (needsNoteUpload) {
        syncedNotes += 1;
        const safeTitle = (item.title || 'Untitled Note')
          .replace(/[<>:"/\\|?*]+/g, '')
          .trim()
          .slice(0, 80);
        const mdFileName = `${safeTitle || 'Note'}.md`;

        const frontmatter = [
          `---`,
          `title: "${(item.title || '').replace(/"/g, '\\"')}"`,
          ...(item.type !== 'note' ? [`type: "${item.type}"`] : []),
          `section: "${spaceName(item.spaceId)}"`,
          ...(item.url ? [`url: "${item.url.replace(/"/g, '\\"')}"`] : []),
          `updated: "${new Date(item.updatedAt).toISOString()}"`,
          `---`,
        ];

        const bodyParts: string[] = [];
        if (item.type !== 'note' && item.url) {
          bodyParts.push(`Source: ${item.url}`);
        }
        if (item.content?.trim()) {
          bodyParts.push(item.content.trim());
        }
        if (item.type !== 'note' && item.annotations.length > 0) {
          const annLines = item.annotations.map((a) => {
            if (typeof a.timestamp === 'number') {
              const mins = String(Math.floor(a.timestamp / 60)).padStart(2, '0');
              const secs = String(Math.floor(a.timestamp % 60)).padStart(2, '0');
              return `- [${mins}:${secs}] ${a.text}`;
            }
            return `- ${a.text}`;
          });
          bodyParts.push(`## Annotations\n\n${annLines.join('\n')}`);
        }

        const mdContent = `${frontmatter.join('\n')}\n\n${
          item.type === 'note' ? item.content || '' : bodyParts.join('\n\n')
        }`;

        onProgress?.(`Syncing "${item.title}"…`);
        const noteDriveId = await upsertTextFile(
          token,
          notesFolderId,
          mdFileName,
          mdContent,
          'text/markdown',
          item.noteDriveFileId
        );
        nextItem.noteDriveFileId = noteDriveId;
        nextItem.noteSyncedAt = item.updatedAt;
        await db.items.update(item.id, {
          noteDriveFileId: noteDriveId,
          noteSyncedAt: item.updatedAt,
        });
      }
    }

    updatedItems.push(manifestItem);
  }

  // 3. Remove (move to Trash) any orphaned files/notes in Drive that were deleted locally
  let removedCount = 0;
  if (allowCleanup) {
    onProgress?.('Cleaning up deleted items in Google Drive…');
    const activeBinaryIds = new Set(
      updatedItems.map((i) => i.driveFileId).filter((id): id is string => Boolean(id))
    );
    const activeNoteIds = new Set(
      updatedItems.map((i) => i.noteDriveFileId).filter((id): id is string => Boolean(id))
    );

    const [driveBinaries, driveNotes] = await Promise.all([
      listFolderFiles(token, filesFolderId),
      listFolderFiles(token, notesFolderId),
    ]);

    for (const f of driveBinaries) {
      if (!activeBinaryIds.has(f.id)) {
        await trashDriveFile(token, f.id);
        removedCount += 1;
      }
    }
    for (const f of driveNotes) {
      if (!activeNoteIds.has(f.id)) {
        await trashDriveFile(token, f.id);
        removedCount += 1;
      }
    }
  }

  onProgress?.('Updating index.json manifest…');
  const currentSettings = loadSettings();
  const fileId = await upsertJsonFile(token, folderId, 'index.json', {
    version: 2,
    syncedAt: new Date().toISOString(),
    spaces,
    items: updatedItems,
    events,
    ...(currentSettings.categories ? { categories: currentSettings.categories } : {}),
    ...(currentSettings.graphDomainOrder
      ? { graphDomainOrder: currentSettings.graphDomainOrder }
      : {}),
    ...(currentSettings.graphSubtopicOrder
      ? { graphSubtopicOrder: currentSettings.graphSubtopicOrder }
      : {}),
    ...(currentSettings.graphPathOrder
      ? { graphPathOrder: currentSettings.graphPathOrder }
      : {}),
  });

  return {
    folderId,
    fileId,
    itemCount: updatedItems.length,
    uploadedFiles,
    syncedNotes,
    removedCount,
  };
}

/**
 * Restores spaces, notes, annotations, AND binary PDFs/images/audios
 * from `<folderName>/index.json` and `<folderName>/files/` into IndexedDB.
 */
export async function restoreLibraryFromDrive(
  clientId: string,
  folderName: string,
  onProgress?: (msg: string) => void,
  shouldAbort?: () => boolean
): Promise<{ spaceCount: number; itemCount: number; downloadedFiles: number; aborted?: boolean }> {
  const token = await requestDriveAccessToken(clientId);
  onProgress?.('Locating StudyHub folder in Google Drive…');
  const folderId = await ensureFolder(token, folderName);

  const q = encodeURIComponent(
    `name='index.json' and '${folderId}' in parents and trashed=false`
  );
  const search = await driveFetch(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
  );
  const indexId = search.files?.[0]?.id as string | undefined;
  if (!indexId) {
    throw new Error(`No index.json found inside "${folderName}" in Google Drive.`);
  }

  onProgress?.('Downloading index.json…');
  const indexBlob = await downloadDriveFile(token, indexId);
  const payload = JSON.parse(await indexBlob.text()) as {
    spaces?: Space[];
    items?: StudyItem[];
    events?: StudyEvent[];
    categories?: CategoryGroup[];
    graphDomainOrder?: string[];
    graphSubtopicOrder?: Record<string, string[]>;
    graphPathOrder?: Record<string, string[]>;
  };

  // Race-condition guard: if the user created/edited/deleted anything while Drive was downloading,
  // discard this stale snapshot instead of undoing their action!
  if (shouldAbort?.()) {
    return { spaceCount: 0, itemCount: 0, downloadedFiles: 0, aborted: true };
  }

  if (
    (Array.isArray(payload.categories) && payload.categories.length > 0) ||
    Array.isArray(payload.graphDomainOrder) ||
    (payload.graphSubtopicOrder && typeof payload.graphSubtopicOrder === 'object') ||
    (payload.graphPathOrder && typeof payload.graphPathOrder === 'object')
  ) {
    const cur = loadSettings();
    saveSettings({
      ...cur,
      ...(Array.isArray(payload.categories) && payload.categories.length > 0
        ? { categories: payload.categories }
        : {}),
      ...(Array.isArray(payload.graphDomainOrder)
        ? { graphDomainOrder: payload.graphDomainOrder }
        : {}),
      ...(payload.graphSubtopicOrder && typeof payload.graphSubtopicOrder === 'object'
        ? { graphSubtopicOrder: payload.graphSubtopicOrder }
        : {}),
      ...(payload.graphPathOrder && typeof payload.graphPathOrder === 'object'
        ? { graphPathOrder: payload.graphPathOrder }
        : {}),
    });
  }

  const spaces = Array.isArray(payload.spaces) ? payload.spaces : [];
  const items = Array.isArray(payload.items) ? payload.items : [];
  const events = Array.isArray(payload.events) ? payload.events : null;

  // Mirror Drive's exact spaces, items & events lists into IndexedDB so deletions
  // on another device are also removed here (instead of staying forever with bulkPut).
  await db.transaction('rw', db.spaces, db.items, db.files, db.events, async () => {
    const driveSpaceIds = new Set(spaces.map((s) => s.id));
    const localSpaces = await db.spaces.toArray();
    const staleSpaceIds = localSpaces
      .filter((s) => !driveSpaceIds.has(s.id))
      .map((s) => s.id);
    if (staleSpaceIds.length > 0) {
      await db.spaces.bulkDelete(staleSpaceIds);
    }
    if (spaces.length > 0) {
      await db.spaces.bulkPut(spaces);
    }

    const driveItemIds = new Set(items.map((i) => i.id));
    const localItems = await db.items.toArray();
    const staleItems = localItems.filter((i) => !driveItemIds.has(i.id));
    if (staleItems.length > 0) {
      await db.items.bulkDelete(staleItems.map((i) => i.id));
      const staleBlobKeys = staleItems
        .map((i) => i.blobKey)
        .filter((k): k is string => Boolean(k));
      if (staleBlobKeys.length > 0) {
        await db.files.bulkDelete(staleBlobKeys);
      }
    }
    if (items.length > 0) {
      // Preserve locally cached Canvas PNGs when Drive manifest stores them stripped in files/
      const localById = new Map(localItems.map((l) => [l.id, l]));
      const mergedItems = items.map((remote) => {
        if (remote.type === 'canvas' && !remote.content) {
          const local = localById.get(remote.id);
          if (local?.content && local.content.startsWith('data:image/') && local.canvasSyncedAt === remote.canvasSyncedAt) {
            return { ...remote, content: local.content };
          }
        }
        return remote;
      });
      await db.items.bulkPut(mergedItems);
    }

    if (events !== null) {
      const driveEventIds = new Set(events.map((e) => e.id));
      const localEvents = await db.events.toArray();
      const staleEventIds = localEvents
        .filter((e) => !driveEventIds.has(e.id))
        .map((e) => e.id);
      if (staleEventIds.length > 0) {
        await db.events.bulkDelete(staleEventIds);
      }
      if (events.length > 0) {
        await db.events.bulkPut(events);
      }
    }
  });

  let downloadedFiles = 0;
  for (const item of items) {
    if (item.driveFileId && item.type === 'canvas' && !item.content) {
      const local = await db.items.get(item.id);
      if (local?.content && local.content.startsWith('data:image/') && local.updatedAt >= item.updatedAt) {
        continue;
      }
      downloadedFiles += 1;
      onProgress?.(`Downloading canvas "${item.title}"…`);
      const blob = await downloadDriveFile(token, item.driveFileId);
      const dataUrl = await blobToDataUrl(blob);
      await db.items.update(item.id, { content: dataUrl });
      continue;
    }
    if (item.driveFileId && item.blobKey) {
      const exists = await db.files.get(item.blobKey);
      if (exists?.blob) continue;
      downloadedFiles += 1;
      onProgress?.(`Downloading ${item.fileName || item.title}…`);
      const blob = await downloadDriveFile(token, item.driveFileId);
      const rec: StoredFile = {
        id: item.blobKey,
        blob,
        name: item.fileName || item.title,
        mimeType: item.mimeType || blob.type || 'application/octet-stream',
        updatedAt: Date.now(),
      };
      await db.files.put(rec);
    }
  }

  return {
    spaceCount: spaces.length,
    itemCount: items.length,
    downloadedFiles,
  };
}
