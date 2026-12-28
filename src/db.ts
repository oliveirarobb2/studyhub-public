import Dexie, { type Table } from 'dexie';
import type { Space, StudyItem, StoredFile, StudyEvent, AppSettings } from './types';
import { DEFAULT_SETTINGS } from './types';
import { buildDemoSeed, IS_DEMO_MODE } from './lib/demo';

class StudyHubDB extends Dexie {
  spaces!: Table<Space, string>;
  items!: Table<StudyItem, string>;
  files!: Table<StoredFile, string>;
  events!: Table<StudyEvent, string>;

  constructor() {
    super(IS_DEMO_MODE ? 'studyhub_demo_db' : 'studyhub_db');
    this.version(1).stores({
      spaces: 'id, category, name, createdAt',
      items: 'id, spaceId, type, title, pinned, updatedAt, *tags',
      files: 'id, name, updatedAt',
    });
    this.version(2).stores({
      spaces: 'id, category, name, createdAt',
      items: 'id, spaceId, type, title, pinned, updatedAt, *tags',
      files: 'id, name, updatedAt',
      events: 'id, date, spaceId, completed, createdAt',
    });
  }
}

export const db = new StudyHubDB();

const SETTINGS_KEY = IS_DEMO_MODE ? 'studyhub_demo_settings_v1' : 'studyhub_settings_v1';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    // Auto-migrate retired default model for new Gemini API keys
    if (!parsed.geminiModel || parsed.geminiModel === 'gemini-2.5-flash') {
      parsed.geminiModel = 'gemini-3.5-flash-lite';
    }
    return parsed;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function ensureSeedData(): Promise<void> {
  const spaceCount = await db.spaces.count();
  if (spaceCount > 0) return;

  if (IS_DEMO_MODE) {
    const { spaces, items } = buildDemoSeed();
    await db.spaces.bulkAdd(spaces);
    await db.items.bulkAdd(items);
    return;
  }

  const now = Date.now();
  const spaces: Space[] = [
    {
      id: 'space_calc2',
      name: 'Calculus II',
      category: 'class',
      color: '#6366f1',
      description: 'Integrals, series, Taylor expansions, and differential equations.',
      createdAt: now - 500000,
    },
    {
      id: 'space_linalg',
      name: 'Linear Algebra',
      category: 'class',
      color: '#3b82f6',
      description: 'Vector spaces, eigenvalues, SVD, and orthogonality.',
      createdAt: now - 400000,
    },
    {
      id: 'space_ml',
      name: 'Machine Learning',
      category: 'topic',
      color: '#10b981',
      description: 'Gradient descent, neural nets, loss functions, and papers.',
      createdAt: now - 300000,
    },
    {
      id: 'space_thesis',
      name: 'Final Project',
      category: 'project',
      color: '#f59e0b',
      description: 'Research notes, PDFs, diagrams, and meeting recordings.',
      createdAt: now - 200000,
    },
  ];

  const items: StudyItem[] = [
    {
      id: 'item_welcome',
      spaceId: 'space_calc2',
      type: 'note',
      title: 'Welcome to StudyHub (LaTeX & Links)',
      content: `# Your Single Source of Truth

Write cleanly with **Markdown**, **LaTeX math**, and \`[[Wiki-links]]\` pointing to any note, PDF, audio, or video in your library.

## Inline & Block Equations
Inline math works smoothly: $e^{i\\pi} + 1 = 0$, or the quadratic formula $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.

Block math renders cleanly like this:
$$
\\int_{a}^{b} f'(x)\\,dx = f(b) - f(a)
$$

Taylor series around $x = a$:
$$
f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x - a)^n
$$

## Connect Everything
- Jump straight to [[Eigenvalues & Eigenvectors]]
- Watch [[3Blue1Brown — Essence of Linear Algebra]]
- Open **Settings → Google Drive** to connect your Drive folder (replacing Supabase).
- Open the **Gemini** drawer on the right to ask questions about this note, search your whole library, or search the web.
`,
      tags: ['guide', 'latex', 'formulas'],
      pinned: true,
      annotations: [],
      createdAt: now - 120000,
      updatedAt: now - 60000,
    },
    {
      id: 'item_eigen',
      spaceId: 'space_linalg',
      type: 'note',
      title: 'Eigenvalues & Eigenvectors',
      content: `# Eigenvalues & Eigenvectors

A nonzero vector $\\mathbf{v}$ is an eigenvector of matrix $A$ if:
$$
A\\mathbf{v} = \\lambda \\mathbf{v}
$$

To find the eigenvalues $\\lambda$, solve the characteristic equation:
$$
\\det(A - \\lambda I) = 0
$$

> **Tip:** Open the **Canvas** type to sketch geometric transformations with a stylus or pen tablet, then hit *Read Handwriting → LaTeX*.

Related: [[3Blue1Brown — Essence of Linear Algebra]]
`,
      tags: ['linear-algebra', 'exam'],
      pinned: false,
      annotations: [
        {
          id: 'ann_1',
          text: 'Remember: symmetric matrices always have real eigenvalues and orthogonal eigenvectors.',
          createdAt: now - 40000,
        },
      ],
      createdAt: now - 100000,
      updatedAt: now - 50000,
    },
    {
      id: 'item_yt_3b1b',
      spaceId: 'space_linalg',
      type: 'youtube',
      title: '3Blue1Brown — Essence of Linear Algebra',
      url: 'https://www.youtube.com/watch?v=fNk_zzaMoSs',
      content: `Great visual intuition before diving into formal proofs for [[Eigenvalues & Eigenvectors]].`,
      tags: ['video', 'intuition'],
      pinned: false,
      annotations: [
        {
          id: 'ann_yt_1',
          timestamp: 120,
          text: 'Physics vs CS vs Math view of vectors.',
          createdAt: now - 35000,
        },
        {
          id: 'ann_yt_2',
          timestamp: 310,
          text: 'Visualizing vector addition tip-to-tail.',
          createdAt: now - 30000,
        },
      ],
      createdAt: now - 90000,
      updatedAt: now - 45000,
    },
    {
      id: 'item_gd',
      spaceId: 'space_ml',
      type: 'note',
      title: 'Gradient Descent Update Rule',
      content: `# Gradient Descent

Update parameters $\\theta$ in the opposite direction of the gradient of the loss $J(\\theta)$:
$$
\\theta_{t+1} = \\theta_t - \\eta \\nabla_{\\theta} J(\\theta_t)
$$

Where $\\eta > 0$ is the learning rate.
`,
      tags: ['optimization', 'formulas'],
      pinned: false,
      annotations: [],
      createdAt: now - 80000,
      updatedAt: now - 30000,
    },
  ];

  await db.spaces.bulkAdd(spaces);
  await db.items.bulkAdd(items);
}

export async function resetDemoData(): Promise<void> {
  if (!IS_DEMO_MODE) return;
  await db.transaction('rw', db.spaces, db.items, db.files, db.events, async () => {
    await db.spaces.clear();
    await db.items.clear();
    await db.files.clear();
    await db.events.clear();
  });
  const { spaces, items } = buildDemoSeed();
  await db.spaces.bulkAdd(spaces);
  await db.items.bulkAdd(items);
}

/**
 * Exports all spaces + metadata + notes + calendar events as a single portable JSON backup
 * (and also useful for syncing index.json to Google Drive).
 */
export async function exportLibraryIndex() {
  const [spaces, items, events] = await Promise.all([
    db.spaces.toArray(),
    db.items.toArray(),
    db.events.toArray(),
  ]);
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    spaces,
    items,
    events,
  };
}
