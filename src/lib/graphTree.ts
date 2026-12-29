import type { StudyItem, TopicDepth } from '../types';

export const PATH_SEP = '\u001f';

export interface DepthCounts {
  beginner: number;
  intermediate: number;
  advanced: number;
  total: number;
}

export interface TopicTreeNode {
  /** Stable key joined by PATH_SEP */
  key: string;
  /** Parent key ("" for root domains) */
  parentKey: string;
  /** Segment display name */
  name: string;
  /** Full path segments from root to this node */
  path: string[];
  /** 0-based level (0 = root domain, 1 = subtopic, 2 = sub-subtopic, ...) */
  level: number;
  /** Items directly attached to this exact path */
  directItems: StudyItem[];
  /** Rolled-up counts including all descendants */
  counts: DepthCounts;
  /** Sorted child topic nodes */
  children: TopicTreeNode[];
}

export function encodeTopicPath(segments: string[]): string {
  return segments.join(PATH_SEP);
}

export function decodeTopicPath(key: string): string[] {
  return key ? key.split(PATH_SEP).filter(Boolean) : [];
}

/**
 * Returns the normalized flexible topic path (1 to 4 levels) for an item,
 * backward-compatible with older items that only stored `domain` + `subtopic`.
 */
export function getItemTopicPath(item: StudyItem): string[] | null {
  const ctx = item.aiContext;
  if (!ctx) return null;
  if (Array.isArray(ctx.path) && ctx.path.length > 0) {
    const cleaned = ctx.path
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, 4);
    if (cleaned.length > 0) return cleaned;
  }
  const dom = (ctx.domain || '').trim();
  const sub = (ctx.subtopic || '').trim();
  if (!dom) return null;
  if (sub && sub !== dom) return [dom, sub];
  return [dom];
}

export function itemMatchesTopicPath(item: StudyItem, targetSegments: string[]): boolean {
  const p = getItemTopicPath(item);
  if (!p || p.length < targetSegments.length) return false;
  for (let i = 0; i < targetSegments.length; i++) {
    if (p[i] !== targetSegments[i]) return false;
  }
  return true;
}

function applyCustomThenAlpha(names: string[], custom?: string[]): string[] {
  const nameSet = new Set(names);
  const ordered = (custom || []).filter((n) => nameSet.has(n));
  const orderedSet = new Set(ordered);
  const remaining = names
    .filter((n) => !orderedSet.has(n))
    .sort((a, b) => a.localeCompare(b));
  return [...ordered, ...remaining];
}

/**
 * Builds the recursive multi-level Knowledge Graph topic tree from items,
 * applying user custom sibling ordering (falling back to alphabetical for new nodes).
 */
export function buildTopicTree(
  items: StudyItem[],
  customOrders?: {
    graphPathOrder?: Record<string, string[]>;
    graphDomainOrder?: string[];
    graphSubtopicOrder?: Record<string, string[]>;
  }
): {
  roots: TopicTreeNode[];
  byKey: Map<string, TopicTreeNode>;
  unmappedItems: StudyItem[];
} {
  interface MutableNode {
    key: string;
    parentKey: string;
    name: string;
    path: string[];
    level: number;
    directItems: StudyItem[];
    counts: DepthCounts;
    childrenMap: Map<string, MutableNode>;
  }

  const rootMap = new Map<string, MutableNode>();
  const unmappedItems: StudyItem[] = [];

  for (const item of items) {
    const path = getItemTopicPath(item);
    if (!path) {
      unmappedItems.push(item);
      continue;
    }
    const depth: TopicDepth = item.aiContext?.depth || 'intermediate';
    let currentMap = rootMap;
    let parentKey = '';
    const accPath: string[] = [];

    for (let lvl = 0; lvl < path.length; lvl++) {
      const seg = path[lvl];
      accPath.push(seg);
      const key = encodeTopicPath(accPath);
      let node = currentMap.get(seg);
      if (!node) {
        node = {
          key,
          parentKey,
          name: seg,
          path: [...accPath],
          level: lvl,
          directItems: [],
          counts: { beginner: 0, intermediate: 0, advanced: 0, total: 0 },
          childrenMap: new Map(),
        };
        currentMap.set(seg, node);
      }
      node.counts[depth] += 1;
      node.counts.total += 1;
      if (lvl === path.length - 1) {
        node.directItems.push(item);
      }
      parentKey = key;
      currentMap = node.childrenMap;
    }
  }

  const byKey = new Map<string, TopicTreeNode>();

  const getCustomOrderForParent = (parentKey: string, parentPath: string[]): string[] | undefined => {
    if (customOrders?.graphPathOrder?.[parentKey]) {
      return customOrders.graphPathOrder[parentKey];
    }
    // Backward compatibility with previous 2-level order keys
    if (parentKey === '') return customOrders?.graphDomainOrder;
    if (parentPath.length === 1) return customOrders?.graphSubtopicOrder?.[parentPath[0]];
    return undefined;
  };

  const finalize = (nodeMap: Map<string, MutableNode>, parentKey: string, parentPath: string[]): TopicTreeNode[] => {
    const sortedNames = applyCustomThenAlpha(
      Array.from(nodeMap.keys()),
      getCustomOrderForParent(parentKey, parentPath)
    );
    return sortedNames.map((name) => {
      const m = nodeMap.get(name)!;
      const children = finalize(m.childrenMap, m.key, m.path);
      const finalized: TopicTreeNode = {
        key: m.key,
        parentKey: m.parentKey,
        name: m.name,
        path: m.path,
        level: m.level,
        directItems: m.directItems,
        counts: m.counts,
        children,
      };
      byKey.set(finalized.key, finalized);
      return finalized;
    });
  };

  const roots = finalize(rootMap, '', []);
  return { roots, byKey, unmappedItems };
}
