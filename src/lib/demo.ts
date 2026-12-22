import type { Space, StudyItem } from '../types';

export const IS_DEMO_MODE =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/demo' || window.location.pathname.startsWith('/demo/'));

export function buildDemoSeed(): { spaces: Space[]; items: StudyItem[] } {
  const now = Date.now();

  const spaces: Space[] = [
    {
      id: 'demo_calc2',
      name: 'Calculus II',
      category: 'class',
      color: '#6366f1',
      description: 'Integrals, Taylor series, and differential equations.',
      createdAt: now - 500000,
    },
    {
      id: 'demo_dig',
      name: 'Digital Electronics',
      category: 'class',
      color: '#38bdf8',
      description: 'Boolean algebra, logic gates, Karnaugh maps, and flip-flops.',
      createdAt: now - 450000,
    },
    {
      id: 'demo_dig_gates',
      name: 'Logic Gates',
      category: 'class',
      color: '#38bdf8',
      description: 'AND, OR, NOT, NAND, NOR, and XOR truth tables.',
      parentId: 'demo_dig',
      createdAt: now - 420000,
    },
    {
      id: 'demo_ml',
      name: 'Machine Learning',
      category: 'topic',
      color: '#10b981',
      description: 'Optimization, neural nets, and loss functions.',
      createdAt: now - 300000,
    },
    {
      id: 'demo_project',
      name: 'Final Project',
      category: 'project',
      color: '#f59e0b',
      description: 'Research notes, PDFs, diagrams, and voice memos.',
      createdAt: now - 200000,
    },
  ];

  const items: StudyItem[] = [
    {
      id: 'demo_welcome',
      spaceId: 'demo_calc2',
      type: 'note',
      title: 'Welcome to StudyHub Demo',
      content: `# Welcome to the Interactive Demo

This is a **100% isolated sandbox** running inside your browser. Feel free to edit notes, draw on a canvas, create nested subsections, export PDFs, or test Gemini!

## Live LaTeX Equations
Inline math renders cleanly: $e^{i\\pi} + 1 = 0$, or $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.

Block math:
$$
\\int_{a}^{b} f'(x)\\,dx = f(b) - f(a)
$$

Taylor series around $x = a$:
$$
f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x - a)^n
$$

## Connected Knowledge
- Jump straight to [[De Morgan's Theorems]]
- Watch [[3Blue1Brown — Essence of Linear Algebra]]
- Check out [[Gradient Descent Update Rule]]
- Open **Settings** to optionally paste your **own Gemini API key** (calls go straight from your browser to Google).
`,
      tags: ['demo', 'latex'],
      pinned: true,
      annotations: [],
      createdAt: now - 150000,
      updatedAt: now - 60000,
    },
    {
      id: 'demo_demorgan',
      spaceId: 'demo_dig_gates',
      type: 'note',
      title: "De Morgan's Theorems",
      content: `# De Morgan's Theorems

Two foundational identities in Boolean algebra:
$$
\\overline{A \\cdot B} = \\overline{A} + \\overline{B}
$$
$$
\\overline{A + B} = \\overline{A} \\cdot \\overline{B}
$$

  Notice that pressing **Tab** indents paragraphs cleanly in the preview!

  You can also click the **PDF** button above to export this note with crisp vector math.
`,
      tags: ['electronics'],
      pinned: false,
      annotations: [],
      createdAt: now - 120000,
      updatedAt: now - 55000,
    },
    {
      id: 'demo_gd',
      spaceId: 'demo_ml',
      type: 'note',
      title: 'Gradient Descent Update Rule',
      content: `# Gradient Descent

Update model parameters $\\theta$ in the direction of steepest descent:
$$
\\theta_{t+1} = \\theta_t - \\eta \\nabla_{\\theta} J(\\theta_t)
$$

Where $\\eta > 0$ is the learning rate and $J(\\theta)$ is the loss function.
`,
      tags: ['ml'],
      pinned: false,
      annotations: [],
      createdAt: now - 100000,
      updatedAt: now - 50000,
    },
    {
      id: 'demo_yt',
      spaceId: 'demo_calc2',
      type: 'youtube',
      title: '3Blue1Brown — Essence of Linear Algebra',
      url: 'https://www.youtube.com/watch?v=fNk_zzaMoSs',
      content: 'Great geometric intuition for vectors and linear transformations.',
      tags: ['video'],
      pinned: false,
      annotations: [
        {
          id: 'demo_ann_1',
          timestamp: 120,
          text: 'Physics vs CS vs Math view of vectors.',
          createdAt: now - 40000,
        },
        {
          id: 'demo_ann_2',
          timestamp: 310,
          text: 'Vector addition tip-to-tail visualization.',
          createdAt: now - 35000,
        },
      ],
      createdAt: now - 90000,
      updatedAt: now - 45000,
    },
    {
      id: 'demo_audio',
      spaceId: 'demo_project',
      type: 'audio',
      title: 'Sample Voice Memo (Transcribed)',
      fileName: 'lecture-snippet.ogg',
      content: '',
      transcript:
        'Remember to double-check the boundary conditions before applying the Fundamental Theorem of Calculus, and link the final proof to De Morgan’s Theorems in Digital Electronics.',
      tags: ['audio'],
      pinned: false,
      annotations: [
        {
          id: 'demo_ann_aud_1',
          timestamp: 4,
          text: 'Key exam reminder on boundary conditions.',
          createdAt: now - 25000,
        },
      ],
      createdAt: now - 80000,
      updatedAt: now - 40000,
    },
  ];

  return { spaces, items };
}

export async function simulateDemoGemini(params: {
  prompt: string;
  mode: string;
  attachmentDataUrl?: string;
}): Promise<{ reply: string; sources: { title: string; url: string }[] }> {
  await new Promise((resolve) => setTimeout(resolve, 650));

  const p = params.prompt.toLowerCase();
  const isAudio = Boolean(params.attachmentDataUrl?.startsWith('data:audio/'));
  const isImage = Boolean(params.attachmentDataUrl?.startsWith('data:image/'));

  const note =
    '\n\n---\n*Demo mode — simulated reply. Add your own free Gemini API key in **Settings** to run live AI directly from your browser.*';

  if (isAudio || p.includes('transcribe the spoken audio')) {
    return {
      reply:
        'Here is a sample verbatim transcription generated in demo mode. Connect your own Gemini API key in Settings to transcribe real audio files live.' +
        note,
      sources: [],
    };
  }

  if (isImage || p.includes('handwritten') || p.includes('transcribe all text')) {
    return {
      reply:
        `Sample OCR output:\n\n$$\\int_{0}^{1} x^2\\,dx = \\left[\\frac{x^3}{3}\\right]_0^1 = \\frac{1}{3}$$\n\nConnect your own Gemini API key in Settings to transcribe real photos and handwriting.` +
        note,
      sources: [],
    };
  }

  if (p.includes('quiz')) {
    return {
      reply:
        `1. State the **Fundamental Theorem of Calculus** in your own words.\n2. Apply **De Morgan's Theorem** to simplify $\\overline{A + B \\cdot C}$.\n3. What happens in gradient descent if the learning rate $\\eta$ is too large?` +
        note,
      sources: [],
    };
  }

  if (p.includes('formula') || p.includes('latex')) {
    return {
      reply:
        `Key formulas:\n\n$$\\int_a^b f'(x)\\,dx = f(b) - f(a)$$\n\n$$\\overline{A \\cdot B} = \\overline{A} + \\overline{B}$$\n\n$$\\theta_{t+1} = \\theta_t - \\eta \\nabla_\\theta J(\\theta_t)$$` +
        note,
      sources: [],
    };
  }

  if (params.mode === 'web') {
    return {
      reply:
        `In **Web Search** mode, Gemini grounds its answer using live Google Search and attaches clickable source links below — using your own API key in Settings.` +
        note,
      sources: [
        { title: 'Google AI Studio (Get a Free Key)', url: 'https://aistudio.google.com/apikey' },
      ],
    };
  }

  if (params.mode === 'library') {
    return {
      reply:
        `Searching your demo library, I found relevant material in **[Welcome to StudyHub Demo]**, **[De Morgan's Theorems]**, and **[Gradient Descent Update Rule]**.\n\n*(In live mode, Gemini reads every note, transcript, and annotation across your entire library.)*` +
        note,
      sources: [],
    };
  }

  return {
    reply:
      `You asked: *"${params.prompt}"*\n\nIn the live app, Gemini reads your open **note, PDF, audio, or canvas** and responds with clear explanations and LaTeX math.` +
      note,
    sources: [],
  };
}
