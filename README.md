# StudyHub

🌐 **English** | [Português (BR)](README.pt-BR.md) | [Español](README.es.md)

**Your single source of truth for studying.**

StudyHub is a self-hosted, distraction-free study workspace that brings together your **Markdown + LaTeX notes**, **handwriting canvases**, **PDFs**, **audio recordings**, **YouTube lectures**, **whiteboard photos**, and **web links** — backed by **your own Google Drive** and assisted by **Gemini**.

> **Note:** This repository is a **download-and-deploy release**. Feel free to download, fork, or clone it to host your own private instance — direct edits/pull requests are not accepted on this repo.

---

## Screenshots

| Workspace & Resizable Sidebar | Nested Subsections & Breadcrumbs |
| :---: | :---: |
| ![Workspace](docs/screenshots/workspace.png) | ![Subsections](docs/screenshots/subsections.png) |

| Note & LaTeX Split Editor | Gemini Assistant Drawer |
| :---: | :---: |
| ![LaTeX Editor](docs/screenshots/latex-editor.png) | ![Gemini Drawer](docs/screenshots/gemini-assistant.png) |

| YouTube Player + Timestamp Notes | Audio Player + Verbatim Transcription |
| :---: | :---: |
| ![YouTube](docs/screenshots/youtube-notes.png) | ![Audio Transcription](docs/screenshots/audio-transcription.png) |

---

## Key Features

- **Structured & Customizable Organization:**
  - Create, rename, recolor, re-icon, and delete top-level categories (**Classes**, **Topics**, **Projects**, or custom categories) with unlimited nested **Subsections** (`parentId`), clickable breadcrumbs, rolled-up item counts, **Pinned**, and **Sketch** (for unassigned items).
  - **Drag-and-drop reordering** for top-level categories and sibling sections/subsections (strictly within their parent/root), with custom order (`order`) persisted locally and synced to Google Drive.
  - **Safe section/subsection deletion:** choose between deleting only the section (moving files up to the parent section or Sketch) or deleting the section along with all nested subsections, items, and Drive files.
  - **Global Search (`Ctrl+K`):** searches across both **Sections** (accent-insensitive, click to jump straight in) and all study items.
- **Notes + Live LaTeX:**
  - Resizable split Write/Preview Markdown editor with **KaTeX** inline (`$...$`) and block (`$$...$$`) equations, GFM **tables with full grid borders**, math snippet toolbar, clickable `[[Wiki-links]]`, first-line paragraph indentation + `Tab` / `Shift+Tab`.
  - **Open Tab:** opens a live-updating, full-size preview of the note in a separate browser tab (follows edits and theme changes in real time).
  - **Vector PDF export** preserving equations, paragraph indents, and table borders.
- **Interactive Knowledge Graph & Dual-Address Organization (Themes, Depth & Cross-Section Links):**
  - Accessible via the graph icon between Search and Calendar (closing returns to your exact open section/file), with **Concepts & Depth** (organic 2–4 level topic paths with **Foundations / Intermediate / Advanced** depth coverage) and **Sections & Bridges** modes.
  - **Dual-Address Sidebar (`Sections` | `Graph`):** toggle at the top of the left sidebar between your manual Sections tree and the Graph thematic tree (collapsed by default, sibling-only drag-and-drop reordering at every level synced to Drive, alphabetical defaults for new branches, breadcrumbs, and interactive subtopic cards) — every item keeps both addresses independently.
  - **Incremental, token-efficient AI mapping:** analyzes only new/edited items using compact digests + your existing paths/concepts vocabulary, saving `aiContext` directly on each item and syncing automatically via Google Drive `index.json`.
  - Connects related files across completely different sections via shared AI concepts, tags, `[[Wiki-links]]`, and local keyword overlap — plus on-demand **AI prerequisite & deepening suggestions** with 1-click **`+ Note in Sketch`** (pre-mapped) or subsection creation.
- **Study Calendar & AI Syllabus Planner:**
  - Monthly study calendar accessible right next to the search bar (closing it returns directly to your previously open section/file) with manual event creation/editing (`Study`, `Exam`, `Assignment`, `Review`), completion tracking, section filters, and Google Drive sync.
  - **AI Plan from Syllabus (Linked Files & Smart Re-Sync):** upload a new syllabus (`PDF`, `Image`, `.txt`, `.md`) — automatically saved in your section and synced to Google Drive — or pick an existing StudyHub file. Every generated event links back to its source file (`sourceItemId`); if you later edit or replace the syllabus file, StudyHub highlights it and lets Gemini update pending sessions while preserving already-completed tasks — or delete the file and all its linked tasks in one click.
  - **Study Session Timer:** header timer right next to Calendar with **Countdown** (quick `5/15/25/45/60m` presets + custom minutes) and **Stopwatch** modes, live header readout, and optional gentle completion chime.
- **Floating Scientific Calculator & Function Grapher:**
  - Draggable, vertically resizable floating window with `DEG`/`RAD` toggle, auto-closing function parentheses, and clickable history.
  - **Equation Root Solver (`f(x) = 0`):** type any expression with `x` (e.g. `x^2 - 4`, `cos(x)`, `2x + 1 = 5`) to compute real roots and automatically plot the curve with highlighted root markers on the **Graph** tab.
  - **Interactive Grapher:** plots up to 5 simultaneous `f(x)` curves with drag-to-pan, scroll-to-zoom, and hover `(x, y)` coordinates.
  - **Save to Section:** one-click export of the full calculation history as a Markdown table note, or the plotted graph as a PNG image, directly into the active section.
- **Handwriting Canvas:** Pressure-sensitive stylus canvas (pen, highlighter, eraser, colors, size, undo/redo) with **grid / lined / blank** paper backgrounds. Saves composited dark-background PNGs to Google Drive and converts handwriting to LaTeX via Gemini Vision.
- **PDF, Audio, YouTube, Photos & Links:**
  - Drag-and-drop upload for PDFs, audio (`.mp3`, `.wav`, `.ogg`, `.opus`, `.oga`, `.m4a`, `.aac`, `.flac`, `.wma`, `.webm`), images, and `.md`/`.txt` notes, plus a **horizontally & vertically resizable Annotations & Notes panel** on all media views.
  - **PDFs:** embedded viewer with page-numbered annotations (`p.12`), **Open in Window** for distraction-free reading in a separate window, and native Gemini PDF reading.
  - **Audio:** live mic recorder, upload, playback with clickable timestamp annotations, and one-click **verbatim transcription** straight into the searchable **Transcription** box.
  - **YouTube:** embedded YouTube IFrame Player with **live timestamp tracking** (auto-follows playback/pause), instant `seekTo` jumps, automatic video title fill, and **chronologically sorted** clickable `mm:ss` annotations (mirrored as `.md` in Drive `notes/`).
  - **Web Links:** automatic title detection from URL/page metadata, one-click concise **AI summary** (auto-refining the title and replacing notes), and one-click **Create Note** (also mirrored as `.md` in Drive `notes/`).
  - **Images / Whiteboards:** full-size viewer + one-click **Download** and **Extract Text / LaTeX**.
- **Themes & Languages:**
  - One-click theme switcher in the header cycling between **Dark**, **Light**, and **Gray** themes.
  - Interface available in **English**, **Português**, and **Español** (configurable in Settings).
- **Embedded Gemini Study Assistant:**
  - **This Item** (natively attaches open PDFs, images, or audio), **My Library** (searches notes, transcripts & annotations), and **Web** (Google Search grounding).
  - One-click **Create Note**, **Insert into note**, and **Save to Transcript**.
- **Built-in `/demo` Sandbox:**
  - Visiting `/demo` opens a **100% isolated browser sandbox** with sample data and simulated AI (zero calls to your backend, Google Drive, or Gemini key).
  - Visitors can optionally paste their own free Gemini API key in Demo Settings (calls go straight from their browser to Google).
- **Security & Ownership:**
  - Optional **Password Lock** (`APP_PASSWORD`) + **Google Authenticator 2FA** (`TOTP_SECRET`, pure RFC 6238, zero dependencies).
  - Brute-force IP rate limiting (8 failed attempts → 5-minute `429` lockout), `crypto.timingSafeEqual`, `HttpOnly` / `Secure` / `SameSite=Lax` cookies, **DOMPurify** XSS sanitization, OAuth CSRF `state` validation, and standard security headers.
  - Uses the restricted **`drive.file`** OAuth scope so StudyHub can only touch its own `StudyHub/` folder.
  - **Single-tab lock** prevents conflicting edits across tabs in the same browser.

---

## Google Drive Storage Layout

Everything lives in plain, human-readable files inside your own Google Drive — **zero vendor lock-in**:

```text
StudyHub/
├── index.json   # Complete manifest (categories, spaces & custom order, items, calendar events, annotations, Drive IDs)
├── files/       # Original PDFs, photos, audio files & composited canvas PNGs (uploaded incrementally)
└── notes/       # Human-readable .md mirrors for notes, web links, and YouTube items (incremental via noteSyncedAt)
```

Local **IndexedDB** (Dexie) caches your library for instant offline speed, while edits auto-sync incrementally to Google Drive (only new binaries and modified canvases/notes are uploaded, and deletions move Drive files safely to **Google Drive Trash**).

For a technical map of the codebase and sync invariants, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Quick Start: Run Locally

### Requirements
- **Node.js 18+** (tested with Node 20+)
- Optional: a free [Gemini API Key](https://aistudio.google.com/apikey)

### Steps
```bash
git clone <your-copy-of-this-repo>
cd studyhub
npm install
npm run build
npm start
```

Open **`http://localhost:3005`**.

*(You can optionally paste your Gemini API key directly in **Settings → Gemini**, or copy `.env.example` to `.env` and set `GEMINI_API_KEY` on the server.)*

For hot-reload development (two terminals):
```bash
npm run dev:server   # Express API on http://localhost:3005
npm run dev          # Vite UI  on http://localhost:5173
```

---

## Complete Guide: Deploy Your Own Instance for Free (Render + Google Drive)

Follow these steps to host your own private StudyHub accessible from **any computer, tablet, or phone** for **\$0/month**.

### Step 1 — Push Your Own Private Copy to GitHub
Download or clone this repo and push it to a **new private repository** in your own GitHub account:
```bash
git remote set-url origin https://github.com/<your-username>/<your-private-repo>.git
git push -u origin main
```

### Step 2 — Get a Free Gemini API Key
1. Go to **[Google AI Studio](https://aistudio.google.com/apikey)**.
2. Click **Create API key** and copy the key (`AIza...`).

### Step 3 — Configure Google Cloud OAuth (for Permanent Google Drive Sync)
1. Go to **[Google Cloud Console](https://console.cloud.google.com/)** and create/select a project.
2. **Enable the Google Drive API:**
   *APIs & Services → Library → search **Google Drive API** → **Enable**.*
3. **Configure the OAuth Consent Screen:**
   *APIs & Services → OAuth consent screen → **External** → enter App name (`StudyHub`) and your email → add your Gmail under **Test users**.*
4. **Publish the App** *(important — prevents 7-day token expiry!)*:
   On the OAuth consent screen, click **Publish app**. *(You do not need Google verification for personal use — you'll just click "Advanced → Continue" once when signing in.)*
5. **Create OAuth Credentials:**
   *APIs & Services → Credentials → **Create Credentials** → **OAuth client ID** → Application type: **Web application**.*
   Save the **Client ID** (`xxxx.apps.googleusercontent.com`) and **Client Secret**.

*(You will add your Render URL to Authorized Origins & Redirect URIs right after Step 4.)*

### Step 4 — Generate Your Optional 2FA Secret (`TOTP_SECRET`)
If you want **Google Authenticator 2FA** (strongly recommended for public URLs), run this command **locally** on your machine:

```powershell
node -e "const c=require('crypto'),a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',b=c.randomBytes(20);let s='';for(let i=0;i<b.length;i+=5){let n=0n;for(let j=0;j<5;j++)n=(n<<8n)|BigInt(b[i+j]||0);for(let k=35;k>=0;k-=5)s+=a[Number((n>>BigInt(k))&31n)];}console.log(s);"
```

1. Open **Google Authenticator** → **`+`** → **Enter a setup key** (`Time based`).
2. Paste that 32-character secret and name it `StudyHub`.
3. Save the same secret for Render in Step 5. *(Never share this secret!)*

### Step 5 — Deploy on Render (Free)
1. Go to **[dashboard.render.com](https://dashboard.render.com/)** → **New → Web Service**.
2. Connect your **private GitHub repo** (Render detects `render.yaml` automatically).
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
3. Add these **Environment Variables**:

| Variable | Required | Value |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Yes | Your Google AI Studio key (`AIza...`) |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` (default) |
| `APP_PASSWORD` | Strongly recommended | A strong password for locking your instance |
| `TOTP_SECRET` | Recommended | Your 32-char Base32 Google Authenticator secret |
| `GOOGLE_CLIENT_ID` | For Drive sync | Your Google Cloud OAuth Web Client ID |
| `GOOGLE_CLIENT_SECRET` | For Drive sync | Your Google Cloud OAuth Client Secret |
| `GOOGLE_REFRESH_TOKEN` | After Step 6 | Permanent refresh token from Step 6 |
| `PUBLIC_URL` | No | Explicit base URL if auto-detection isn't desired |

4. Click **Create Web Service** and wait ~2 minutes for Render to give you your HTTPS URL (e.g. `https://your-studyhub.onrender.com`).

### Step 6 — Link Google Drive Permanently (One-Time)
1. Back in **Google Cloud Console → Credentials → your OAuth Client ID**, add:
   - **Authorized JavaScript origins:** `https://your-studyhub.onrender.com`
   - **Authorized redirect URIs:** `https://your-studyhub.onrender.com/api/drive/callback`
2. Open `https://your-studyhub.onrender.com` and unlock with your `APP_PASSWORD` (+ 6-digit 2FA code).
3. Go to **Settings → Google Drive → Connect Permanently**.
4. Sign in with Google (click *Advanced → Continue* if prompted for unverified personal app) and grant the `drive.file` permission.
5. Copy the **`GOOGLE_REFRESH_TOKEN`** displayed on screen and paste it into **Render → Environment Variables → `GOOGLE_REFRESH_TOKEN`** → **Save & Deploy**.

Done! From now on, StudyHub is permanently connected to your Google Drive across every device, browser, and redeploy — with **zero popups**.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, KaTeX, Marked, DOMPurify, Dexie (IndexedDB), Lucide Icons
- **Backend:** Node.js + Express (SPA server, Gemini proxy, permanent Google Drive OAuth, password + TOTP 2FA)
- **Storage:** Google Drive API v3 (`drive.file` scope) + browser IndexedDB
- **AI:** Gemini REST API (`gemini-3.5-flash-lite` default)

---

## FAQ

- **Does Render's free tier sleep?**
  Yes, after ~15 minutes of inactivity. The first load after a break takes ~30–50 seconds to wake up, then it runs fast.
- **What happens if I lose a file?**
  Deletions move files to **Google Drive → Trash**, not permanent delete. Restore them anytime inside Drive.
- **Can I keep my data if I stop using StudyHub?**
  Yes — every note (`.md`), PDF, audio file, photo, and canvas PNG lives as a standard file inside your `StudyHub/` folder on Google Drive.

---

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Rob Oliveira.

*Built by Antigravity, powered by Gemini · Orchestrated by Rob Oliveira*
