import React, { useEffect, useState } from 'react';
import {
  BookMarked,
  FolderKanban,
  FolderUp,
  GraduationCap,
  Layers,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { CategoryGroup, CategoryIconKey } from '../types';
import { t, type AppLanguage } from '../lib/i18n';

export type DeleteCategoryMode = 'move' | 'delete-all';

interface CategoryModalProps {
  open: boolean;
  language: AppLanguage;
  editingCategory: CategoryGroup | null;
  otherCategories: CategoryGroup[];
  spaceCount: number;
  itemCount: number;
  onClose: () => void;
  onCreate: (name: string, accent: string, icon: CategoryIconKey) => void;
  onUpdate: (id: string, patch: { label: string; plural: string; accent: string; icon: CategoryIconKey }) => void;
  onDelete: (id: string, mode: DeleteCategoryMode, moveToCategoryId?: string) => void;
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#06b6d4'];

export const CATEGORY_ICON_MAP: Record<CategoryIconKey, React.FC<{ className?: string }>> = {
  graduation: GraduationCap,
  book: BookMarked,
  folder: FolderKanban,
  layers: Layers,
  sparkles: Sparkles,
  tag: Tag,
};

const ICON_KEYS: CategoryIconKey[] = ['graduation', 'book', 'folder', 'layers', 'sparkles', 'tag'];

export const CategoryModal: React.FC<CategoryModalProps> = ({
  open,
  language,
  editingCategory,
  otherCategories,
  spaceCount,
  itemCount,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [accent, setAccent] = useState(COLORS[0]);
  const [icon, setIcon] = useState<CategoryIconKey>('folder');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmingDelete(false);
      return;
    }
    setConfirmingDelete(false);
    if (editingCategory) {
      setName(editingCategory.plural);
      setAccent(editingCategory.accent);
      setIcon(editingCategory.icon || 'folder');
    } else {
      setName('');
      setAccent(COLORS[0]);
      setIcon('folder');
    }
  }, [open, editingCategory]);

  if (!open) return null;

  const isEditing = Boolean(editingCategory);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    if (editingCategory) {
      onUpdate(editingCategory.id, {
        label: clean,
        plural: clean,
        accent,
        icon,
      });
    } else {
      onCreate(clean, accent, icon);
    }
    onClose();
  };

  if (confirmingDelete && editingCategory) {
    const hasContents = spaceCount > 0 || itemCount > 0;
    const fallbackTarget = otherCategories[0];

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
        <div className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-raised shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {t(language, 'deleteCategory')} &ldquo;{editingCategory.plural}&rdquo;?
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {hasContents
                  ? `${spaceCount} ${spaceCount === 1 ? 'section' : 'sections'}, ${itemCount} ${
                      itemCount === 1 ? 'item' : 'items'
                    }`
                  : 'Empty category.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-3">
            {hasContents ? (
              <>
                {fallbackTarget && (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(editingCategory.id, 'move', fallbackTarget.id);
                      onClose();
                    }}
                    className="w-full text-left rounded-xl border border-surface-border bg-surface hover:border-indigo-500/60 hover:bg-indigo-500/10 p-3.5 transition flex items-start gap-3"
                  >
                    <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-300 shrink-0 mt-0.5">
                      <FolderUp className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-slate-100">
                        {t(language, 'deleteCategoryOnly')}
                      </p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {t(language, 'moveSectionsTo')}{' '}
                        <span className="text-slate-200 font-medium">{fallbackTarget.plural}</span>.
                      </p>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onDelete(editingCategory.id, 'delete-all');
                    onClose();
                  }}
                  className="w-full text-left rounded-xl border border-rose-500/30 bg-rose-500/5 hover:border-rose-500/70 hover:bg-rose-500/15 p-3.5 transition flex items-start gap-3"
                >
                  <div className="p-2 rounded-lg bg-rose-500/15 text-rose-300 shrink-0 mt-0.5">
                    <Trash2 className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-rose-200">
                      {t(language, 'deleteCategoryAll')}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {spaceCount} {spaceCount === 1 ? 'section' : 'sections'} &amp; {itemCount}{' '}
                      {itemCount === 1 ? 'item' : 'items'}.
                    </p>
                  </div>
                </button>
              </>
            ) : (
              <p className="text-xs text-slate-300">
                {t(language, 'deleteCategory')} &ldquo;{editingCategory.plural}&rdquo;?
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-surface-border bg-surface/50">
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-surface-hover"
            >
              {t(language, 'back')}
            </button>
            {!hasContents && (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingCategory.id, 'delete-all');
                  onClose();
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-medium bg-rose-500 hover:bg-rose-400 text-white"
              >
                {t(language, 'delete')}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-raised shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
          <h2 className="text-sm font-semibold text-slate-100">
            {isEditing ? t(language, 'editCategory') : t(language, 'newCategory')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-[11px] uppercase tracking-wider text-slate-400">
              {t(language, 'categoryName')}
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t(language, 'categoryPlaceholder')}
              className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] uppercase tracking-wider text-slate-400">
              {t(language, 'icon')}
            </label>
            <div className="flex items-center gap-2">
              {ICON_KEYS.map((k) => {
                const IconComp = CATEGORY_ICON_MAP[k];
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setIcon(k)}
                    className={`p-2 rounded-lg border transition ${
                      icon === k
                        ? 'bg-indigo-500/20 border-indigo-500/60 text-indigo-200'
                        : 'bg-surface border-surface-border text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <IconComp className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] uppercase tracking-wider text-slate-400">
              {t(language, 'color')}
            </label>
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccent(c)}
                  className={`w-6 h-6 rounded-full border-2 transition ${
                    accent === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-surface-border bg-surface/50">
          <div>
            {isEditing && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t(language, 'delete')}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-surface-hover"
            >
              {t(language, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white"
            >
              {isEditing ? t(language, 'saveChanges') : t(language, 'createCategory')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
