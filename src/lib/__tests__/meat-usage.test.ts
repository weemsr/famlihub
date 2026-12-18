import { describe, it, expect } from 'vitest';
import { parseMeatLine, summarizeMeat } from '../meat-usage';

const lb = (line: string) => parseMeatLine(line)?.lb;

describe('parseMeatLine — weights', () => {
  it('reads pounds, ounces, grams and kilograms', () => {
    expect(lb('1 pound lean ground beef (90% lean)')).toBeCloseTo(1, 3);
    expect(lb('12 oz beef (Meat)')).toBeCloseTo(0.75, 3);
    expect(lb('100 g rib eye fillet ((3.5 ounces), cut into strips)')).toBeCloseTo(0.2205, 3);
    expect(lb('1.2 kg / 2.4lb    chuck beef (, cut into cubes)')).toBeCloseTo(2.6455, 3);
  });

  it('reads fractions, mixed numbers and unicode fractions', () => {
    expect(lb('1¼ lb boneless beef chuck roast')).toBeCloseTo(1.25, 3);
    expect(lb('¾ lb sliced pork belly')).toBeCloseTo(0.75, 3);
    expect(lb('1 1/2 lb salmon fillet (cut into 4 filets)')).toBeCloseTo(1.5, 3);
  });

  it('uses the midpoint of a range', () => {
    expect(lb('1 1/2 - 2 pounds beef chuck roast')).toBeCloseTo(1.75, 3);
    expect(lb('2 to 2 ½ pounds baby back pork ribs')).toBeCloseTo(2.25, 3);
    expect(lb('about 3 pounds short ribs')).toBeCloseTo(3, 3);
  });
});

describe('parseMeatLine — classification', () => {
  it('assigns the protein', () => {
    expect(parseMeatLine('1 lbs shrimp')?.protein).toBe('Seafood');
    expect(parseMeatLine('1 lb. lean ground turkey')?.protein).toBe('Turkey');
    expect(parseMeatLine('2 1/2  cups shredded cooked chicken or turkey')?.protein).toBe('Chicken');
    expect(parseMeatLine('3 slices bacon, chopped')?.protein).toBe('Pork');
  });

  it('ignores things that only mention a meat', () => {
    for (const line of ['4 cups chicken broth', '1 1/4 cups beef stock or broth', '1 teaspoon better than bouillon chicken flavor',
      '1 tbsp oyster sauce (meat marinade)', '10 oz fresh egg noodle', '2 large eggs', '1/4 teaspoon ground ginger',
      '2 celery ribs, chopped', '2 cups flour', 'Salt and ground pepper, to taste']) {
      expect(parseMeatLine(line), line).toBeNull();
    }
  });

  it('marks estimates and bone-in weights', () => {
    expect(parseMeatLine('3 cups rotisserie chicken (*)')).toMatchObject({ basis: 'estimated', protein: 'Chicken' });
    expect(lb('3 cups rotisserie chicken (*)')).toBeCloseTo((3 * 140) / 453.592, 3);
    expect(lb('2  skinless boneless chicken thighs')).toBeCloseTo((2 * 115) / 453.592, 3);
    expect(parseMeatLine('3 lbs chicken drumsticks (or thighs) (skin-on and bone-in)')).toMatchObject({ basis: 'weighed', boneIn: true });
  });

  it('reports meat with no amount as unweighable rather than guessing', () => {
    expect(parseMeatLine('Meatballs')).toEqual({ protein: null, lb: 0, basis: 'unweighable', boneIn: false });
    // …but a section label is not an ingredient at all.
    expect(parseMeatLine('For The Shrimp:')).toBeNull();
    expect(parseMeatLine('Chicken alfredo')).toMatchObject({ protein: 'Chicken', lb: 0, basis: 'unweighable' });
  });
});

describe('summarizeMeat', () => {
  const recipes = [
    { id: 'curry', title: 'Beef Curry', body: { ingredients: ['1¼ lb boneless beef chuck roast', '4 cups beef stock/broth'] } },
    { id: 'soup', title: 'Chicken Soup', body: { ingredients: ['3 cups rotisserie chicken', '3 slices bacon, chopped'] } },
    { id: 'kids', title: 'Spaghetti', body: { ingredients: ['Meatballs', 'Sauce'] } },
  ];
  const meal = (id: string, day: string, recipeId?: string) => ({ id, body: { day, recipeId, customName: recipeId ? '' : 'Takeout' } });
  const meals = [
    meal('1', '2026-04-03', 'curry'), meal('2', '2026-04-20', 'soup'), meal('3', '2026-05-02', 'curry'),
    meal('4', '2026-05-09', 'kids'), meal('5', '2026-05-10'), meal('6', '2026-06-30', 'curry'),
    meal('7', 'Monday', 'curry'), meal('8', '2026-05-11', 'deleted-recipe'),
  ];

  it('totals by protein, month and recipe', () => {
    const u = summarizeMeat(meals, recipes, null, '2026-05-31');
    expect(u.meals).toBe(6);                       // June is after `to`; 'Monday' is not a date
    expect(u.byProtein.Beef).toBeCloseTo(2.5, 3);  // two curries
    expect(u.byProtein.Chicken).toBeCloseTo(0.926, 3);
    expect(u.byProtein.Pork).toBeCloseTo(0.185, 3);
    expect(u.total).toBeCloseTo(3.611, 3);
    expect(u.estimated).toBeCloseTo(1.111, 3);
    expect(u.estimatesUsed).toEqual(['1 cup shredded cooked chicken ≈ 140 g', '1 slice of bacon ≈ 28 g']);
    expect(u.unweighableMeals).toBe(1);
    expect(u.months.map(m => [m.month, m.meals])).toEqual([['2026-04', 2], ['2026-05', 4]]);
    expect(u.months[1].byProtein.Beef).toBeCloseTo(1.25, 3);
    expect(u.topRecipes[0]).toMatchObject({ title: 'Beef Curry', timesPlanned: 2 });
    expect([u.firstDay, u.lastDay]).toEqual(['2026-04-03', '2026-05-11']);
  });

  it('respects the from date', () => {
    const u = summarizeMeat(meals, recipes, '2026-05-01', '2026-12-31');
    expect(u.meals).toBe(5);
    expect(u.byProtein.Chicken).toBe(0);
    expect(u.byProtein.Beef).toBeCloseTo(2.5, 3);
  });

  it('returns zeros for an empty plan', () => {
    const u = summarizeMeat([], recipes, null, '2026-12-31');
    expect(u).toMatchObject({ meals: 0, total: 0, firstDay: null, months: [], topRecipes: [] });
  });
});
