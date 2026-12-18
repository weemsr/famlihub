import { asStringArray, type RecipeBody } from './types';
import { cleanRecipeLine } from './html';

export interface SearchableRecipe {
  title: string;
  body?: RecipeBody | null;
}

export interface RecipeMatch {
  matched: boolean;
  /** Set when the recipe matched on an ingredient rather than its title, so
   *  the list can show *why* an unexpected recipe is in the results. */
  ingredient?: string;
}

/**
 * Match a recipe against a search box query. Every word must appear, in the
 * title or in any one ingredient line, case-insensitively — so "shrimp" finds
 * "Garlic Pasta" if shrimp is in its ingredients, and "beef curry" finds
 * "Japanese Beef Curry". Section labels ("For the sauce:") are not ingredients
 * and are ignored.
 */
export function matchRecipe(recipe: SearchableRecipe, query: string): RecipeMatch {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { matched: true };

  const title = (recipe.title || '').toLowerCase();
  if (words.every(w => title.includes(w))) return { matched: true };

  for (const raw of asStringArray(recipe.body?.ingredients)) {
    const line = cleanRecipeLine(raw);
    if (line.endsWith(':')) continue;
    const lower = line.toLowerCase();
    if (words.every(w => lower.includes(w))) return { matched: true, ingredient: line };
  }
  return { matched: false };
}

export const isFavorite = (recipe: SearchableRecipe): boolean => recipe.body?.favorite === true;
