import { describe, it, expect } from 'vitest';
import { matchRecipe, isFavorite } from '../recipe-search';

const pasta = { title: 'Spicy Garlic Pasta', body: { ingredients: ['For The Shrimp:', '1 lb large shrimp, peeled', '8 oz spaghetti', '2 Tbsp&#32;olive oil'] } };

describe('matchRecipe', () => {
  it('matches everything on an empty query', () => {
    expect(matchRecipe(pasta, '   ')).toEqual({ matched: true });
  });

  it('matches the title without reporting an ingredient', () => {
    expect(matchRecipe(pasta, 'garlic')).toEqual({ matched: true });
    expect(matchRecipe(pasta, 'PASTA spicy')).toEqual({ matched: true });
  });

  it('falls back to ingredients and says which one matched', () => {
    expect(matchRecipe(pasta, 'shrimp')).toEqual({ matched: true, ingredient: '1 lb large shrimp, peeled' });
  });

  it('searches the cleaned ingredient text', () => {
    expect(matchRecipe(pasta, 'tbsp olive').ingredient).toBe('2 Tbsp olive oil');
  });

  it('ignores section labels and requires every word on one line', () => {
    expect(matchRecipe(pasta, 'for the').matched).toBe(false);
    expect(matchRecipe(pasta, 'shrimp spaghetti').matched).toBe(false);
  });

  it('copes with recipes that have no ingredients', () => {
    expect(matchRecipe({ title: 'Toast' }, 'butter').matched).toBe(false);
    expect(matchRecipe({ title: 'Toast', body: null }, 'toast').matched).toBe(true);
  });
});

describe('isFavorite', () => {
  it('is true only for an explicit true', () => {
    expect(isFavorite({ title: 'a', body: { favorite: true } })).toBe(true);
    expect(isFavorite({ title: 'a', body: {} })).toBe(false);
    expect(isFavorite({ title: 'a' })).toBe(false);
  });
});
