import type { ChatMessage, GeminiMode, AppSettings } from '../types';
import { IS_DEMO_MODE, simulateDemoGemini } from './demo';

export interface AskGeminiParams {
  prompt: string;
  mode: GeminiMode;
  contextText: string;
  imageDataUrl?: string;
  attachmentDataUrl?: string;
  history?: ChatMessage[];
  settings: AppSettings;
}

export interface AskGeminiResult {
  reply: string;
  sources: { title: string; url: string }[];
}

/**
 * In /demo mode:
 *  - NEVER calls our backend `/api/gemini` (cannot touch server secrets or tokens!)
 *  - If the visitor entered their own Gemini API key in Demo Settings, calls Google directly
 *    from their own browser.
 *  - Otherwise returns a realistic simulated response.
 */
async function askGeminiInDemo(params: AskGeminiParams): Promise<AskGeminiResult> {
  const userKey = params.settings.geminiApiKey.trim();
  const mediaUrl = params.attachmentDataUrl || params.imageDataUrl;

  if (!userKey) {
    return simulateDemoGemini({
      prompt: params.prompt,
      mode: params.mode,
      attachmentDataUrl: mediaUrl,
    });
  }

  const model = params.settings.geminiModel || 'gemini-3.5-flash-lite';
  const systemInstruction =
    params.mode === 'web'
      ? 'You are StudyHub Gemini, a sharp, concise study tutor. Use Google Search when helpful. Format math using LaTeX ($...$ inline, $$...$$ block). Cite sources when available.'
      : params.mode === 'library'
      ? 'You are StudyHub Gemini, grounded in the user’s study library. Cite exact item titles in brackets like [Item Title], and format math cleanly in LaTeX ($...$ inline, $$...$$ block).'
      : 'You are StudyHub Gemini, an expert study companion. Use the active item context to explain clearly, format formulas in LaTeX ($...$ inline, $$...$$ block), and stay focused.';

  const contents: Array<{ role: string; parts: unknown[] }> = [];
  for (const msg of (params.history || []).slice(-8)) {
    if (!msg?.text) continue;
    contents.push({
      role: msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(msg.text) }],
    });
  }

  const userParts: unknown[] = [];
  if (params.contextText) {
    userParts.push({
      text: `--- CONTEXT (${params.mode.toUpperCase()}) ---\n${params.contextText.slice(0, 60000)}\n--- END CONTEXT ---`,
    });
  }
  userParts.push({ text: params.prompt });

  if (typeof mediaUrl === 'string' && mediaUrl.startsWith('data:')) {
    const match = mediaUrl.match(
      /^data:((?:image\/[a-zA-Z0-9+.-]+)|(?:application\/pdf)|(?:audio\/[a-zA-Z0-9+.-]+));base64,(.+)$/
    );
    if (match) {
      userParts.push({
        inline_data: { mime_type: match[1], data: match[2] },
      });
    }
  }
  contents.push({ role: 'user', parts: userParts });

  const payload: Record<string, unknown> = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: { temperature: 0.4 },
  };
  if (params.mode === 'web') {
    payload.tools = [{ google_search: {} }];
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(userKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini API error (${res.status}). Check your key.`);
  }
  const candidate = data?.candidates?.[0];
  const reply =
    candidate?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') ||
    'No response text returned.';
  const sources =
    candidate?.groundingMetadata?.groundingChunks
      ?.map((c: { web?: { title?: string; uri?: string } }) => c.web)
      .filter((w: { uri?: string } | undefined) => w && w.uri)
      .map((w: { title?: string; uri: string }) => ({ title: w.title || w.uri, url: w.uri })) || [];

  return { reply, sources };
}

export async function askGemini(params: AskGeminiParams): Promise<AskGeminiResult> {
  if (IS_DEMO_MODE) {
    return askGeminiInDemo(params);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const appToken = localStorage.getItem('studyhub_app_token');
    if (appToken) headers['x-app-token'] = appToken;
  } catch {
    // ignore storage error
  }
  if (params.settings.geminiApiKey.trim()) {
    headers['x-gemini-api-key'] = params.settings.geminiApiKey.trim();
  }

  const res = await fetch('/api/gemini', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt: params.prompt,
      mode: params.mode,
      useWebSearch: params.mode === 'web',
      contextText: params.contextText,
      imageDataUrl: params.imageDataUrl,
      attachmentDataUrl: params.attachmentDataUrl,
      model: params.settings.geminiModel || 'gemini-3.5-flash-lite',
      history: (params.history || []).slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      })),
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status}). Make sure the Node server is running.`);
  }
  return {
    reply: data.reply || '',
    sources: Array.isArray(data.sources) ? data.sources : [],
  };
}
