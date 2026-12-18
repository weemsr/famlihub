"use client";
import { useMemo, useState } from 'react';
import { Check, Search, Star } from 'lucide-react';
import { LIMITS } from '@/lib/limits';
import { isFavorite, matchRecipe } from '@/lib/recipe-search';
import { useDialog } from '@/components/useDialog';
import type { RecipeItem } from './constants';

export default function MealModal({
  activeMeal,
  activeDay,
  activeDayLabel,
  isFabAdd,
  selectedRecipeId,
  customName,
  mealNote,
  recipes,
  loading,
  saveError,
  onClose,
  onChangeDay,
  onSelectRecipe,
  onChangeCustomName,
  onChangeNote,
  onSave,
}: {
  activeMeal: string;
  activeDay: string;
  activeDayLabel: string;
  isFabAdd: boolean;
  selectedRecipeId: string;
  customName: string;
  mealNote: string;
  recipes: RecipeItem[];
  loading: boolean;
  saveError?: string | null;
  onClose: () => void;
  onChangeDay: (nextDay: string) => void;
  onSelectRecipe: (id: string) => void;
  onChangeCustomName: (value: string) => void;
  onChangeNote: (value: string) => void;
  onSave: () => void;
}) {
  const dialogRef = useDialog(onClose);
  const [query, setQuery] = useState('');

  const selected = recipes.find(r => r.id === selectedRecipeId) ?? null;
  // Favorites first, then the page's own order (newest first). Matches on
  // ingredients as well as titles, the same as the Recipes tab search.
  const matches = useMemo(() => {
    const hits = recipes.filter(r => matchRecipe(r, query).matched);
    return [...hits.filter(isFavorite), ...hits.filter(r => !isFavorite(r))];
  }, [recipes, query]);

  return (
    <div className="bottom-sheet-overlay">
      <div ref={dialogRef} className="bottom-sheet" role="dialog" aria-modal="true" aria-label={`Add ${activeMeal} for ${activeDayLabel}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <h2 style={{ marginBottom: 2 }}>{activeMeal}</h2>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{activeDayLabel}</div>
          </div>
          <button
            style={{ background: 'transparent', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: 'var(--text-secondary)' }}
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {isFabAdd && (
          <div style={{ marginBottom: 24 }}>
            <label className="form-label">Date</label>
            <input
              type="date"
              className="input"
              value={activeDay}
              onChange={e => e.target.value && onChangeDay(e.target.value)}
              style={{
                height: 50,
                borderRadius: 16,
                padding: '0 16px',
                backgroundColor: 'var(--input-bg)',
                color: 'var(--text-primary)',
                fontSize: '1rem',
                appearance: 'none',
                WebkitAppearance: 'none',
              }}
            />
          </div>
        )}

        <div style={{ marginBottom: 24 }}>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Link a Recipe</label>
          {selected ? (
            <div
              style={{
                display: 'flex', alignItems: 'center', gap: 10, minHeight: 50, padding: '8px 14px',
                borderRadius: 16, background: 'var(--input-bg)', border: '1px solid var(--accent-color)',
              }}
            >
              <Check size={18} style={{ color: 'var(--accent-hover)', flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{selected.title}</span>
              <button
                type="button"
                onClick={() => onSelectRecipe('')}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', padding: '8px 4px', touchAction: 'manipulation', flexShrink: 0 }}
              >
                Change
              </button>
            </div>
          ) : (
            <>
              {/* A plain <select> listing every recipe stopped being usable
                  somewhere past a few dozen recipes; this filters as you type. */}
              <div style={{ position: 'relative', marginBottom: 8 }}>
                <Search size={18} style={{ position: 'absolute', left: 16, top: 16, color: 'var(--text-secondary)', pointerEvents: 'none' }} />
                <input
                  type="search"
                  className="input"
                  placeholder={`Search ${recipes.length} recipe${recipes.length === 1 ? '' : 's'}…`}
                  aria-label="Search recipes"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  style={{ paddingLeft: 44, borderRadius: 16, height: 50 }}
                />
              </div>
              <div
                role="listbox"
                aria-label="Recipes"
                style={{ maxHeight: 204, overflowY: 'auto', borderRadius: 16, border: '1px solid var(--hairline-strong)', WebkitOverflowScrolling: 'touch' }}
              >
                {matches.length === 0 && (
                  <div style={{ padding: 16, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {recipes.length === 0 ? 'No saved recipes yet. Use Quick Add below.' : `No recipes match “${query.trim()}”.`}
                  </div>
                )}
                {matches.map((r, i) => (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => { onSelectRecipe(r.id); setQuery(''); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 48, padding: '10px 14px',
                      background: 'transparent', border: 'none', borderTop: i === 0 ? 'none' : '1px solid var(--hairline)',
                      color: 'var(--text-primary)', font: 'inherit', fontSize: '0.95rem', textAlign: 'left',
                      cursor: 'pointer', touchAction: 'manipulation',
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0 }}>{r.title}</span>
                    {isFavorite(r) && <Star size={15} fill="currentColor" aria-label="Favorite" style={{ color: '#D99A00', flexShrink: 0 }} />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 24 }}>
          — OR —
        </div>

        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Quick Add</label>
          <input
            type="text"
            className="input"
            placeholder="e.g. In-N-Out Hot Dogs"
            value={customName}
            onChange={e => onChangeCustomName(e.target.value)}
            maxLength={LIMITS.title}
            style={{ borderRadius: 16 }}
          />
        </div>

        <div style={{ marginBottom: 24 }}>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Optional Note</label>
          <textarea
            className="input"
            placeholder="e.g. Prep the chicken on Sunday"
            value={mealNote}
            onChange={e => onChangeNote(e.target.value)}
            maxLength={LIMITS.note}
            style={{ borderRadius: 16, height: 80, resize: 'none' }}
          />
        </div>

        {saveError && (
          <p className="text-sm" style={{ color: 'var(--danger-color)', marginBottom: 12 }}>
            Couldn&apos;t save: {saveError}
          </p>
        )}

        <button
          className="btn"
          onClick={onSave}
          disabled={loading || (!selectedRecipeId && !customName.trim())}
          style={{ borderRadius: 16 }}
        >
          {loading ? 'Saving...' : 'Add to Planner'}
        </button>
      </div>
    </div>
  );
}
