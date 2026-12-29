import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus2,
  FileText,
  FolderPlus,
  GitBranch,
  Layers,
  Loader2,
  Maximize2,
  Network,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AppSettings,
  CategoryGroup,
  ItemAiContext,
  Space,
  StudyItem,
  TopicDepth,
} from '../types';
import { askGemini } from '../lib/gemini';
import { t, type AppLanguage } from '../lib/i18n';
import {
  buildTopicTree,
  getItemTopicPath,
  itemMatchesTopicPath,
  type TopicTreeNode,
} from '../lib/graphTree';

interface KnowledgeGraphViewProps {
  spaces: Space[];
  categories: CategoryGroup[];
  items: StudyItem[];
  flattenedSpaces: { space: Space; depth: number }[];
  settings: AppSettings;
  language: AppLanguage;
  onSaveItemsAiContext: (
    updates: Array<{ id: string; aiContext: ItemAiContext }>
  ) => Promise<void> | void;
  onCreateSpace: (data: {
    name: string;
    category: string;
    color: string;
    description: string;
    parentId?: string;
  }) => Promise<Space | void> | void;
  onCreateSketchNote: (data: {
    title: string;
    reason: string;
    domain: string;
    subtopic: string;
    path?: string[];
    depth: TopicDepth;
  }) => Promise<StudyItem | void> | void;
  onOpenSpace: (spaceId: string) => void;
  onOpenItem: (itemId: string) => void;
  onClose?: () => void;
}

type GraphMode = 'concepts' | 'structure';

interface SuggestedTopic {
  id: string;
  title: string;
  depth: TopicDepth;
  reason: string;
  parentNodeId: string;
  domainName: string;
  parentPath: string[];
  created?: boolean;
}

interface GraphNode {
  id: string;
  kind: 'domain' | 'subtopic' | 'space' | 'item' | 'ghost';
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  depth?: TopicDepth;
  counts?: { beginner: number; intermediate: number; advanced: number; total: number };
  itemId?: string;
  spaceId?: string;
  domainName?: string;
  subtopicName?: string;
  topicPath?: string[];
  ghost?: SuggestedTopic;
}

interface GraphEdge {
  id: string;
  from: string;
  to: string;
  kind: 'hierarchy' | 'bridge' | 'ghost';
  label?: string;
}

const DEPTH_META: Record<
  TopicDepth,
  { color: string; bg: string; border: string; text: string; key: 'depthBeginner' | 'depthIntermediate' | 'depthAdvanced' }
> = {
  beginner: {
    color: '#10b981',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/40',
    text: 'text-emerald-300',
    key: 'depthBeginner',
  },
  intermediate: {
    color: '#6366f1',
    bg: 'bg-indigo-500/15',
    border: 'border-indigo-500/40',
    text: 'text-indigo-300',
    key: 'depthIntermediate',
  },
  advanced: {
    color: '#f59e0b',
    bg: 'bg-amber-500/15',
    border: 'border-amber-500/40',
    text: 'text-amber-300',
    key: 'depthAdvanced',
  },
};

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'your', 'have', 'are', 'was',
  'were', 'will', 'what', 'when', 'where', 'how', 'can', 'not', 'but', 'all', 'one', 'two', 'use',
  'para', 'com', 'que', 'uma', 'uns', 'umas', 'dos', 'das', 'por', 'como', 'mais', 'mas', 'nao',
  'não', 'sao', 'são', 'sobre', 'entre', 'isso', 'este', 'esta', 'esse', 'essa', 'seu', 'sua',
  'los', 'las', 'del', 'con', 'por', 'para', 'una', 'unos', 'unas', 'como', 'mas', 'más', 'pero',
  'sobre', 'entre', 'esto', 'esta', 'este', 'http', 'https', 'www', 'com', 'youtube', 'watch',
]);

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractLocalKeywords(item: StudyItem): Set<string> {
  const safeContent =
    item.type === 'canvas' || (item.content || '').startsWith('data:')
      ? ''
      : (item.content || '').slice(0, 600);
  const textParts = [
    item.title,
    ...(item.tags || []),
    ...(item.aiContext?.concepts || []),
    item.aiContext?.domain || '',
    item.aiContext?.subtopic || '',
    safeContent,
    (item.transcript || '').slice(0, 400),
    ...item.annotations.slice(0, 8).map((a) => a.text),
  ];
  const combined = normalizeToken(textParts.join(' '));
  const tokens = combined.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return new Set(tokens);
}

function extractWikiTargets(item: StudyItem): string[] {
  const matches = (item.content || '').match(/\[\[([^\]]+)\]\]/g) || [];
  return matches.map((m) => normalizeToken(m.slice(2, -2)));
}

function buildCompactDigest(item: StudyItem, spaceName: string): string {
  const safeContent =
    item.type === 'canvas' || (item.content || '').startsWith('data:')
      ? ''
      : item.content || '';
  const rawSnippet = [
    safeContent,
    item.transcript || '',
    ...item.annotations.slice(0, 4).map((a) => a.text),
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);

  return JSON.stringify({
    id: item.id,
    title: item.title.slice(0, 80),
    type: item.type,
    section: spaceName.slice(0, 50),
    tags: (item.tags || []).slice(0, 6),
    snippet: rawSnippet,
  });
}

function extractJsonFromReply(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  const firstBrace = candidate.indexOf('{');
  const firstBracket = candidate.indexOf('[');
  let start = -1;
  if (firstBrace >= 0 && firstBracket >= 0) start = Math.min(firstBrace, firstBracket);
  else start = Math.max(firstBrace, firstBracket);
  if (start < 0) throw new Error('No JSON found in AI response.');
  const sliced = candidate.slice(start);
  const endBrace = sliced.lastIndexOf('}');
  const endBracket = sliced.lastIndexOf(']');
  const end = Math.max(endBrace, endBracket);
  if (end < 0) throw new Error('Incomplete JSON in AI response.');
  return JSON.parse(sliced.slice(0, end + 1));
}

function normalizeDepth(raw: unknown): TopicDepth {
  const s = String(raw || '').toLowerCase();
  if (s.includes('adv') || s.includes('avan')) return 'advanced';
  if (s.includes('beg') || s.includes('bas') || s.includes('ini') || s.includes('fund')) {
    return 'beginner';
  }
  return 'intermediate';
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  spaces,
  categories,
  items,
  flattenedSpaces,
  settings,
  language,
  onSaveItemsAiContext,
  onCreateSpace,
  onCreateSketchNote,
  onOpenSpace,
  onOpenItem,
  onClose,
}) => {
  const hasAnyAiContext = useMemo(() => items.some((i) => Boolean(i.aiContext)), [items]);
  const [mode, setMode] = useState<GraphMode>(() => (hasAnyAiContext ? 'concepts' : 'structure'));
  const [filterKey, setFilterKey] = useState<string>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeConceptFilter, setActiveConceptFilter] = useState<string | null>(null);

  // Pan & Zoom state
  const [zoom, setZoom] = useState<number>(0.92);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 40, y: 36 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  // Incremental AI mapping state
  const [mappingBusy, setMappingBusy] = useState(false);
  const [mappingProgress, setMappingProgress] = useState<string | null>(null);
  const [mappingError, setMappingError] = useState<string | null>(null);

  // On-demand AI deepening suggestions (ghost nodes)
  const [suggestions, setSuggestions] = useState<SuggestedTopic[]>([]);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  // Quick create section/subsection form in inspector
  const [newSubName, setNewSubName] = useState('');
  const [newSubParentId, setNewSubParentId] = useState<string>('');
  const [creatingSub, setCreatingSub] = useState(false);

  // Manual concept tag add on selected item
  const [newConceptText, setNewConceptText] = useState('');

  const spaceMap = useMemo(() => new Map(spaces.map((s) => [s.id, s])), [spaces]);
  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const pendingItems = useMemo(
    () =>
      items.filter(
        (i) => !i.aiContext || i.updatedAt > (i.aiContext.sourceUpdatedAt ?? 0)
      ),
    [items]
  );

  // Collect canonical domains / subtopics / concepts from already-analyzed items
  const existingVocabulary = useMemo(() => {
    const domains = new Set<string>();
    const subtopics = new Set<string>();
    const concepts = new Set<string>();
    for (const it of items) {
      if (!it.aiContext) continue;
      if (it.aiContext.domain) domains.add(it.aiContext.domain);
      if (it.aiContext.subtopic) subtopics.add(it.aiContext.subtopic);
      for (const c of it.aiContext.concepts || []) {
        if (c) concepts.add(c);
      }
    }
    return {
      domains: Array.from(domains).slice(0, 40),
      subtopics: Array.from(subtopics).slice(0, 60),
      concepts: Array.from(concepts).slice(0, 80),
    };
  }, [items]);

  // Zero-token cross-section relationship index (shared concepts + tags + wiki-links + local keywords)
  const crossLinks = useMemo(() => {
    const keywordsById = new Map<string, Set<string>>();
    const titleToId = new Map<string, string>();
    for (const it of items) {
      keywordsById.set(it.id, extractLocalKeywords(it));
      titleToId.set(normalizeToken(it.title), it.id);
    }

    const links: Array<{ a: string; b: string; score: number; reasons: string[] }> = [];
    for (let i = 0; i < items.length; i++) {
      const itA = items[i];
      const conceptsA = new Set((itA.aiContext?.concepts || []).map(normalizeToken));
      const tagsA = new Set((itA.tags || []).map(normalizeToken));
      const wikiA = new Set(extractWikiTargets(itA));
      const kwA = keywordsById.get(itA.id)!;

      for (let j = i + 1; j < items.length; j++) {
        const itB = items[j];
        let score = 0;
        const reasons: string[] = [];

        // 1. Direct [[Wiki-link]]
        if (wikiA.has(normalizeToken(itB.title)) || extractWikiTargets(itB).includes(normalizeToken(itA.title))) {
          score += 5;
          reasons.push('Wiki-link');
        }

        // 2. Shared AI concepts
        const sharedConcepts: string[] = [];
        for (const c of itB.aiContext?.concepts || []) {
          if (conceptsA.has(normalizeToken(c))) sharedConcepts.push(c);
        }
        if (sharedConcepts.length > 0) {
          score += sharedConcepts.length * 3;
          reasons.push(...sharedConcepts.slice(0, 2));
        }

        // 3. Shared manual tags
        for (const tg of itB.tags || []) {
          if (tagsA.has(normalizeToken(tg)) && normalizeToken(tg) !== 'syllabus') {
            score += 2;
            if (!reasons.includes(`#${tg}`)) reasons.push(`#${tg}`);
          }
        }

        // 4. Local keyword overlap (for cross-section items without AI tags yet)
        if (itA.spaceId !== itB.spaceId && score < 3) {
          const kwB = keywordsById.get(itB.id)!;
          let overlap = 0;
          const matchedWords: string[] = [];
          for (const w of kwA) {
            if (kwB.has(w)) {
              overlap += 1;
              if (matchedWords.length < 2) matchedWords.push(w);
            }
          }
          if (overlap >= 3) {
            score += Math.min(4, overlap - 1);
            reasons.push(...matchedWords);
          }
        }

        if (score >= 3) {
          links.push({
            a: itA.id,
            b: itB.id,
            score,
            reasons: Array.from(new Set(reasons)).slice(0, 3),
          });
        }
      }
    }
    return links.sort((x, y) => y.score - x.score).slice(0, 120);
  }, [items]);

  // Build deterministic graph layout for current mode & filter
  const { nodes, edges, canvasBounds } = useMemo(() => {
    const outNodes: GraphNode[] = [];
    const outEdges: GraphEdge[] = [];

    const filteredItems = items.filter((it) => {
      if (activeConceptFilter) {
        const norm = normalizeToken(activeConceptFilter);
        const matchConcept = (it.aiContext?.concepts || []).some((c) => normalizeToken(c) === norm);
        const matchTag = (it.tags || []).some((tg) => normalizeToken(tg) === norm);
        if (!matchConcept && !matchTag) return false;
      }
      if (filterKey === 'all') return true;
      if (mode === 'concepts') {
        const dom = it.aiContext?.domain || t(language, 'graphUnmapped');
        return dom === filterKey;
      }
      return it.spaceId === filterKey;
    });

    if (mode === 'concepts') {
      // Recursive multi-level tree: Domain (lvl 0) -> Subtopic (lvl 1) -> ... -> Items
      const tree = buildTopicTree(filteredItems, {
        graphPathOrder: settings.graphPathOrder,
        graphDomainOrder: settings.graphDomainOrder,
        graphSubtopicOrder: settings.graphSubtopicOrder,
      });

      const depthOrder: Record<TopicDepth, number> = {
        beginner: 0,
        intermediate: 1,
        advanced: 2,
      };

      const BASE_X = 40;
      const COL_STEP = 275;
      const ITEM_H = 40;
      const ITEM_GAP = 10;
      const BRANCH_GAP = 22;
      const ROOT_GAP = 38;

      let cursorY = 30;
      const renderedItemIds = new Set<string>();

      const layoutTopicNode = (tNode: TopicTreeNode, parentGraphId: string | null) => {
        const graphNodeId = `topic:${tNode.key}`;
        const nodeX = BASE_X + tNode.level * COL_STEP;
        const nodeW = tNode.level === 0 ? 225 : 220;
        const nodeH = tNode.level === 0 ? 62 : 52;
        const startY = cursorY;

        // 1. Lay out direct items attached to this topic node
        const sortedItems = [...tNode.directItems].sort((a, b) => {
          const da = depthOrder[a.aiContext?.depth || 'intermediate'];
          const db = depthOrder[b.aiContext?.depth || 'intermediate'];
          if (da !== db) return da - db;
          return a.title.localeCompare(b.title);
        });

        for (const it of sortedItems) {
          const d: TopicDepth = it.aiContext?.depth || 'intermediate';
          const itemNodeId = `item:${it.id}`;
          renderedItemIds.add(it.id);
          outNodes.push({
            id: itemNodeId,
            kind: 'item',
            label: it.title,
            sublabel: spaceMap.get(it.spaceId)?.name || t(language, 'sketch'),
            x: BASE_X + (tNode.level + 1) * COL_STEP,
            y: cursorY,
            width: 235,
            height: ITEM_H,
            color: it.aiContext ? DEPTH_META[d].color : '#64748b',
            depth: it.aiContext ? d : undefined,
            itemId: it.id,
            spaceId: it.spaceId,
            domainName: tNode.path[0],
            subtopicName: tNode.path[tNode.path.length - 1],
            topicPath: tNode.path,
          });
          outEdges.push({
            id: `e:${graphNodeId}->${itemNodeId}`,
            from: graphNodeId,
            to: itemNodeId,
            kind: 'hierarchy',
          });
          cursorY += ITEM_H + ITEM_GAP;
        }

        // 2. Recursively lay out child topic branches
        for (const child of tNode.children) {
          layoutTopicNode(child, graphNodeId);
        }

        // 3. Attach any AI ghost suggestions targeting this topic node
        const nodeGhosts = suggestions.filter((g) => g.parentNodeId === graphNodeId && !g.created);
        for (const g of nodeGhosts) {
          const gId = `ghost:${g.id}`;
          outNodes.push({
            id: gId,
            kind: 'ghost',
            label: g.title,
            sublabel: g.reason,
            x: BASE_X + (tNode.level + 1) * COL_STEP,
            y: cursorY,
            width: 230,
            height: 44,
            color: DEPTH_META[g.depth].color,
            depth: g.depth,
            ghost: g,
          });
          outEdges.push({
            id: `e:${graphNodeId}->${gId}`,
            from: graphNodeId,
            to: gId,
            kind: 'ghost',
          });
          cursorY += 54;
        }

        const endY = Math.max(startY + nodeH, cursorY - ITEM_GAP);
        const midY = (startY + endY) / 2 - nodeH / 2;

        outNodes.push({
          id: graphNodeId,
          kind: tNode.level === 0 ? 'domain' : 'subtopic',
          label: tNode.name,
          x: nodeX,
          y: midY,
          width: nodeW,
          height: nodeH,
          color: tNode.level === 0 ? '#818cf8' : tNode.level === 1 ? '#6366f1' : '#38bdf8',
          counts: tNode.counts,
          domainName: tNode.path[0],
          subtopicName: tNode.path[tNode.path.length - 1],
          topicPath: tNode.path,
        });
        if (parentGraphId) {
          outEdges.push({
            id: `e:${parentGraphId}->${graphNodeId}`,
            from: parentGraphId,
            to: graphNodeId,
            kind: 'hierarchy',
          });
        }

        cursorY = endY + (tNode.level === 0 ? ROOT_GAP : BRANCH_GAP);
      };

      for (const root of tree.roots) {
        layoutTopicNode(root, null);
      }

      // Render unmapped items bucket if any match the current filter
      if (tree.unmappedItems.length > 0) {
        const unmappedLabel = t(language, 'graphUnmapped');
        const unmappedNodeId = 'topic:__unmapped__';
        const startY = cursorY;
        const counts = { beginner: 0, intermediate: tree.unmappedItems.length, advanced: 0, total: tree.unmappedItems.length };

        for (const it of tree.unmappedItems) {
          const itemNodeId = `item:${it.id}`;
          renderedItemIds.add(it.id);
          outNodes.push({
            id: itemNodeId,
            kind: 'item',
            label: it.title,
            sublabel: spaceMap.get(it.spaceId)?.name || t(language, 'sketch'),
            x: BASE_X + COL_STEP,
            y: cursorY,
            width: 235,
            height: ITEM_H,
            color: '#64748b',
            itemId: it.id,
            spaceId: it.spaceId,
            domainName: unmappedLabel,
          });
          outEdges.push({
            id: `e:${unmappedNodeId}->${itemNodeId}`,
            from: unmappedNodeId,
            to: itemNodeId,
            kind: 'hierarchy',
          });
          cursorY += ITEM_H + ITEM_GAP;
        }
        const endY = Math.max(startY + 62, cursorY - ITEM_GAP);
        outNodes.push({
          id: unmappedNodeId,
          kind: 'domain',
          label: unmappedLabel,
          x: BASE_X,
          y: (startY + endY) / 2 - 31,
          width: 225,
          height: 62,
          color: '#64748b',
          counts,
          domainName: unmappedLabel,
        });
        cursorY = endY + ROOT_GAP;
      }

      // Cross-branch / cross-section concept bridges
      for (const link of crossLinks) {
        if (!renderedItemIds.has(link.a) || !renderedItemIds.has(link.b)) continue;
        const itemA = itemMap.get(link.a);
        const itemB = itemMap.get(link.b);
        if (!itemA || !itemB) continue;
        const pathA = (getItemTopicPath(itemA) || []).join('/');
        const pathB = (getItemTopicPath(itemB) || []).join('/');
        if (pathA && pathA === pathB && itemA.spaceId === itemB.spaceId) continue;

        outEdges.push({
          id: `bridge:${link.a}<->${link.b}`,
          from: `item:${link.a}`,
          to: `item:${link.b}`,
          kind: 'bridge',
          label: link.reasons[0],
        });
      }
    } else {
      // Structure & Bridges mode: Spaces -> Subsections -> Items + cross-section bridges
      const SPACE_X = 40;
      const ITEM_X = 360;
      const ITEM_H = 40;
      const ITEM_GAP = 10;
      const SPACE_GAP = 28;
      let cursorY = 30;
      const renderedItemIds = new Set<string>();

      const spacesToShow =
        filterKey === 'all'
          ? flattenedSpaces
          : flattenedSpaces.filter(({ space }) => space.id === filterKey);

      for (const { space, depth } of spacesToShow) {
        const spItems = filteredItems.filter((i) => i.spaceId === space.id);
        const spaceNodeId = `space:${space.id}`;
        const spStartY = cursorY;
        const counts = { beginner: 0, intermediate: 0, advanced: 0, total: spItems.length };

        for (const it of spItems) {
          const d: TopicDepth = it.aiContext?.depth || 'intermediate';
          counts[d] += 1;
          const itemNodeId = `item:${it.id}`;
          renderedItemIds.add(it.id);
          outNodes.push({
            id: itemNodeId,
            kind: 'item',
            label: it.title,
            sublabel: it.aiContext
              ? `${it.aiContext.domain} · ${it.aiContext.subtopic}`
              : it.type,
            x: ITEM_X + depth * 24,
            y: cursorY,
            width: 250,
            height: ITEM_H,
            color: it.aiContext ? DEPTH_META[d].color : space.color,
            depth: it.aiContext ? d : undefined,
            itemId: it.id,
            spaceId: space.id,
          });
          outEdges.push({
            id: `e:${spaceNodeId}->${itemNodeId}`,
            from: spaceNodeId,
            to: itemNodeId,
            kind: 'hierarchy',
          });
          cursorY += ITEM_H + ITEM_GAP;
        }

        // Attach any AI ghost suggestions targeting this space
        const spGhosts = suggestions.filter((g) => g.parentNodeId === spaceNodeId && !g.created);
        for (const g of spGhosts) {
          const gId = `ghost:${g.id}`;
          outNodes.push({
            id: gId,
            kind: 'ghost',
            label: g.title,
            sublabel: g.reason,
            x: ITEM_X + depth * 24,
            y: cursorY,
            width: 250,
            height: ITEM_H,
            color: DEPTH_META[g.depth].color,
            depth: g.depth,
            ghost: g,
          });
          outEdges.push({
            id: `e:${spaceNodeId}->${gId}`,
            from: spaceNodeId,
            to: gId,
            kind: 'ghost',
          });
          cursorY += ITEM_H + ITEM_GAP;
        }

        const spEndY = Math.max(spStartY + 54, cursorY - ITEM_GAP);
        const spMidY = (spStartY + spEndY) / 2 - 27;

        outNodes.push({
          id: spaceNodeId,
          kind: 'space',
          label: space.name,
          sublabel:
            depth > 0 ? `↳ ${spaceMap.get(space.parentId || '')?.name || ''}` : undefined,
          x: SPACE_X + depth * 24,
          y: spMidY,
          width: 235,
          height: 54,
          color: space.color,
          counts,
          spaceId: space.id,
        });

        cursorY = spEndY + SPACE_GAP;
      }

      // Cross-section bridges between items in DIFFERENT spaces
      for (const link of crossLinks) {
        if (!renderedItemIds.has(link.a) || !renderedItemIds.has(link.b)) continue;
        const itemA = itemMap.get(link.a);
        const itemB = itemMap.get(link.b);
        if (!itemA || !itemB || itemA.spaceId === itemB.spaceId) continue;
        outEdges.push({
          id: `bridge:${link.a}<->${link.b}`,
          from: `item:${link.a}`,
          to: `item:${link.b}`,
          kind: 'bridge',
          label: link.reasons[0],
        });
      }
    }

    const maxX = outNodes.reduce((acc, n) => Math.max(acc, n.x + n.width + 120), 960);
    const maxY = outNodes.reduce((acc, n) => Math.max(acc, n.y + n.height + 80), 620);
    return {
      nodes: outNodes,
      edges: outEdges,
      canvasBounds: { width: maxX, height: maxY },
    };
  }, [
    items,
    flattenedSpaces,
    mode,
    filterKey,
    activeConceptFilter,
    suggestions,
    crossLinks,
    spaceMap,
    itemMap,
    language,
  ]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;

  // Reset filter when switching modes
  useEffect(() => {
    setFilterKey('all');
  }, [mode]);

  // Pre-fill parent space for quick subsection creation when a node is selected
  useEffect(() => {
    if (!selectedNode) return;
    if (selectedNode.spaceId) {
      setNewSubParentId(selectedNode.spaceId);
    } else if (selectedNode.kind === 'domain' || selectedNode.kind === 'subtopic') {
      // Pick the most common spaceId among items in this topic
      const matching = items.filter(
        (i) =>
          (i.aiContext?.domain || t(language, 'graphUnmapped')) === selectedNode.domainName &&
          (!selectedNode.subtopicName || i.aiContext?.subtopic === selectedNode.subtopicName)
      );
      if (matching[0]?.spaceId) setNewSubParentId(matching[0].spaceId);
    }
  }, [selectedNodeId]);

  const handleRunIncrementalAiMap = async (forceAll = false) => {
    const targets = forceAll ? items : pendingItems;
    if (targets.length === 0) return;
    setMappingBusy(true);
    setMappingError(null);

    try {
      const BATCH_SIZE = 20;
      const vocabPaths = new Set<string>(
        items
          .map((it) => getItemTopicPath(it))
          .filter((p): p is string[] => Boolean(p && p.length > 0))
          .map((p) => p.join(' > '))
      );
      const vocabConcepts = new Set(existingVocabulary.concepts);
      const allUpdates: Array<{ id: string; aiContext: ItemAiContext }> = [];

      const langLabel =
        language === 'pt' ? 'Portuguese' : language === 'es' ? 'Spanish' : 'English';

      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const batch = targets.slice(i, i + BATCH_SIZE);
        setMappingProgress(
          `${Math.min(i + batch.length, targets.length)} / ${targets.length}`
        );

        const digests = batch
          .map((it) => buildCompactDigest(it, spaceMap.get(it.spaceId)?.name || 'Sketch'))
          .join('\n');

        const prompt = `Analyze these StudyHub study items and classify each one into an organic, flexible multi-level Knowledge Graph by topic path, study depth, and cross-cutting concepts.

RULES:
- Reply ONLY with a valid JSON object: {"items": [{"id": "...", "path": ["Area", "Topic", ...], "depth": "beginner"|"intermediate"|"advanced", "concepts": ["...", "..."]}]}
- Use ${langLabel} for path segments and concept names (keep established technical acronyms like SCADA, CLP, PLC, TCP/IP, LaTeX as-is).
- "path": array of 2 to 4 concise strings (each 1-4 words) ordered from broad domain to specific topic.
  - Keep broad or lightly covered subjects concise at 2 levels (e.g. ["Proxmox", "Virtualização"]).
  - Only branch into 3 or 4 levels when a subject genuinely has deeper specialization or multiple sub-areas (e.g. ["Automação Industrial", "Redes Industriais", "Protocolos", "Modbus TCP"]).
- Reuse prefixes and names from EXISTING PATHS and CONCEPTS below whenever the meaning matches (to keep the tree cohesive without duplicates), and freely create new branches when a new topic appears.
- "depth": "beginner" (intro/overview/definitions), "intermediate" (application/methods/exercises), or "advanced" (deep theory/architecture/research/edge cases).
- "concepts": 2 to 4 concise key concepts for cross-section linking.

EXISTING PATHS (prefer extending or reusing when matching):
${JSON.stringify(Array.from(vocabPaths).slice(0, 60))}
EXISTING CONCEPTS:
${JSON.stringify(Array.from(vocabConcepts).slice(0, 80))}`;

        const res = await askGemini({
          prompt,
          mode: 'library',
          contextText: digests,
          settings,
        });

        const parsed = extractJsonFromReply(res.reply) as {
          items?: Array<{
            id?: string;
            path?: string[];
            domain?: string;
            subtopic?: string;
            depth?: string;
            concepts?: string[];
          }>;
        };

        const list = Array.isArray(parsed) ? parsed : parsed?.items || [];
        const now = Date.now();
        for (const entry of list) {
          if (!entry?.id) continue;
          const orig = itemMap.get(entry.id);
          if (!orig) continue;
          const fallbackDomain = spaceMap.get(orig.spaceId)?.name || 'General';
          let path: string[] = [];
          if (Array.isArray(entry.path) && entry.path.length > 0) {
            path = entry.path
              .map((s: unknown) => String(s || '').trim())
              .filter(Boolean)
              .slice(0, 4);
          }
          if (path.length === 0) {
            const dom = String(entry.domain || '').trim() || fallbackDomain;
            const sub = String(entry.subtopic || '').trim();
            path = sub && sub !== dom ? [dom, sub] : [dom];
          }
          const domain = path[0];
          const subtopic = path[path.length - 1];
          const depth = normalizeDepth(entry.depth);
          const concepts: string[] = Array.isArray(entry.concepts)
            ? entry.concepts
                .map((c: unknown) => String(c || '').trim())
                .filter(Boolean)
                .slice(0, 5)
            : [];

          vocabPaths.add(path.join(' > '));
          concepts.forEach((c: string) => vocabConcepts.add(c));

          allUpdates.push({
            id: orig.id,
            aiContext: {
              domain,
              subtopic,
              path,
              depth,
              concepts,
              analyzedAt: now,
              sourceUpdatedAt: orig.updatedAt,
            },
          });
        }
      }

      if (allUpdates.length > 0) {
        await onSaveItemsAiContext(allUpdates);
        setMode('concepts');
      }
    } catch (err: any) {
      setMappingError(err?.message || 'Failed to map topics with AI.');
    } finally {
      setMappingBusy(false);
      setMappingProgress(null);
    }
  };

  const handleSuggestDeepening = async (node: GraphNode) => {
    setSuggestBusy(true);
    setSuggestError(null);
    try {
      const langLabel =
        language === 'pt' ? 'Portuguese' : language === 'es' ? 'Spanish' : 'English';

      const formatCoverage = (list: StudyItem[]) => {
        let beg = 0;
        let mid = 0;
        let adv = 0;
        for (const it of list) {
          const d = it.aiContext?.depth;
          if (d === 'beginner') beg += 1;
          else if (d === 'advanced') adv += 1;
          else if (d === 'intermediate') mid += 1;
        }
        return `Depth coverage: ${beg} beginner/foundations, ${mid} intermediate, ${adv} advanced`;
      };

      let contextSummary = '';
      if (node.kind === 'domain' || node.kind === 'subtopic') {
        const targetPath = node.topicPath || (node.domainName ? [node.domainName] : []);
        const matching =
          targetPath.length > 0 && node.domainName !== t(language, 'graphUnmapped')
            ? items.filter((i) => itemMatchesTopicPath(i, targetPath))
            : items.filter((i) => !i.aiContext);
        const childBranches = Array.from(
          new Set(
            matching
              .map((m) => getItemTopicPath(m))
              .filter((p): p is string[] => Boolean(p && p.length > targetPath.length))
              .map((p) => p.slice(targetPath.length).join(' > '))
          )
        );
        const coveredConcepts = Array.from(
          new Set(matching.flatMap((m) => m.aiContext?.concepts || []).filter(Boolean))
        ).slice(0, 30);
        contextSummary = [
          `Target branch path: ${targetPath.join(' > ') || node.label}`,
          formatCoverage(matching),
          `Existing sub-branches: ${childBranches.join(', ') || 'None'}`,
          coveredConcepts.length > 0
            ? `Already covered concepts: ${coveredConcepts.join(', ')}`
            : '',
          `Existing study items (${matching.length}):`,
          ...matching
            .slice(0, 25)
            .map((m) => `- [${m.aiContext?.depth || 'intermediate'}] ${m.title}`),
        ]
          .filter(Boolean)
          .join('\n');
      } else if (node.kind === 'space' && node.spaceId) {
        const spItems = items.filter((i) => i.spaceId === node.spaceId);
        const childSpaces = spaces.filter((s) => s.parentId === node.spaceId);
        const coveredConcepts = Array.from(
          new Set(spItems.flatMap((m) => m.aiContext?.concepts || []).filter(Boolean))
        ).slice(0, 30);
        contextSummary = [
          `Target section: ${node.label}`,
          formatCoverage(spItems),
          `Existing subsections: ${childSpaces.map((s) => s.name).join(', ') || 'None'}`,
          coveredConcepts.length > 0
            ? `Already covered concepts: ${coveredConcepts.join(', ')}`
            : '',
          `Existing study items (${spItems.length}):`,
          ...spItems
            .slice(0, 25)
            .map((m) =>
              m.aiContext ? `- [${m.aiContext.depth}] ${m.title}` : `- ${m.title}`
            ),
        ]
          .filter(Boolean)
          .join('\n');
      }

      const prompt = `Based on the student's current study coverage below, suggest 4 high-value next subtopics:
- If the student has intermediate/advanced items but few or zero beginner/foundations items, include 1-2 essential prerequisite/foundational topics ("depth": "beginner") to strengthen their base, alongside next-level intermediate/advanced deepening topics.
- Otherwise, suggest a logical progression that fills knowledge gaps and deepens mastery.

Reply ONLY with valid JSON:
{"suggestions": [{"title": "Short subtopic name (2-5 words)", "depth": "beginner"|"intermediate"|"advanced", "reason": "One concise sentence explaining whether this strengthens foundations or deepens mastery"}]}

Respond in ${langLabel}. Do NOT repeat existing subtopics, concepts already mastered, or items.`;

      const res = await askGemini({
        prompt,
        mode: 'library',
        contextText: contextSummary,
        settings,
      });

      const parsed = extractJsonFromReply(res.reply) as {
        suggestions?: Array<{ title?: string; depth?: string; reason?: string }>;
      };
      const rawList = Array.isArray(parsed) ? parsed : parsed?.suggestions || [];
      const resolvedDomain =
        node.domainName && node.domainName !== t(language, 'graphUnmapped')
          ? node.domainName
          : node.label;
      const resolvedParentPath =
        node.topicPath && node.topicPath.length > 0 ? node.topicPath : [resolvedDomain];
      const created: SuggestedTopic[] = rawList
        .filter((s) => s?.title)
        .slice(0, 5)
        .map((s, idx) => ({
          id: `${node.id}_sug_${Date.now()}_${idx}`,
          title: String(s.title).trim(),
          depth: normalizeDepth(s.depth),
          reason: String(s.reason || '').trim(),
          parentNodeId: node.id,
          domainName: resolvedDomain,
          parentPath: resolvedParentPath,
        }));

      setSuggestions((prev) => [
        ...prev.filter((p) => p.parentNodeId !== node.id),
        ...created,
      ]);
    } catch (err: any) {
      setSuggestError(err?.message || 'Failed to generate topic suggestions.');
    } finally {
      setSuggestBusy(false);
    }
  };

  const handleCreateFromSuggestion = async (sug: SuggestedTopic) => {
    const parentSpace = newSubParentId ? spaceMap.get(newSubParentId) : undefined;
    const category = parentSpace?.category || categories[0]?.id || 'topic';
    const color = parentSpace?.color || DEPTH_META[sug.depth].color;
    await onCreateSpace({
      name: sug.title,
      category,
      color,
      description: sug.reason,
      parentId: parentSpace?.id || undefined,
    });
    setSuggestions((prev) =>
      prev.map((s) => (s.id === sug.id ? { ...s, created: true } : s))
    );
  };

  const handleCreateSketchNoteFromSuggestion = async (sug: SuggestedTopic) => {
    const nextPath = [...sug.parentPath, sug.title].slice(0, 4);
    await onCreateSketchNote({
      title: sug.title,
      reason: sug.reason,
      domain: nextPath[0] || sug.domainName,
      subtopic: nextPath[nextPath.length - 1] || sug.title,
      path: nextPath,
      depth: sug.depth,
    });
    setSuggestions((prev) =>
      prev.map((s) => (s.id === sug.id ? { ...s, created: true } : s))
    );
  };

  const handleQuickCreateSubsection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSubName.trim();
    if (!trimmed) return;
    setCreatingSub(true);
    try {
      const parentSpace = newSubParentId ? spaceMap.get(newSubParentId) : undefined;
      await onCreateSpace({
        name: trimmed,
        category: parentSpace?.category || categories[0]?.id || 'topic',
        color: parentSpace?.color || '#6366f1',
        description: '',
        parentId: parentSpace?.id || undefined,
      });
      setNewSubName('');
    } finally {
      setCreatingSub(false);
    }
  };

  const handleUpdateItemConcepts = async (item: StudyItem, nextConcepts: string[]) => {
    const base: ItemAiContext = item.aiContext || {
      domain: spaceMap.get(item.spaceId)?.name || 'General',
      subtopic: spaceMap.get(item.spaceId)?.name || 'General',
      depth: 'intermediate',
      concepts: [],
      analyzedAt: Date.now(),
      sourceUpdatedAt: item.updatedAt,
    };
    await onSaveItemsAiContext([
      {
        id: item.id,
        aiContext: {
          ...base,
          concepts: nextConcepts,
          analyzedAt: Date.now(),
        },
      },
    ]);
  };

  const handleUpdateItemDepth = async (item: StudyItem, depth: TopicDepth) => {
    const base: ItemAiContext = item.aiContext || {
      domain: spaceMap.get(item.spaceId)?.name || 'General',
      subtopic: spaceMap.get(item.spaceId)?.name || 'General',
      depth,
      concepts: [],
      analyzedAt: Date.now(),
      sourceUpdatedAt: item.updatedAt,
    };
    await onSaveItemsAiContext([
      {
        id: item.id,
        aiContext: {
          ...base,
          depth,
          analyzedAt: Date.now(),
        },
      },
    ]);
  };

  // Panning handlers
  const handlePointerDownCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-graph-node="true"]')) return;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
  };

  const handlePointerUpCanvas = () => {
    setIsPanning(false);
    panStartRef.current = null;
  };

  const handleWheelCanvas = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    setZoom((z) => Math.min(1.8, Math.max(0.45, Number((z + delta).toFixed(2)))));
  };

  // Available filter options for dropdown
  const domainFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      set.add(it.aiContext?.domain || t(language, 'graphUnmapped'));
    }
    return Array.from(set).sort();
  }, [items, language]);

  // Compute inspector data for the selected node
  const inspectorItems = useMemo(() => {
    if (!selectedNode) return [];
    if (selectedNode.kind === 'domain' || selectedNode.kind === 'subtopic') {
      if (selectedNode.topicPath && selectedNode.topicPath.length > 0) {
        return items.filter((i) => itemMatchesTopicPath(i, selectedNode.topicPath!));
      }
      if (selectedNode.domainName === t(language, 'graphUnmapped')) {
        return items.filter((i) => !i.aiContext);
      }
    }
    if (selectedNode.kind === 'space' && selectedNode.spaceId) {
      return items.filter((i) => i.spaceId === selectedNode.spaceId);
    }
    return [];
  }, [selectedNode, items, language]);

  const relatedItemsForSelected = useMemo(() => {
    if (!selectedNode?.itemId) return [];
    const targetId = selectedNode.itemId;
    return crossLinks
      .filter((l) => l.a === targetId || l.b === targetId)
      .map((l) => ({
        item: itemMap.get(l.a === targetId ? l.b : l.a),
        reasons: l.reasons,
      }))
      .filter((x): x is { item: StudyItem; reasons: string[] } => Boolean(x.item));
  }, [selectedNode, crossLinks, itemMap]);

  const nodeSuggestions = useMemo(
    () => (selectedNode ? suggestions.filter((s) => s.parentNodeId === selectedNode.id) : []),
    [selectedNode, suggestions]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface">
      {/* Header Bar */}
      <div className="shrink-0 px-5 py-3.5 border-b border-surface-border bg-surface-raised/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Network className="w-5 h-5 text-indigo-400" />
            <h1 className="text-base font-bold text-slate-100">
              {t(language, 'knowledgeGraph')}
            </h1>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center p-0.5 rounded-lg bg-surface border border-surface-border">
            <button
              type="button"
              onClick={() => setMode('concepts')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                mode === 'concepts'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {t(language, 'graphModeConcepts')}
            </button>
            <button
              type="button"
              onClick={() => setMode('structure')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                mode === 'structure'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              {t(language, 'graphModeStructure')}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Domain / Space Filter */}
          <select
            value={filterKey}
            onChange={(e) => setFilterKey(e.target.value)}
            className="rounded-lg bg-surface border border-surface-border px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 max-w-[200px]"
          >
            <option value="all">
              {mode === 'concepts' ? t(language, 'allDomains') : t(language, 'allSections')}
            </option>
            {mode === 'concepts'
              ? domainFilterOptions.map((dom) => (
                  <option key={dom} value={dom}>
                    {dom}
                  </option>
                ))
              : flattenedSpaces.map(({ space: s, depth }) => (
                  <option key={s.id} value={s.id}>
                    {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                    {s.name}
                  </option>
                ))}
          </select>

          {/* Active concept filter chip */}
          {activeConceptFilter && (
            <button
              type="button"
              onClick={() => setActiveConceptFilter(null)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-500/30 transition"
            >
              <Tag className="w-3 h-3" />
              {activeConceptFilter}
              <X className="w-3 h-3" />
            </button>
          )}

          {/* Incremental AI Mapping button */}
          <button
            type="button"
            disabled={mappingBusy || items.length === 0}
            onClick={() => void handleRunIncrementalAiMap(pendingItems.length === 0)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-50 ${
              pendingItems.length > 0
                ? 'bg-indigo-500 hover:bg-indigo-400 text-white'
                : 'bg-surface border border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white'
            }`}
            title={
              pendingItems.length > 0
                ? t(language, 'graphMapNewTooltip')
                : t(language, 'graphRemapAllTooltip')
            }
          >
            {mappingBusy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {mappingProgress || t(language, 'graphMapping')}
              </>
            ) : pendingItems.length > 0 ? (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {t(language, 'graphMapNew')} ({pendingItems.length})
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                {t(language, 'graphSynced')}
              </>
            )}
          </button>

          {/* Zoom Controls */}
          <div className="flex items-center rounded-lg bg-surface border border-surface-border overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.12).toFixed(2))))}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-surface-hover transition"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(0.92);
                setPan({ x: 40, y: 36 });
              }}
              className="px-2 py-1 text-[11px] font-mono text-slate-300 hover:text-white hover:bg-surface-hover transition"
              title="Reset view"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.12).toFixed(2))))}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-surface-hover transition"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-surface border border-surface-border text-slate-400 hover:text-white hover:bg-surface-hover transition"
              title={t(language, 'close')}
              aria-label={t(language, 'close')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Depth Legend + Status Banner */}
      <div className="shrink-0 px-5 py-1.5 border-b border-surface-border bg-surface-raised/20 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            {t(language, 'depthBeginner')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
            {t(language, 'depthIntermediate')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            {t(language, 'depthAdvanced')}
          </span>
          <span className="inline-flex items-center gap-1.5 ml-2">
            <span className="w-4 border-t border-dashed border-emerald-400" />
            {t(language, 'graphCrossLink')}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {mappingError && <span className="text-rose-400">{mappingError}</span>}
          <span>
            {items.filter((i) => i.aiContext).length}/{items.length}{' '}
            {t(language, 'graphMappedCount')}
          </span>
        </div>
      </div>

      {/* Main Split: Interactive SVG Graph + Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Interactive Canvas */}
        <div
          className={`flex-1 min-w-0 relative overflow-hidden select-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          onPointerDown={handlePointerDownCanvas}
          onPointerMove={handlePointerMoveCanvas}
          onPointerUp={handlePointerUpCanvas}
          onPointerLeave={handlePointerUpCanvas}
          onWheel={handleWheelCanvas}
        >
          {nodes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
              <Network className="w-10 h-10 text-indigo-400/60" />
              <p className="text-sm font-medium text-slate-200">
                {t(language, 'graphEmpty')}
              </p>
            </div>
          ) : (
            <svg className="w-full h-full">
              <defs>
                <pattern
                  id="sh-graph-dots"
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="2" cy="2" r="1" fill="rgba(148,163,184,0.14)" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#sh-graph-dots)" />

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {/* Edges */}
                {edges.map((edge) => {
                  const a = nodeById.get(edge.from);
                  const b = nodeById.get(edge.to);
                  if (!a || !b) return null;

                  const isHighlighted =
                    selectedNodeId === edge.from || selectedNodeId === edge.to;

                  if (edge.kind === 'bridge') {
                    // Right-side arc connecting related items across different branches
                    const x1 = a.x + a.width;
                    const y1 = a.y + a.height / 2;
                    const x2 = b.x + b.width;
                    const y2 = b.y + b.height / 2;
                    const dist = Math.abs(y2 - y1);
                    const curveOffset = Math.min(180, Math.max(45, dist * 0.28));
                    const d = `M ${x1} ${y1} C ${x1 + curveOffset} ${y1}, ${x2 + curveOffset} ${y2}, ${x2} ${y2}`;
                    return (
                      <path
                        key={edge.id}
                        d={d}
                        fill="none"
                        stroke={isHighlighted ? '#34d399' : 'rgba(52, 211, 153, 0.32)'}
                        strokeWidth={isHighlighted ? 2.2 : 1.3}
                        strokeDasharray="5 4"
                      />
                    );
                  }

                  const x1 = a.x + a.width;
                  const y1 = a.y + a.height / 2;
                  const x2 = b.x;
                  const y2 = b.y + b.height / 2;
                  const midX = (x1 + x2) / 2;
                  const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

                  return (
                    <path
                      key={edge.id}
                      d={d}
                      fill="none"
                      stroke={
                        edge.kind === 'ghost'
                          ? 'rgba(129, 140, 248, 0.6)'
                          : isHighlighted
                          ? '#818cf8'
                          : 'rgba(148, 163, 184, 0.28)'
                      }
                      strokeWidth={isHighlighted ? 2 : 1.4}
                      strokeDasharray={edge.kind === 'ghost' ? '4 4' : undefined}
                    />
                  );
                })}

                {/* Nodes */}
                {nodes.map((node) => {
                  const isSelected = selectedNodeId === node.id;
                  const isGhost = node.kind === 'ghost';

                  return (
                    <g
                      key={node.id}
                      data-graph-node="true"
                      transform={`translate(${node.x}, ${node.y})`}
                      onClick={() => setSelectedNodeId(node.id)}
                      onDoubleClick={() => {
                        if (node.itemId) onOpenItem(node.itemId);
                        else if (node.spaceId) onOpenSpace(node.spaceId);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        width={node.width}
                        height={node.height}
                        rx={10}
                        fill={
                          isGhost
                            ? 'rgba(99, 102, 241, 0.08)'
                            : isSelected
                            ? 'rgba(99, 102, 241, 0.18)'
                            : 'var(--bg-surface-raised, #18181b)'
                        }
                        stroke={isSelected ? '#818cf8' : node.color}
                        strokeWidth={isSelected ? 2 : 1.2}
                        strokeDasharray={isGhost ? '5 3' : undefined}
                        strokeOpacity={isSelected ? 1 : 0.65}
                      />

                      {/* Left color indicator bar */}
                      <rect
                        x={0}
                        y={0}
                        width={4}
                        height={node.height}
                        rx={2}
                        fill={node.color}
                      />

                      {/* Title */}
                      <text
                        x={14}
                        y={node.sublabel || node.counts ? 21 : node.height / 2 + 4}
                        fill="var(--text-primary, #f1f5f9)"
                        fontSize={node.kind === 'domain' ? 13 : 12}
                        fontWeight={node.kind === 'item' ? 500 : 600}
                      >
                        {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                      </text>

                      {/* Subtitle (for items / ghost nodes / spaces) */}
                      {node.sublabel && (
                        <text
                          x={14}
                          y={35}
                          fill="var(--text-muted, #94a3b8)"
                          fontSize={10}
                        >
                          {node.sublabel.length > 32
                            ? `${node.sublabel.slice(0, 31)}…`
                            : node.sublabel}
                        </text>
                      )}

                      {/* Depth distribution mini-bar (for Domain / Subtopic / Space) */}
                      {node.counts && node.counts.total > 0 && (
                        <g transform={`translate(14, ${node.height - 14})`}>
                          {(() => {
                            const barW = node.width - 54;
                            const { beginner, intermediate, advanced, total } = node.counts!;
                            const wBeg = (beginner / total) * barW;
                            const wInt = (intermediate / total) * barW;
                            const wAdv = (advanced / total) * barW;
                            return (
                              <>
                                <rect
                                  x={0}
                                  y={0}
                                  width={barW}
                                  height={5}
                                  rx={2.5}
                                  fill="rgba(148,163,184,0.18)"
                                />
                                {wBeg > 0 && (
                                  <rect
                                    x={0}
                                    y={0}
                                    width={wBeg}
                                    height={5}
                                    rx={2.5}
                                    fill="#10b981"
                                  />
                                )}
                                {wInt > 0 && (
                                  <rect
                                    x={wBeg}
                                    y={0}
                                    width={wInt}
                                    height={5}
                                    fill="#6366f1"
                                  />
                                )}
                                {wAdv > 0 && (
                                  <rect
                                    x={wBeg + wInt}
                                    y={0}
                                    width={wAdv}
                                    height={5}
                                    rx={2.5}
                                    fill="#f59e0b"
                                  />
                                )}
                                <text
                                  x={barW + 8}
                                  y={5}
                                  fill="var(--text-muted, #94a3b8)"
                                  fontSize={10}
                                  fontFamily="monospace"
                                >
                                  ({total})
                                </text>
                              </>
                            );
                          })()}
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          {/* Subtle bottom-left hint */}
          <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-surface-raised/80 border border-surface-border text-[10px] text-slate-400">
            {t(language, 'graphPanZoomHint')} · {canvasBounds.width > 0 ? `${nodes.length} nodes` : ''}
          </div>
        </div>

        {/* Right Inspector Panel */}
        <aside className="w-80 shrink-0 border-l border-surface-border bg-surface-raised/50 flex flex-col min-h-0 overflow-y-auto p-4 space-y-4">
          {!selectedNode ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Maximize2 className="w-3.5 h-3.5 text-indigo-400" />
                {t(language, 'graphOverview')}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {t(language, 'graphEmptyInspectorHint')}
              </p>

              {/* Top Concept Tags across library */}
              {existingVocabulary.concepts.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {t(language, 'graphTopConcepts')}
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {existingVocabulary.concepts.slice(0, 24).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          setActiveConceptFilter((prev) => (prev === c ? null : c))
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] border transition ${
                          activeConceptFilter === c
                            ? 'bg-indigo-500/25 border-indigo-500/50 text-indigo-200'
                            : 'bg-surface border-surface-border text-slate-300 hover:border-indigo-500/40'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : selectedNode.kind === 'ghost' && selectedNode.ghost ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  {t(language, 'graphAiSuggestion')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] border ${
                    DEPTH_META[selectedNode.ghost.depth].bg
                  } ${DEPTH_META[selectedNode.ghost.depth].border} ${
                    DEPTH_META[selectedNode.ghost.depth].text
                  }`}
                >
                  {t(language, DEPTH_META[selectedNode.ghost.depth].key)}
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-100">{selectedNode.ghost.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {selectedNode.ghost.reason}
              </p>

              <button
                type="button"
                disabled={selectedNode.ghost.created}
                onClick={() => void handleCreateSketchNoteFromSuggestion(selectedNode.ghost!)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                {selectedNode.ghost.created
                  ? t(language, 'graphCreated')
                  : `+ ${t(language, 'graphCreateNoteInSketch')}`}
              </button>

              <div className="space-y-1.5 pt-2 border-t border-surface-border">
                <label className="text-[11px] text-slate-400">
                  {t(language, 'graphParentSection')}
                </label>
                <select
                  value={newSubParentId}
                  onChange={(e) => setNewSubParentId(e.target.value)}
                  className="w-full rounded-lg bg-surface border border-surface-border px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="">{t(language, 'graphRootSection')}</option>
                  {flattenedSpaces.map(({ space: s, depth }) => (
                    <option key={s.id} value={s.id}>
                      {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={selectedNode.ghost.created}
                onClick={() => void handleCreateFromSuggestion(selectedNode.ghost!)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium bg-surface border border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white transition disabled:opacity-50"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                {t(language, 'graphCreateSubsection')}
              </button>
            </div>
          ) : selectedNode.kind === 'item' && selectedNode.itemId ? (
            (() => {
              const item = itemMap.get(selectedNode.itemId!);
              if (!item) return null;
              const currentDepth: TopicDepth = item.aiContext?.depth || 'intermediate';
              return (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {spaceMap.get(item.spaceId)?.name || t(language, 'sketch')}
                    </span>
                    <h3 className="text-sm font-bold text-slate-100">{item.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenItem(item.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {t(language, 'graphOpenFile')}
                  </button>

                  {/* Depth selector */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {t(language, 'graphDepthLevel')}
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['beginner', 'intermediate', 'advanced'] as TopicDepth[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => void handleUpdateItemDepth(item, d)}
                          className={`py-1 rounded-md text-[11px] font-medium border transition ${
                            currentDepth === d
                              ? `${DEPTH_META[d].bg} ${DEPTH_META[d].border} ${DEPTH_META[d].text}`
                              : 'bg-surface border-surface-border text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {t(language, DEPTH_META[d].key)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Concept tags (editable) */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {t(language, 'graphConceptTags')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(item.aiContext?.concepts || []).map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-surface border border-surface-border text-slate-200"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveConceptFilter(c)}
                            className="hover:text-indigo-300"
                          >
                            {c}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateItemConcepts(
                                item,
                                (item.aiContext?.concepts || []).filter((x) => x !== c)
                              )
                            }
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const val = newConceptText.trim();
                        if (!val) return;
                        const existing = item.aiContext?.concepts || [];
                        if (!existing.includes(val)) {
                          void handleUpdateItemConcepts(item, [...existing, val]);
                        }
                        setNewConceptText('');
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={newConceptText}
                        onChange={(e) => setNewConceptText(e.target.value)}
                        placeholder={t(language, 'graphAddConceptPlaceholder')}
                        className="flex-1 rounded-md bg-surface border border-surface-border px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 rounded-md bg-surface border border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>

                  {/* Related Cross-Section Items */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {t(language, 'graphRelatedItems')} ({relatedItemsForSelected.length})
                    </span>
                    {relatedItemsForSelected.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">
                        {t(language, 'graphNoRelatedYet')}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {relatedItemsForSelected.map(({ item: rel, reasons }) => (
                          <button
                            key={rel.id}
                            type="button"
                            onClick={() => onOpenItem(rel.id)}
                            className="w-full text-left p-2 rounded-lg bg-surface border border-surface-border hover:border-indigo-500/40 transition space-y-1"
                          >
                            <div className="text-xs font-medium text-slate-100 truncate">
                              {rel.title}
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                              <span className="truncate">
                                {spaceMap.get(rel.spaceId)?.name || t(language, 'sketch')}
                              </span>
                              <span className="text-emerald-300 shrink-0">
                                {reasons.join(' · ')}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            /* Domain / Subtopic / Space Inspector */
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                  {selectedNode.kind === 'domain'
                    ? t(language, 'graphDomain')
                    : selectedNode.kind === 'subtopic'
                    ? selectedNode.domainName
                    : t(language, 'graphSection')}
                </span>
                <h3 className="text-sm font-bold text-slate-100">{selectedNode.label}</h3>
              </div>

              {/* Depth breakdown */}
              {selectedNode.counts && (
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  {(['beginner', 'intermediate', 'advanced'] as TopicDepth[]).map((d) => (
                    <div
                      key={d}
                      className={`rounded-lg border p-1.5 ${DEPTH_META[d].bg} ${DEPTH_META[d].border}`}
                    >
                      <div className={`text-sm font-bold font-mono ${DEPTH_META[d].text}`}>
                        {selectedNode.counts![d]}
                      </div>
                      <div className="text-[10px] text-slate-300">
                        {t(language, DEPTH_META[d].key)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Actions: Open Space + Suggest Deepening with AI */}
              <div className="flex flex-col gap-2">
                {selectedNode.spaceId && (
                  <button
                    type="button"
                    onClick={() => onOpenSpace(selectedNode.spaceId!)}
                    className="w-full py-1.5 rounded-lg text-xs font-medium bg-surface border border-surface-border text-slate-200 hover:border-indigo-500/40 hover:text-white transition"
                  >
                    {t(language, 'graphOpenSection')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={suggestBusy}
                  onClick={() => void handleSuggestDeepening(selectedNode)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition disabled:opacity-50"
                >
                  {suggestBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {t(language, 'graphSuggestDeepening')}
                </button>
                {suggestError && <p className="text-[11px] text-rose-400">{suggestError}</p>}
              </div>

              {/* AI Suggested Next Topics */}
              {nodeSuggestions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                    {t(language, 'graphSuggestedTopics')}
                  </h4>
                  <div className="space-y-2">
                    {nodeSuggestions.map((sug) => (
                      <div
                        key={sug.id}
                        className="rounded-lg border border-dashed border-indigo-500/40 bg-indigo-500/5 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            {sug.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] shrink-0 border ${
                              DEPTH_META[sug.depth].bg
                            } ${DEPTH_META[sug.depth].border} ${DEPTH_META[sug.depth].text}`}
                          >
                            {t(language, DEPTH_META[sug.depth].key)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">{sug.reason}</p>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            disabled={sug.created}
                            onClick={() => void handleCreateSketchNoteFromSuggestion(sug)}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[11px] font-medium bg-indigo-500 hover:bg-indigo-400 text-white transition disabled:opacity-50"
                          >
                            <FilePlus2 className="w-3 h-3" />
                            {sug.created
                              ? t(language, 'graphCreated')
                              : `+ ${t(language, 'graphCreateNoteInSketch')}`}
                          </button>
                          <button
                            type="button"
                            disabled={sug.created}
                            onClick={() => void handleCreateFromSuggestion(sug)}
                            className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[11px] font-medium bg-surface border border-surface-border text-slate-300 hover:text-white hover:border-indigo-500/40 transition disabled:opacity-50"
                            title={t(language, 'graphCreateSubsection')}
                          >
                            <FolderPlus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Create Section / Subsection */}
              <form
                onSubmit={(e) => void handleQuickCreateSubsection(e)}
                className="space-y-2 pt-2 border-t border-surface-border"
              >
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {t(language, 'graphCreateSubsection')}
                </h4>
                <select
                  value={newSubParentId}
                  onChange={(e) => setNewSubParentId(e.target.value)}
                  className="w-full rounded-md bg-surface border border-surface-border px-2 py-1 text-xs text-slate-200"
                >
                  <option value="">{t(language, 'graphRootSection')}</option>
                  {flattenedSpaces.map(({ space: s, depth }) => (
                    <option key={s.id} value={s.id}>
                      {depth > 0 ? `${'  '.repeat(depth)}↳ ` : ''}
                      {s.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder={t(language, 'graphNewSubsectionPlaceholder')}
                    className="flex-1 rounded-md bg-surface border border-surface-border px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={creatingSub || !newSubName.trim()}
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-500 hover:bg-indigo-400 text-white disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              {/* Files in this Topic / Section */}
              <div className="space-y-2 pt-2 border-t border-surface-border">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {t(language, 'graphFilesInTopic')} ({inspectorItems.length})
                </h4>
                <div className="space-y-1.5">
                  {inspectorItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => onOpenItem(it.id)}
                      className="w-full text-left p-2 rounded-lg bg-surface border border-surface-border hover:border-indigo-500/40 transition flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          {it.title}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {spaceMap.get(it.spaceId)?.name || t(language, 'sketch')}
                        </div>
                      </div>
                      {it.aiContext && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: DEPTH_META[it.aiContext.depth].color }}
                          title={t(language, DEPTH_META[it.aiContext.depth].key)}
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
