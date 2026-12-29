import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3005;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const LOCAL_TOKEN_FILE = path.join(__dirname, '..', '.drive-token.json');

app.set('trust proxy', 1);
app.use(express.json({ limit: '30mb' }));

// Basic security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// ---------- Optional App Password Auth (for public Render deployments) ----------

function getAppPassword() {
  return (process.env.APP_PASSWORD || '').trim();
}

function getTotpSecret() {
  return (process.env.TOTP_SECRET || '').replace(/\s+/g, '').toUpperCase();
}

// ---------- RFC 6238 TOTP (Google Authenticator compatible, zero dependencies) ----------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32ToBuffer(base32) {
  const clean = String(base32 || '').replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  let bits = '';
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function hotp(key, counter) {
  const buf = Buffer.alloc(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    buf[i] = Number(c & 0xffn);
    c >>= 8n;
  }
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function verifyTotp(secret, token) {
  const cleanToken = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanToken)) return false;
  const key = base32ToBuffer(secret);
  if (key.length === 0) return false;
  const step = Math.floor(Date.now() / 1000 / 30);
  // Allow +/- 1 time window (30s drift tolerance)
  for (let delta = -1; delta <= 1; delta++) {
    if (safeEqual(hotp(key, step + delta), cleanToken)) return true;
  }
  return false;
}

// Simple in-memory rate limiter for login attempts
const loginAttempts = new Map();
function isRateLimited(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(ip);
    return false;
  }
  return entry.count >= 8;
}
function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function makeAuthToken() {
  const secret = process.env.SESSION_SECRET || getAppPassword();
  return crypto
    .createHmac('sha256', secret)
    .update('studyhub-session-v1')
    .digest('hex');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function isRequestAuthenticated(req) {
  const pw = getAppPassword();
  if (!pw) return true; // No password set -> open (great for local dev)
  const expected = makeAuthToken();
  const headerToken = req.headers['x-app-token'];
  if (typeof headerToken === 'string' && safeEqual(headerToken, expected)) {
    return true;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)studyhub_token=([a-f0-9]+)/);
  if (match && safeEqual(match[1], expected)) {
    return true;
  }
  return false;
}

function requireAuth(req, res, next) {
  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: 'Unauthorized. Please sign in to StudyHub.' });
  }
  next();
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    model: GEMINI_MODEL,
    passwordProtected: Boolean(getAppPassword()),
    totpEnabled: Boolean(getTotpSecret()),
  });
});

app.get('/api/auth/check', (req, res) => {
  const required = Boolean(getAppPassword());
  res.json({
    required,
    totpRequired: Boolean(required && getTotpSecret()),
    authenticated: isRequestAuthenticated(req),
  });
});

app.post('/api/auth/login', (req, res) => {
  const pw = getAppPassword();
  if (!pw) {
    return res.json({ ok: true, token: '' });
  }
  const ip = req.ip || 'unknown';
  if (isRateLimited(ip)) {
    return res
      .status(429)
      .json({ error: 'Too many failed attempts. Please wait 5 minutes and try again.' });
  }
  const supplied = String(req.body?.password || '');
  if (!safeEqual(supplied, pw)) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: 'Incorrect password.' });
  }
  const totpSecret = getTotpSecret();
  if (totpSecret) {
    const code = String(req.body?.totpCode || '');
    if (!verifyTotp(totpSecret, code)) {
      recordFailedLogin(ip);
      return res
        .status(401)
        .json({ error: 'Invalid 6-digit Google Authenticator code.' });
    }
  }
  loginAttempts.delete(ip);
  const token = makeAuthToken();
  const isProd = process.env.NODE_ENV === 'production';
  res.setHeader(
    'Set-Cookie',
    `studyhub_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 90}${
      isProd ? '; Secure' : ''
    }`
  );
  res.json({ ok: true, token });
});

app.post('/api/auth/logout', (_req, res) => {
  res.setHeader(
    'Set-Cookie',
    'studyhub_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
  );
  res.json({ ok: true });
});

// ---------- Permanent Google Drive OAuth (Authorization Code + Refresh Token) ----------

function getBaseUrl(req) {
  if (process.env.PUBLIC_URL) {
    return process.env.PUBLIC_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  return `${proto}://${req.get('host')}`;
}

function getStoredRefreshToken() {
  if (process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_REFRESH_TOKEN.trim()) {
    return process.env.GOOGLE_REFRESH_TOKEN.trim();
  }
  try {
    if (fs.existsSync(LOCAL_TOKEN_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_TOKEN_FILE, 'utf8'));
      if (parsed?.refresh_token) return String(parsed.refresh_token);
    }
  } catch {
    // ignore read error
  }
  return '';
}

function saveLocalRefreshToken(refreshToken) {
  // Immediately activate the new token in the running process (even if .env had an older one)
  process.env.GOOGLE_REFRESH_TOKEN = refreshToken;
  cachedAccessToken = null;
  cachedAccessExpiry = 0;
  try {
    fs.writeFileSync(
      LOCAL_TOKEN_FILE,
      JSON.stringify({ refresh_token: refreshToken, savedAt: new Date().toISOString() }, null, 2)
    );
  } catch {
    // On Render ephemeral FS this is optional; user should copy into GOOGLE_REFRESH_TOKEN env var
  }
}

app.get('/api/drive/status', requireAuth, (_req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const refreshToken = getStoredRefreshToken();
  res.json({
    configured: Boolean(clientId && clientSecret),
    connected: Boolean(clientId && clientSecret && refreshToken),
    hasEnvRefreshToken: Boolean(process.env.GOOGLE_REFRESH_TOKEN?.trim()),
    clientId: clientId || undefined,
  });
});

app.get('/api/drive/auth', (req, res) => {
  if (getAppPassword() && !isRequestAuthenticated(req)) {
    return res.status(401).send('Please sign in to StudyHub first, then connect Google Drive.');
  }
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return res
      .status(400)
      .send('Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET on the server.');
  }

  const redirectUri = `${getBaseUrl(req)}/api/drive/callback`;
  const state = crypto.randomBytes(24).toString('hex');
  const isProd = process.env.NODE_ENV === 'production';
  res.setHeader(
    'Set-Cookie',
    `studyhub_oauth_state=${state}; Path=/api/drive/callback; HttpOnly; SameSite=Lax; Max-Age=600${
      isProd ? '; Secure' : ''
    }`
  );

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', DRIVE_SCOPE);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);
  res.redirect(authUrl.toString());
});

app.get('/api/drive/callback', async (req, res) => {
  try {
    if (getAppPassword() && !isRequestAuthenticated(req)) {
      return res.status(401).send('Unauthorized. Please sign in to StudyHub first.');
    }

    // Verify CSRF state cookie matches query parameter
    const queryState = String(req.query.state || '');
    const cookieHeader = req.headers.cookie || '';
    const stateMatch = cookieHeader.match(/(?:^|;\s*)studyhub_oauth_state=([a-f0-9]+)/);
    const cookieState = stateMatch ? stateMatch[1] : '';
    res.setHeader(
      'Set-Cookie',
      'studyhub_oauth_state=; Path=/api/drive/callback; HttpOnly; SameSite=Lax; Max-Age=0'
    );
    if (!queryState || !cookieState || !safeEqual(queryState, cookieState)) {
      return res.status(403).send('Invalid OAuth state. Please start connecting again from StudyHub.');
    }

    const code = String(req.query.code || '');
    if (!code) {
      return res.status(400).send('No authorization code returned by Google.');
    }
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    const redirectUri = `${getBaseUrl(req)}/api/drive/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const data = await tokenRes.json();
    if (!tokenRes.ok || !data.refresh_token) {
      return res
        .status(400)
        .send(
          `Failed getting refresh token: ${
            data?.error_description || data?.error || 'Google did not return a refresh_token.'
          }`
        );
    }

    saveLocalRefreshToken(data.refresh_token);

    const safeToken = String(data.refresh_token)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>StudyHub — Google Drive Connected</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f1117; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { max-width: 600px; background: #161922; border: 1px solid #262b3b; border-radius: 16px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 20px; color: #34d399; }
    p { font-size: 14px; line-height: 1.6; color: #cbd5e1; }
    code { display: block; background: #0b0d12; border: 1px solid #262b3b; border-radius: 8px; padding: 12px; font-size: 12px; word-break: break-all; margin: 14px 0; color: #a5b4fc; user-select: all; }
    a { display: inline-block; margin-top: 8px; padding: 10px 18px; background: #6366f1; color: white; text-decoration: none; border-radius: 8px; font-size: 14px; font-weight: 500; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Google Drive connected permanently!</h1>
    <p>Saved locally for this server. If you are deploying on <strong>Render</strong>, copy the value below into your Render Environment Variable <code>GOOGLE_REFRESH_TOKEN</code> so it stays connected across redeploys:</p>
    <code>${safeToken}</code>
    <a href="/">Back to StudyHub</a>
  </div>
</body>
</html>`);
  } catch (err) {
    res.status(500).send(err?.message || 'OAuth callback error.');
  }
});

let cachedAccessToken = null;
let cachedAccessExpiry = 0;

app.get('/api/drive/token', requireAuth, async (_req, res) => {
  try {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    const refreshToken = getStoredRefreshToken();

    if (!clientId || !clientSecret || !refreshToken) {
      return res.status(404).json({ error: 'Permanent Drive OAuth not configured on server.' });
    }

    if (cachedAccessToken && Date.now() < cachedAccessExpiry - 60_000) {
      return res.json({ access_token: cachedAccessToken });
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    const data = await tokenRes.json();
    if (!tokenRes.ok || !data.access_token) {
      return res.status(401).json({
        error: data?.error_description || data?.error || 'Refresh token failed.',
      });
    }

    cachedAccessToken = data.access_token;
    cachedAccessExpiry = Date.now() + (Number(data.expires_in) || 3600) * 1000;
    res.json({ access_token: cachedAccessToken });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed refreshing Drive token.' });
  }
});

// ---------- Web Link Preview & Text Extraction (for Link title + AI summary) ----------

function isPrivateOrLocalHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(h)) {
    return true;
  }
  return false;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

app.post('/api/link/preview', requireAuth, async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) return res.status(400).json({ error: 'URL is required.' });
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid URL.' });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ error: 'Only http/https URLs are supported.' });
    }
    if (isPrivateOrLocalHost(parsed.hostname)) {
      return res.status(400).json({ error: 'Local or private network URLs are not allowed.' });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let upstream;
    try {
      upstream = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'StudyHubLinkFetcher/1.0 (+https://github.com/oliveirarobb2/studyhub-public)',
          Accept: 'text/html, text/plain;q=0.9, */*;q=0.5',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (!upstream.ok) {
      return res.status(502).json({ error: `Could not fetch page (${upstream.status}).` });
    }

    const rawHtml = (await upstream.text()).slice(0, 500_000);
    const ogMatch =
      rawHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      rawHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = decodeHtmlEntities((ogMatch?.[1] || titleMatch?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 160);

    const text = decodeHtmlEntities(
      rawHtml
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    ).slice(0, 28_000);

    return res.json({ title, text });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to fetch link metadata.' });
  }
});

// ---------- Gemini Proxy ----------

app.post('/api/gemini', requireAuth, async (req, res) => {
  try {
    const userKey = req.headers['x-gemini-api-key'];
    const apiKey =
      (typeof userKey === 'string' && userKey.trim()) ||
      process.env.GEMINI_API_KEY ||
      '';

    if (!apiKey) {
      return res.status(400).json({
        error:
          'No Gemini API key configured. Add GEMINI_API_KEY on the server or paste one in Settings → Gemini.',
      });
    }

    const {
      prompt,
      contextText = '',
      mode = 'item', // 'item' | 'library' | 'web'
      imageDataUrl,
      attachmentDataUrl,
      history = [],
      useWebSearch = false,
      model = GEMINI_MODEL,
    } = req.body || {};

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Prompt is required.' });
    }

    const systemInstruction =
      mode === 'web' || useWebSearch
        ? 'You are StudyHub Gemini, a sharp, concise study tutor. Use Google Search when helpful to verify facts and bring in up-to-date explanations. Format math using LaTeX ($...$ inline, $$...$$ block). Cite sources when available.'
        : mode === 'library'
        ? 'You are StudyHub Gemini, a study assistant grounded in the user’s personal study library (notes, annotations, transcripts, links). Answer strictly from the provided library context when possible, cite exact item titles in brackets like [Item Title], and format math cleanly in LaTeX ($...$ inline, $$...$$ block). Clearly note when something is not in the library.'
        : 'You are StudyHub Gemini, an expert study companion embedded inside the user’s workspace. Use the active item context to explain clearly, derive steps, extract formulas in LaTeX ($...$ inline, $$...$$ block), and stay focused.';

    const contents = [];

    if (Array.isArray(history)) {
      for (const msg of history.slice(-8)) {
        if (!msg?.text) continue;
        contents.push({
          role: msg.role === 'model' ? 'model' : 'user',
          parts: [{ text: String(msg.text) }],
        });
      }
    }

    const userParts = [];
    if (contextText && typeof contextText === 'string') {
      userParts.push({
        text: `--- CONTEXT (${mode.toUpperCase()}) ---\n${contextText.slice(0, 60000)}\n--- END CONTEXT ---`,
      });
    }
    userParts.push({ text: prompt });

    const mediaUrl = attachmentDataUrl || imageDataUrl;
    if (typeof mediaUrl === 'string' && mediaUrl.startsWith('data:')) {
      const match = mediaUrl.match(
        /^data:((?:image\/[a-zA-Z0-9+.-]+)|(?:application\/pdf)|(?:audio\/[a-zA-Z0-9+.-]+));base64,(.+)$/
      );
      if (match) {
        userParts.push({
          inline_data: {
            mime_type: match[1],
            data: match[2],
          },
        });
      }
    }

    contents.push({ role: 'user', parts: userParts });

    const payload = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.4,
      },
    };

    if (mode === 'web' || useWebSearch) {
      payload.tools = [{ google_search: {} }];
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || `Gemini API error (${upstream.status})`,
      });
    }

    const candidate = data?.candidates?.[0];
    const reply =
      candidate?.content?.parts?.map((p) => p.text || '').join('') ||
      'No response text returned.';

    const groundingChunks =
      candidate?.groundingMetadata?.groundingChunks
        ?.map((c) => c.web)
        .filter((w) => w && w.uri)
        .map((w) => ({ title: w.title || w.uri, url: w.uri })) || [];

    return res.json({ reply, sources: groundingChunks });
  } catch (err) {
    console.error('Gemini proxy error:', err);
    return res.status(500).json({ error: err?.message || 'Internal server error' });
  }
});

// Lightweight per-IP rate limiter for /demo page loads (protects free Render tier from spam)
const demoHits = new Map();
const DEMO_WINDOW_MS = 60 * 1000;
const DEMO_MAX_PER_MIN = 20;

app.use('/demo', (req, res, next) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  // Opportunistic cleanup so memory stays flat
  if (demoHits.size > 500) {
    for (const [k, v] of demoHits) {
      if (now > v.resetAt) demoHits.delete(k);
    }
  }
  const entry = demoHits.get(ip);
  if (!entry || now > entry.resetAt) {
    demoHits.set(ip, { count: 1, resetAt: now + DEMO_WINDOW_MS });
    return next();
  }
  entry.count += 1;
  if (entry.count > DEMO_MAX_PER_MIN) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    return res
      .status(429)
      .send('Too many requests to the demo right now. Please wait a minute and try again.');
  }
  next();
});

// Serve built SPA in production (Render)
const distDir = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`StudyHub server listening on http://localhost:${PORT}`);
});
