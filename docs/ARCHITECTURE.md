# StudyHub Architecture & Developer Handoff

Quick reference for continuing development on StudyHub in a fresh session.

## Project Layout

| Path | Responsibility |
| :--- | :--- |
| `src/App.tsx` | Main 3-column workspace, sidebar navigation, dynamic categories & drag-and-drop ordering, global search (`Ctrl+K`), theme toggle (`dark` / `light` / `gray`), single-tab lock, and Google Drive auto-sync orchestration. |
| `src/types.ts` | Core TypeScript types (`Space`, `CategoryGroup`, `StudyItem`, `StudyEvent`, `StoredFile`, `AppSettings`, `DEFAULT_CATEGORIES`, `DEFAULT_SETTINGS`). |
| `src/db.ts` | Dexie v2 (IndexedDB) schema (`spaces`, `items`, `files`, `events`), `loadSettings` / `saveSettings`, seed data, and JSON export helper. |
| `src/lib/googleDrive.ts` | Google Drive v3 sync (`syncLibraryToDrive`) and restore (`restoreLibraryFromDrive`). Incremental uploads for binaries (`!driveFileId`), canvases (`updatedAt > canvasSyncedAt`), and `.md` mirrors for `note`, `link`, and `youtube` items (`updatedAt > noteSyncedAt`). Persists `categories`, `Space.order`, and `events` in `index.json`. |
| `src/lib/markdown.ts` | `renderMarkdownWithMath` (Marked GFM + KaTeX + `[[Wiki-links]]` + `%%SHINDENT%%` + DOMPurify). Preserves `|` table lines. |
| `src/lib/exportPdf.ts` | Vector PDF export via print window with light paper overrides, KaTeX styles, and full table borders. |
| `src/lib/mathEval.ts` | Zero-dependency recursive-descent scientific expression evaluator + `findRealRoots` numerical root finder (`f(x) = 0`). |
| `src/lib/i18n.ts` | UI translations (`en`, `pt`, `es`) via `t(lang, key)`. |
| `src/components/NoteEditor.tsx` | Markdown + LaTeX editor with resizable Split pane, live full-size preview in new browser tab (`Open Tab`), PDF export, and indent toggle. |
| `src/components/MediaViewer.tsx` | Viewer for PDFs (`Open in Window`), Images (`Download`, OCR), Audio (record + verbatim Gemini transcription), YouTube (YouTube IFrame Player API with live timestamp sync, instant `seekTo`, auto-title), and Links (auto-title via `/api/link/preview`, concise AI summary replacing notes & refining title, `Create Note`), with top-bar action portal and resizable Annotations panel. |
| `src/components/CalendarView.tsx` | Monthly Study Calendar (`nav === 'calendar'`) with return-to-previous section/item on close (`calendarReturnRef`), manual event CRUD, section filtering, linked syllabus files (`sourceItemId` + `StudyItem.syllabusPlanConfig`, icon-only re-sync & delete-file-with-tasks controls), and AI Syllabus Planner (`PDF`/`Image`/`TXT`/`MD` upload auto-saved to StudyHub & Drive, or existing file picker → Gemini JSON schedule → review & smart re-sync preserving completed events). |
| `src/components/CalculatorWidget.tsx` | Floating draggable, vertically resizable Scientific Calculator + multi-function Grapher (`f(x)`), auto-closing function parens, equation root solver + auto-plot, and export to active section (Markdown table / PNG). |
| `src/components/NewSpaceModal.tsx` | Create/edit Space or Subsection (category `<select>` dropdown) + in-modal delete confirmation (`move-up` vs `delete-all`). |
| `src/components/CategoryModal.tsx` | Create/edit/delete top-level categories (`Classes`, `Topics`, `Projects`, or custom) with move/delete-all choice. |
| `src/components/SettingsModal.tsx` | Language selector (`en`/`pt`/`es`), Google Drive OAuth/sync/restore/JSON backup, Gemini API key & model settings. |
| `src/components/CanvasEditor.tsx` | Stylus handwriting canvas + Gemini Vision OCR. |
| `src/components/GeminiDrawer.tsx` | Right-side AI assistant drawer (`item` / `library` / `web`). |
| `src/index.css` | Tailwind layers, CSS-variable themes (`[data-theme='dark' | 'gray' | 'light']`), and `.markdown-preview` styles including tables. |
| `server/index.js` | Express server: SPA static serving, optional password + RFC 6238 TOTP 2FA, permanent Google Drive OAuth (`/api/drive/*`), SSRF-safe web link metadata/text extractor (`/api/link/preview`), Gemini proxy (`/api/gemini`), and `/demo` rate limiter. |

## Key Design Invariants

1. **Google Drive Sync & Race-Condition Safety:**
   - On startup (`hydrateFromDriveIfConnected`), whenever permanent Drive OAuth is connected, StudyHub **always pulls the latest snapshot from Google Drive before rendering the workspace** (falling back cleanly to local IndexedDB if offline), preventing stale browsers from ever overwriting newer Drive data.
   - `runDriveSync` always merges `driveFolderId` and `lastSyncedAt` onto `settingsRef.current` (never a stale pre-await snapshot) so concurrent local edits (like category reordering) are never reverted.
   - `dirtyVersionRef` and `lastLocalChangeAtRef` prevent `pullOnFocus` from overwriting recent local edits or deletions.
   - `deleteSpace(id, 'delete-all')` and `deleteCategory(id, 'delete-all')` delete items + `db.files` blobs locally; `syncLibraryToDrive` then moves orphaned Drive `files/` and `notes/` entries to Google Drive Trash (when `studyhub_drive_restored === 'true'`).
   - Renaming a space or moving notes up (`deleteSpace(..., 'move-up')`) clears `noteSyncedAt` on affected notes so their `.md` frontmatter `section:` updates on next sync without altering `updatedAt`.

2. **Sidebar Drag-and-Drop Rules:**
   - Top-level categories can only be reordered among other top-level categories.
   - Spaces and subsections can only be reordered among exact siblings (`areSpaceSiblings`: same `parentId` and, for root spaces, same `category`) — never re-parented via drag.
   - Direction-based positioning (`srcIdx < tgtIdx ? 'after' : 'before'`) avoids adjacent-item dead zones.
   - Root file-drop handler checks `e.dataTransfer.types.includes('Files')` so internal drag-and-drop never triggers the file upload overlay.

3. **`localStorage` Keys:**
   - `studyhub_settings_v1` (or `studyhub_demo_settings_v1`): `AppSettings` (includes `language` and `categories`).
   - `studyhub_theme`: `'dark' | 'light' | 'gray'` (also applied in `index.html` pre-hydration).
   - `studyhub_sidebar_width`, `studyhub_note_split_pct`, `studyhub_annotations_width`.
   - `studyhub_calc_history_v1`, `studyhub_calc_height_v1`.
   - `studyhub_indent_paragraphs`, `studyhub_drive_restored`, `studyhub_app_token`.

4. **Dual-Repository Workflow:**
   - Private repo: `studyhub` (`oliveirarobb2/studyhub.git`) — keep local Windows launcher entries in `.gitignore` unstaged.
   - Public mirror: `studyhub-public` (`oliveirarobb2/studyhub-public.git`) — mirror feature commits cleanly via `git diff HEAD~1 HEAD --output=<patch>` + `git apply`.

## Future Improvements / Backlog

- **Render Free-Tier Cold-Start Sync Resilience:**
  - Add automatic retry with backoff in `runDriveSync` (e.g., retry after ~10–15s when `/api/drive/token` fails due to a Render cold-start timeout/502) so the sync indicator recovers automatically without requiring a manual click.
  - Optionally add a conflict/freshness check on `focus` when returning to an idle tab after editing on another device, before pushing local edits over a newer remote `index.json`.
- **Resizable Annotations & Notes Inputs (`MediaViewer.tsx`):**
  - Allow vertically resizing (e.g., drag handle / `resize-y` / expandable height) the Notes textarea and the `Add annotation...` input in the **Annotations & Notes** side panel across media items (PDFs, Audio, YouTube, Images, Links) so long notes and annotations are comfortable to read and edit.
- **Study Session Timer (Header Button next to Calendar):**
  - Add a **Study Timer** button next to the **Calendar** button in the top header (`src/App.tsx`) to time or set countdown durations for study sessions (e.g., stopwatch + custom/Pomodoro countdown, optional live time indicator in the header, and gentle completion alert).
- **Chronological Timestamp Sorting for YouTube Annotations (`MediaViewer.tsx`):**
  - Automatically sort timestamped annotations on YouTube items by video timestamp (`mm:ss` / `hh:mm:ss`, ascending) so notes added out of order stay aligned with the video timeline.
