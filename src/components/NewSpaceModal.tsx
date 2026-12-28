import React, { useEffect, useState } from 'react';
import { FolderUp, Trash2, X } from 'lucide-react';
import type { CategoryGroup, Space, SpaceCategory } from '../types';
import { DEFAULT_CATEGORIES } from '../types';
import { t, type AppLanguage } from '../lib/i18n';

export type DeleteSpaceMode = 'move-up' | 'delete-all';

interface NewSpaceModalProps {
  open: boolean;
  language?: AppLanguage;
  categories?: CategoryGroup[];
  defaultCategory?: SpaceCategory;
  editingSpace?: Space | null;
  parentSpace?: Space | null;
  parentName?: string;
  itemCount?: number;
  subsectionCount?: number;
  onClose: () => void;
  onCreate: (
    name: string,
    category: SpaceCategory,
    color: string,
    description: string,
    parentId?: string
  ) => void;
  onUpdate?: (
    id: string,
    patch: { name: string; category: SpaceCategory; color: string; description: string }
  ) => void;
  onDelete?: (id: string, mode: DeleteSpaceMode) => void;
}

const COLORS = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export const NewSpaceModal: React.FC<NewSpaceModalProps> = ({
  open,
  language = 'en',
  categories = DEFAULT_CATEGORIES,
  defaultCategory = 'class',
  editingSpace = null,
  parentSpace = null,
  parentName,
  itemCount = 0,
  subsectionCount = 0,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const catList = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
  const accentFor = (catId: string) =>
    catList.find((c) => c.id === catId)?.accent || COLORS[0];

  const [name, setName] = useState('');
  const [category, setCategory] = useState<SpaceCategory>(defaultCategory);
  const [color, setColor] = useState(accentFor(defaultCategory));
  const [description, setDescription] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmingDelete(false);
      return;
    }
    setConfirmingDelete(false);
    if (editingSpace) {
      setName(editingSpace.name);
      setCategory(editingSpace.category);
      setColor(editingSpace.color);
      setDescription(editingSpace.description || '');
    } else if (parentSpace) {
      setName('');
      setCategory(parentSpace.category);
      setColor(parentSpace.color);
      setDescription('');
    } else {
      const validCat = catList.some((c) => c.id === defaultCategory)
        ? defaultCategory
        : catList[0].id;
      setName('');
      setCategory(validCat);
      setColor(accentFor(validCat));
      setDescription('');
    }
  }, [open, editingSpace, parentSpace, defaultCategory]);

  if (!open) return null;

  const isEditing = Boolean(editingSpace);
  const isSubsection = Boolean(parentSpace) || Boolean(editingSpace?.parentId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editingSpace && onUpdate) {
      onUpdate(editingSpace.id, {
        name: name.trim(),
        category,
        color,
        description: description.trim(),
      });
    } else {
      onCreate(
        name.trim(),
        category,
        color,
        description.trim(),
        parentSpace?.id
      );
    }
    onClose();
  };

  const handleDelete = () => {
    if (!editingSpace || !onDelete) return;
    setConfirmingDelete(true);
  };

  const confirmDeleteWithMode = (mode: DeleteSpaceMode) => {
    if (!editingSpace || !onDelete) return;
    onDelete(editingSpace.id, mode);
    onClose();
  };

  if (confirmingDelete && editingSpace && onDelete) {
    const hasContents = itemCount > 0 || subsectionCount > 0;
    const destination = editingSpace.parentId
      ? parentName || 'the parent section'
      : 'Sketch';
    const sectionLabel = isSubsection ? 'subsection' : 'section';

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
        <div className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-raised shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Delete &ldquo;{editingSpace.name}&rdquo;?
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {hasContents
                  ? [
                      itemCount > 0
                        ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`
                        : null,
                      subsectionCount > 0
                        ? `${subsectionCount} ${
                            subsectionCount === 1 ? 'subsection' : 'subsections'
                          }`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' and ') + ' inside'
                  : `This ${sectionLabel} is empty.`}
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
                <button
                  type="button"
                  onClick={() => confirmDeleteWithMode('move-up')}
                  className="w-full text-left rounded-xl border border-surface-border bg-surface hover:border-indigo-500/60 hover:bg-indigo-500/10 p-3.5 transition flex items-start gap-3"
                >
                  <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-300 shrink-0 mt-0.5">
                    <FolderUp className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-slate-100">
                      {t(language, 'deleteSectionOnly')}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Items move up to{' '}
                      <span className="text-slate-200 font-medium">{destination}</span>
                      {subsectionCount > 0
                        ? ' and child subsections move up one level'
                        : ''}
                      .
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => confirmDeleteWithMode('delete-all')}
                  className="w-full text-left rounded-xl border border-rose-500/30 bg-rose-500/5 hover:border-rose-500/70 hover:bg-rose-500/15 p-3.5 transition flex items-start gap-3"
                >
                  <div className="p-2 rounded-lg bg-rose-500/15 text-rose-300 shrink-0 mt-0.5">
                    <Trash2 className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-rose-200">
                      {t(language, 'deleteSectionAll')}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Permanently deletes this {sectionLabel}
                      {subsectionCount > 0
                        ? `, ${subsectionCount} ${
                            subsectionCount === 1 ? 'subsection' : 'subsections'
                          }`
                        : ''}
                      {itemCount > 0
                        ? ` and all ${itemCount} ${itemCount === 1 ? 'item' : 'items'} inside`
                        : ''}
                      .
                    </p>
                  </div>
                </button>
              </>
            ) : (
              <p className="text-xs text-slate-300">
                {t(language, 'emptySectionConfirm')}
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
                onClick={() => confirmDeleteWithMode('delete-all')}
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
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              {isEditing
                ? isSubsection
                  ? t(language, 'editSubsection')
                  : t(language, 'editSpace')
                : parentSpace
                ? t(language, 'newSubsection')
                : t(language, 'newSpace')}
            </h2>
            {parentSpace && !isEditing && (
              <p className="text-[11px] text-slate-400 mt-0.5">
                Inside <span className="text-slate-200 font-medium">{parentSpace.name}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!isSubsection && (
            <div className="space-y-1">
              <label className="text-[11px] uppercase tracking-wider text-slate-400">
                {t(language, 'categoryName')}
              </label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  if (!isEditing) setColor(accentFor(nextCat));
                }}
                className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {catList.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.plural}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] uppercase tracking-wider text-slate-400">
              {t(language, 'title')}
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                isSubsection
                  ? 'e.g. Unit 1, Karnaugh Maps, Chapter 3…'
                  : 'e.g. Calculus II, Neural Networks, Thesis…'
              }
              className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] uppercase tracking-wider text-slate-400">
              {t(language, 'descriptionOptional')}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what lives here…"
              rows={2}
              className="w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 resize-none"
            />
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
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 transition ${
                    color === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-surface-border bg-surface/50">
          <div>
            {isEditing && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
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
              {isEditing
                ? t(language, 'saveChanges')
                : parentSpace
                ? t(language, 'createSubsection')
                : t(language, 'createSpace')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
