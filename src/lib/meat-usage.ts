import { asStringArray, type MealBody, type RecipeBody } from './types';
import { cleanRecipeLine } from './html';

/**
 * How much meat the meal plan calls for, read from recipe ingredient text.
 *
 * Ingredient lines are free text ("1¼ lb boneless beef chuck roast", "3 cups
 * rotisserie chicken", "Meatballs"), so every figure here is an interpretation,
 * and each line records how it was read: weighed (a real weight unit), estimated
 * (cups / slices / pieces converted with the factors below), or unweighable
 * (meat named with no amount). Nothing is silently guessed.
 */

export const PROTEINS = ['Beef', 'Chicken', 'Pork', 'Seafood', 'Turkey'] as const;
export type Protein = (typeof PROTEINS)[number];

const GRAMS_PER_LB = 453.592;
const GRAMS: Record<string, number> = { lb: GRAMS_PER_LB, oz: 28.3495, g: 1, kg: 1000 };

/** Estimates for amounts given by volume or count. Shown to the user as such. */
export const ESTIMATES = [
  { match: /cups?.*chicken|chicken.*cups?/i, grams: 140, label: '1 cup shredded cooked chicken ≈ 140 g' },
  { match: /slices?\b.*bacon/i, grams: 28, label: '1 slice of bacon ≈ 28 g' },
  { match: /chicken thighs?/i, grams: 115, label: '1 boneless chicken thigh ≈ 115 g' },
] as const;

const FRACTIONS: Record<string, number> = {
  '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
};
const FR = '[½¼¾⅓⅔⅛⅜⅝⅞]';
const NUM = `(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?\\s*${FR}?|${FR})`;
const LEAD = new RegExp(`^\\s*(?:about\\s+)?(${NUM})(?:\\s*(?:-|–|to)\\s*(${NUM}))?\\s*`, 'i');
const UNIT = /^(lbs?\.?|pounds?|oz\.?|ounces?|kg|kilograms?|g|grams?)\b/i;

// Mentions a meat but isn't one: stocks, spices, aromatics, pasta, marinade parts.
const NOT_MEAT = /broth|stock|bouillon|marinade|noodle|garlic|celery|\bground (cumin|ginger|coriander|nutmeg)|black pepper|white pepper|\bpepper\b/i;
const EGG = /\beggs?\b|\begg whites?\b/i;
const BONE_IN = /bone-in|\bribs\b|drumstick/i;

// First match wins, so "bacon-wrapped chicken" is pork and "chicken or turkey" is chicken.
const CLASSIFY: [Protein | null, RegExp][] = [
  ['Seafood', /\b(shrimp|prawns?|salmon|tuna|cod|fish|scallops?|crab)\b/i],
  ['Pork', /\b(pork|bacon|ham|sausage|chorizo|pancetta)\b/i],
  ['Beef', /\b(beef|chuck|brisket|steak|rib ?eye|short ribs?|oxtail)\b/i],
  ['Chicken', /\bchicken\b/i],
  ['Turkey', /\bturkey\b/i],
  [null, /\bmeatballs?\b/i], // meat, but which one is unknowable
];

function toNumber(text: string): number {
  const t = text.trim();
  let m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) / Number(m[2]);
  m = new RegExp(`^(\\d+(?:\\.\\d+)?)?\\s*(${FR})?$`).exec(t);
  if (!m) return NaN;
  return (m[1] ? Number(m[1]) : 0) + (m[2] ? FRACTIONS[m[2]] : 0);
}

function unitKey(unit: string): string {
  const u = unit.toLowerCase().replace(/\.$/, '');
  if (u.startsWith('lb') || u.startsWith('pound')) return 'lb';
  if (u.startsWith('oz') || u.startsWith('ounce')) return 'oz';
  return u.startsWith('k') ? 'kg' : 'g';
}

export type Basis = 'weighed' | 'estimated' | 'unweighable';

export interface MeatLine {
  /** Null when the line names meat without saying which ("Meatballs"). */
  protein: Protein | null;
  /** Midpoint when the recipe gives a range. Zero when unweighable. */
  lb: number;
  basis: Basis;
  boneIn: boolean;
  /** The conversion used, when the amount was estimated. */
  estimate?: string;
}

/** Read one ingredient line. Returns null when the line isn't meat. */
export function parseMeatLine(raw: string): MeatLine | null {
  const line = cleanRecipeLine(raw);
  // A trailing colon is a section label ("For The Shrimp:"), not an ingredient.
  if (!line || line.endsWith(':') || NOT_MEAT.test(line) || EGG.test(line)) return null;
  const hit = CLASSIFY.find(([, rx]) => rx.test(line));
  if (!hit) return null;
  const protein = hit[0];
  const boneIn = BONE_IN.test(line);

  const lead = LEAD.exec(line);
  if (lead) {
    const low = toNumber(lead[1]);
    const high = lead[2] ? toNumber(lead[2]) : low;
    const mid = (low + high) / 2;
    if (Number.isFinite(mid) && mid > 0) {
      const unit = UNIT.exec(line.slice(lead[0].length));
      if (unit) return { protein, lb: (mid * GRAMS[unitKey(unit[1])]) / GRAMS_PER_LB, basis: 'weighed', boneIn };
      const estimate = ESTIMATES.find(e => e.match.test(line));
      if (estimate) return { protein, lb: (mid * estimate.grams) / GRAMS_PER_LB, basis: 'estimated', boneIn, estimate: estimate.label };
    }
  }
  return { protein, lb: 0, basis: 'unweighable', boneIn };
}

export interface UsageMeal { id: string; body?: Pick<MealBody, 'day' | 'recipeId' | 'customName'> | null }
export interface UsageRecipe { id: string; title: string; body?: RecipeBody | null }

export type ProteinTotals = Record<Protein, number>;
const zero = (): ProteinTotals => ({ Beef: 0, Chicken: 0, Pork: 0, Seafood: 0, Turkey: 0 });
const sum = (t: ProteinTotals) => PROTEINS.reduce((n, p) => n + t[p], 0);

export interface MonthUsage { month: string; meals: number; byProtein: ProteinTotals; total: number }
export interface RecipeUsage { id: string; title: string; timesPlanned: number; lb: number }

export interface MeatUsage {
  meals: number;
  firstDay: string | null;
  lastDay: string | null;
  byProtein: ProteinTotals;
  total: number;
  estimated: number;
  /** The conversions behind `estimated`, for the footnote. */
  estimatesUsed: string[];
  boneIn: number;
  /** Planned meals whose recipe names meat with no amount to weigh. */
  unweighableMeals: number;
  months: MonthUsage[];
  topRecipes: RecipeUsage[];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Total meat across planned meals whose day falls in [from, to] (inclusive ISO
 * days). Counts the recipe as written once per planning: the planner doesn't
 * record doubled batches, or whether a planned meal was actually cooked.
 */
export function summarizeMeat(meals: UsageMeal[], recipes: UsageRecipe[], from: string | null, to: string): MeatUsage {
  const recipeById = new Map(recipes.map(r => [r.id, r]));
  const parsed = new Map<string, MeatLine[]>();
  const linesFor = (recipe: UsageRecipe): MeatLine[] => {
    let lines = parsed.get(recipe.id);
    if (!lines) {
      lines = asStringArray(recipe.body?.ingredients).map(parseMeatLine).filter((l): l is MeatLine => l !== null);
      parsed.set(recipe.id, lines);
    }
    return lines;
  };

  const usage: MeatUsage = {
    meals: 0, firstDay: null, lastDay: null, byProtein: zero(), total: 0,
    estimated: 0, estimatesUsed: [], boneIn: 0, unweighableMeals: 0, months: [], topRecipes: [],
  };
  const estimates = new Set<string>();
  const months = new Map<string, MonthUsage>();
  const perRecipe = new Map<string, RecipeUsage>();

  for (const meal of meals) {
    const day = meal.body?.day;
    if (!day || !ISO_DAY.test(day) || day > to || (from && day < from)) continue;
    usage.meals++;
    if (!usage.firstDay || day < usage.firstDay) usage.firstDay = day;
    if (!usage.lastDay || day > usage.lastDay) usage.lastDay = day;

    const key = day.slice(0, 7);
    let month = months.get(key);
    if (!month) { month = { month: key, meals: 0, byProtein: zero(), total: 0 }; months.set(key, month); }
    month.meals++;

    const recipe = meal.body?.recipeId ? recipeById.get(meal.body.recipeId) : undefined;
    if (!recipe) continue; // quick-add meals and deleted recipes carry no ingredients

    let entry = perRecipe.get(recipe.id);
    if (!entry) { entry = { id: recipe.id, title: recipe.title, timesPlanned: 0, lb: 0 }; perRecipe.set(recipe.id, entry); }
    entry.timesPlanned++;

    const lines = linesFor(recipe);
    if (lines.some(l => l.basis === 'unweighable')) usage.unweighableMeals++;
    for (const line of lines) {
      if (!line.protein || line.lb === 0) continue;
      usage.byProtein[line.protein] += line.lb;
      month.byProtein[line.protein] += line.lb;
      entry.lb += line.lb;
      if (line.basis === 'estimated') { usage.estimated += line.lb; if (line.estimate) estimates.add(line.estimate); }
      if (line.boneIn) usage.boneIn += line.lb;
    }
  }

  usage.total = sum(usage.byProtein);
  usage.estimatesUsed = ESTIMATES.map(e => e.label).filter(label => estimates.has(label));
  usage.months = [...months.values()]
    .map(m => ({ ...m, total: sum(m.byProtein) }))
    .sort((a, b) => a.month.localeCompare(b.month));
  usage.topRecipes = [...perRecipe.values()]
    .sort((a, b) => b.timesPlanned - a.timesPlanned || b.lb - a.lb || a.title.localeCompare(b.title));
  return usage;
}
