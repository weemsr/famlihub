"use client";
import Image from 'next/image';
import { ChevronDown, ChevronUp, Trash2, Edit2, Star } from 'lucide-react';
import { type RecipeBody } from '@/lib/types';
import { safeImageUrl, safeHttpUrl } from '@/lib/url';
import RecipeDisplay from '@/components/RecipeDisplay';

export interface RecipeItem {
  id: string;
  title: string;
  body: RecipeBody;
}

export default function RecipeCard({
  recipe,
  isExpanded,
  onToggleExpand,
  isEditing,
  editTitle,
  editIngredients,
  editInstructions,
  editServings,
  editError,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onChangeEditTitle,
  onChangeEditIngredients,
  onChangeEditInstructions,
  onChangeEditServings,
  onDelete,
  favorite,
  onToggleFavorite,
  matchHint,
}: {
  recipe: RecipeItem;
  isExpanded: boolean;
  /** Receives the tapped header so the page can hold it in place. */
  onToggleExpand: (header: HTMLElement) => void;
  isEditing: boolean;
  editTitle: string;
  editIngredients: string;
  editInstructions: string;
  editServings: string;
  editError: string | null;
  onStartEdit: (recipe: RecipeItem, e: React.MouseEvent) => void;
  onSaveEdit: (e: React.MouseEvent) => void;
  onCancelEdit: (e: React.MouseEvent) => void;
  onChangeEditTitle: (v: string) => void;
  onChangeEditIngredients: (v: string) => void;
  onChangeEditInstructions: (v: string) => void;
  onChangeEditServings: (v: string) => void;
  onDelete: (id: string) => void;
  favorite: boolean;
  onToggleFavorite: (id: string) => void;
  /** The ingredient line that matched the search, when the title did not. */
  matchHint?: string;
}) {
  const body: RecipeBody = recipe.body || {};
  const safeImage = safeImageUrl(body.image);
  const safeSource = safeHttpUrl(body.sourceUrl);

  return (
    <div style={{ borderBottom: '1px solid var(--hairline)' }}>
      <div
        style={{ padding: '20px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        onClick={e => !isEditing && onToggleExpand(e.currentTarget)}
      >
        <div style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
          {isEditing ? (
            <input
              type="text"
              className="input"
              onClick={e => e.stopPropagation()}
              value={editTitle}
              onChange={e => onChangeEditTitle(e.target.value)}
              style={{ fontWeight: 700, fontSize: '1.1rem', padding: '8px 16px' }}
            />
          ) : (
            <>
              <h3 style={{ marginBottom: 4 }}>{recipe.title}</h3>
              {matchHint && (
                <div className="text-sm" style={{ color: 'var(--text-secondary)', marginBottom: 4 }}>
                  Contains: {matchHint}
                </div>
              )}
              {safeSource && (
                <a
                  href={safeSource}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-sm"
                  style={{ color: 'var(--accent-color)', fontWeight: 600 }}
                  onClick={e => e.stopPropagation()}
                >
                  Original Link
                </a>
              )}
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isEditing ? (
            <>
              <button
                className="btn"
                style={{ padding: '6px 16px', width: 'auto', background: 'var(--success-color)', touchAction: 'manipulation' }}
                onClick={onSaveEdit}
              >
                Save
              </button>
              {/* Without this there is no way out of edit mode except Save,
                  which always writes — so a mistaken tap on the pencil had to
                  be committed. */}
              <button
                className="btn btn-secondary"
                style={{ padding: '6px 16px', width: 'auto', touchAction: 'manipulation' }}
                onClick={onCancelEdit}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label={favorite ? `Remove ${recipe.title} from favorites` : `Add ${recipe.title} to favorites`}
                aria-pressed={favorite}
                onClick={e => { e.stopPropagation(); onToggleFavorite(recipe.id); }}
                style={{
                  padding: '4px 2px', background: 'transparent', border: 'none', cursor: 'pointer',
                  display: 'inline-flex', touchAction: 'manipulation',
                  color: favorite ? '#D99A00' : 'var(--text-secondary)',
                }}
              >
                <Star size={20} fill={favorite ? 'currentColor' : 'none'} />
              </button>
              <button
                className="btn"
                style={{ padding: '4px 8px', background: 'transparent', color: 'var(--text-secondary)', width: 'auto' }}
                onClick={e => onStartEdit(recipe, e)}
              >
                <Edit2 size={18} />
              </button>
              <button
                className="btn"
                style={{ padding: '4px 8px', background: 'transparent', color: 'var(--danger-color)', width: 'auto' }}
                onClick={e => { e.stopPropagation(); onDelete(recipe.id); }}
              >
                <Trash2 size={20} />
              </button>
              {isExpanded ? <ChevronUp size={20} className="text-secondary" /> : <ChevronDown size={20} className="text-secondary" />}
            </>
          )}
        </div>
      </div>

      {isExpanded && (
        <div style={{ padding: '0 20px 24px 20px' }}>
          {safeImage && !isEditing && (
            <div style={{ position: 'relative', width: '100%', height: 250, borderRadius: 16, overflow: 'hidden', marginBottom: 20 }}>
              <Image
                src={safeImage}
                alt={recipe.title}
                fill
                sizes="(max-width: 800px) 100vw, 800px"
                style={{ objectFit: 'cover' }}
                unoptimized
              />
            </div>
          )}

          {isEditing && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <label style={{ color: 'var(--text-secondary)', fontSize: 14 }} htmlFor={`servings-${recipe.id}`}>Serves</label>
              <input
                id={`servings-${recipe.id}`}
                type="number"
                inputMode="numeric"
                min={1}
                className="input"
                style={{ width: 80, padding: '6px 10px' }}
                value={editServings}
                onChange={e => onChangeEditServings(e.target.value)}
                placeholder="—"
              />
              <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>(leave blank if unknown)</span>
            </div>
          )}

          {isEditing ? (
            <>
              {editError && (
                <p
                  role="alert"
                  className="text-sm"
                  style={{
                    color: 'var(--danger-color)', fontWeight: 600, marginBottom: 16,
                    padding: '10px 14px', borderRadius: 12,
                    background: 'var(--surface-hover)',
                  }}
                >
                  {editError}
                </p>
              )}
              <h3 style={{ marginTop: 8, marginBottom: 12 }}>Ingredients</h3>
              <textarea
                className="input mb-4"
                style={{ height: 200, resize: 'none' }}
                value={editIngredients}
                onChange={e => onChangeEditIngredients(e.target.value)}
                placeholder="One ingredient per line"
              />

              <h3 style={{ marginBottom: 12 }}>Instructions</h3>
              <textarea
                className="input mb-4"
                style={{ height: 250, resize: 'none' }}
                value={editInstructions}
                onChange={e => onChangeEditInstructions(e.target.value)}
                placeholder="One step per line"
              />
            </>
          ) : (
            <RecipeDisplay key={recipe.id} recipe={recipe} showAddToGrocery />
          )}
        </div>
      )}
    </div>
  );
}
