import type { AppLanguage } from './lib/i18n';

export type SpaceCategory = string;

export type CategoryIconKey = 'graduation' | 'book' | 'folder' | 'layers' | 'sparkles' | 'tag';

export interface CategoryGroup {
  id: string;
  label: string;
  plural: string;
  accent: string;
  icon: CategoryIconKey;
}

export const DEFAULT_CATEGORIES: CategoryGroup[] = [
  { id: 'class', label: 'Class', plural: 'Classes', accent: '#6366f1', icon: 'graduation' },
  { id: 'topic', label: 'Topic', plural: 'Topics', accent: '#10b981', icon: 'book' },
  { id: 'project', label: 'Project', plural: 'Projects', accent: '#f59e0b', icon: 'folder' },
];

export interface Space {
  id: string;
  name: string;
  category: SpaceCategory;
  color: string;
  description?: string;
  /** Optional parent space ID for nested subsections/subtopics */
  parentId?: string;
  /** Optional custom sort order among siblings (synced via index.json) */
  order?: number;
  createdAt: number;
}

export type ItemType = 'note' | 'canvas' | 'pdf' | 'audio' | 'youtube' | 'link' | 'image';

export type TopicDepth = 'beginner' | 'intermediate' | 'advanced';

export interface ItemAiContext {
  /** High-level thematic domain (always equals path[0] for backward compatibility) */
  domain: string;
  /** Leaf subtopic (always equals path[path.length - 1] for backward compatibility) */
  subtopic: string;
  /** Flexible multi-level topic path (2 to 4 levels, e.g. ["Industrial Automation", "Networks", "SCADA"]) */
  path?: string[];
  /** Estimated study depth of the material */
  depth: TopicDepth;
  /** Cross-cutting concept tags for linking related items across sections */
  concepts: string[];
  /** Timestamp when AI analyzed this item */
  analyzedAt: number;
  /** Snapshot of item.updatedAt when analyzed (enables incremental re-indexing without mutating updatedAt) */
  sourceUpdatedAt: number;
}

export interface Annotation {
  id: string;
  text: string;
  createdAt: number;
  /** Optional timestamp in seconds (for audio / YouTube) */
  timestamp?: number;
  /** Optional page number (for PDFs) */
  page?: number;
}

export interface StudyItem {
  id: string;
  spaceId: string;
  type: ItemType;
  title: string;
  /** Markdown + LaTeX body for notes, or companion notes for media */
  content: string;
  tags: string[];
  pinned: boolean;
  /** External URL for YouTube or web links */
  url?: string;
  /** Data URL or Blob metadata for PDFs, audio, images, or canvas snapshots */
  fileName?: string;
  mimeType?: string;
  /** Stored inline for small items (canvas PNG, small images) or referenced via `files` table */
  blobKey?: string;
  /** Audio/transcript text for Gemini search */
  transcript?: string;
  annotations: Annotation[];
  createdAt: number;
  updatedAt: number;
  /** Optional Google Drive file ID once synced (binary file or canvas PNG) */
  driveFileId?: string;
  /** Last updatedAt timestamp synced to Drive for canvas PNGs */
  canvasSyncedAt?: number;
  /** Optional Google Drive file ID for human-readable .md mirror in notes/ */
  noteDriveFileId?: string;
  /** Last updatedAt timestamp synced to Drive for note .md mirror */
  noteSyncedAt?: number;
  /** Saved calendar-plan config when this file is linked to an AI study schedule */
  syllabusPlanConfig?: {
    spaceId?: string;
    startDate: string;
    endDate: string;
    studyDays: number[];
    instructions?: string;
    lastSyncedAt: number;
  };
  /** Incremental AI-extracted thematic context & depth for the Knowledge Graph (synced via index.json) */
  aiContext?: ItemAiContext;
}

export interface StoredFile {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  updatedAt: number;
}

export type StudyEventKind = 'study' | 'exam' | 'assignment' | 'review';

export interface StudyEvent {
  id: string;
  /** ISO date YYYY-MM-DD */
  date: string;
  title: string;
  description?: string;
  /** Optional time label e.g. "14:00" */
  time?: string;
  kind: StudyEventKind;
  /** Optional linked Space/Section ID */
  spaceId?: string;
  color?: string;
  completed: boolean;
  aiGenerated?: boolean;
  /** Linked StudyItem ID (e.g. syllabus PDF/Image/Note that generated this event) */
  sourceItemId?: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: { title: string; url: string }[];
  createdAt: number;
}

export type GeminiMode = 'item' | 'library' | 'web';

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: string;
  googleClientId: string;
  driveFolderId: string;
  driveFolderName: string;
  lastSyncedAt: number | null;
  autoSync: boolean;
  language: AppLanguage;
  categories?: CategoryGroup[];
  /** Custom user order for Knowledge Graph sidebar domains (synced via index.json) */
  graphDomainOrder?: string[];
  /** Custom user order for Knowledge Graph sidebar subtopics per domain (synced via index.json) */
  graphSubtopicOrder?: Record<string, string[]>;
  /** Custom user order for Knowledge Graph multi-level nodes keyed by parent path ("" for roots, synced via index.json) */
  graphPathOrder?: Record<string, string[]>;
}

export const SPACE_CATEGORY_META: Record<
  string,
  { label: string; plural: string; accent: string }
> = {
  class: { label: 'Class', plural: 'Classes', accent: '#6366f1' },
  topic: { label: 'Topic', plural: 'Topics', accent: '#10b981' },
  project: { label: 'Project', plural: 'Projects', accent: '#f59e0b' },
};

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  note: 'Note',
  canvas: 'Canvas',
  pdf: 'PDF',
  audio: 'Audio',
  youtube: 'YouTube',
  link: 'Link',
  image: 'Image',
};

export const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  googleClientId: '',
  driveFolderId: '',
  driveFolderName: 'StudyHub',
  lastSyncedAt: null,
  autoSync: true,
  language: 'en',
};
