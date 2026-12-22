import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Space, SpaceCategory } from '../types';
import { SPACE_CATEGORY_META } from '../types';

interface NewSpaceModalProps {
  open: boolean;
  defaultCategory?: SpaceCategory;
  editingSpace?: Space | null;
  parentSpace?: Space | null;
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
  onDelete?: (id: string) => void;
}

const COLORS = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export const NewSpaceModal: React.FC<NewSpaceModalProps> = ({
  open,
  defaultCategory = 'class',
  editingSpace = null,
  parentSpace = null,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SpaceCategory>(defaultCategory);
  const [color, setColor] = useState(SPACE_CATEGORY_META[defaultCategory].accent);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open) return;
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
      setName('');
      setCategory(defaultCategory);
      setColor(SPACE_CATEGORY_META[defaultCategory].accent);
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
    const destination = editingSpace.parentId ? 'the parent section' : 'Sketch';
    if (
      confirm(
        `Delete "${editingSpace.name}"? Its items will be moved to ${destination} (and any subsections moved up).`
      )
    ) {
      onDelete(editingSpace.id);
      onClose();
    }
  };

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
                  ? 'Edit Subsection'
                  : 'Edit Space'
                : parentSpace
                ? 'New Subsection'
                : 'Create New Space'}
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
            <div className="grid grid-cols-3 gap-1.5 bg-surface p-1 rounded-lg border border-surface-border">
              {(['class', 'topic', 'project'] as SpaceCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    if (!isEditing) setColor(SPACE_CATEGORY_META[cat].accent);
                  }}
                  className={`py-1.5 rounded-md text-xs font-medium transition ${
                    category === cat
                      ? 'bg-indigo-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {SPACE_CATEGORY_META[cat].label}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] uppercase tracking-wider text-slate-400">Title</label>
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
              Description (optional)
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
            <label className="text-[11px] uppercase tracking-wider text-slate-400">Color</label>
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
                Delete
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-surface-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white"
            >
              {isEditing ? 'Save Changes' : parentSpace ? 'Create Subsection' : 'Create Space'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
