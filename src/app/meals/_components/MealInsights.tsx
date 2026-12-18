"use client";
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { PROTEINS, summarizeMeat, type Protein, type ProteinTotals } from '@/lib/meat-usage';
import type { MealItem, RecipeItem } from './constants';

type Range = '30' | '90' | 'all';
const RANGES: { id: Range; label: string }[] = [
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: 'all', label: 'All time' },
];

/** Colour follows the protein, in fixed order — never its rank or the filter. */
const SERIES: Record<Protein, string> = {
  Beef: 'var(--series-1)', Chicken: 'var(--series-2)', Pork: 'var(--series-3)',
  Seafood: 'var(--series-4)', Turkey: 'var(--series-5)',
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtLb = (n: number) => (n >= 100 ? String(Math.round(n)) : n.toFixed(1));
const parseDay = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDay = (day: string) => parseDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const sectionLabel: React.CSSProperties = {
  fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 12,
};
const BAR = 16;

function Swatch({ protein }: { protein: Protein }) {
  return <span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: SERIES[protein], flexShrink: 0, display: 'inline-block' }} />;
}

/** One month's split as a stacked bar: 2px surface gaps, square at the baseline, rounded at the data end. */
function StackedBar({ parts, scale }: { parts: ProteinTotals; scale: number }) {
  const present = PROTEINS.filter(p => parts[p] > 0);
  return (
    <div aria-hidden style={{ display: 'flex', gap: 2, height: BAR, flex: 1, minWidth: 0 }}>
      {present.map((p, i) => (
        <div
          key={p}
          style={{
            width: `${(parts[p] / scale) * 100}%`, minWidth: 2, background: SERIES[p],
            borderRadius: i === present.length - 1 ? '0 4px 4px 0' : 0,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Meat usage read from the recipes behind the meal plan: a headline total,
 * ranked bars by protein, a stacked bar per month, and the most-planned recipes.
 * Works entirely from the meals and recipes the planner already has loaded.
 */
export default function MealInsights({ meals, recipes, today }: { meals: MealItem[]; recipes: RecipeItem[]; today: Date }) {
  const [range, setRange] = useState<Range>('all');
  const [openMonth, setOpenMonth] = useState<string | null>(null);

  const todayIso = iso(today);
  const from = useMemo(() => {
    if (range === 'all') return null;
    const d = new Date(today);
    d.setDate(d.getDate() - (Number(range) - 1));
    return iso(d);
  }, [range, today]);

  // Future plans aren't usage yet, so the window always ends today.
  const usage = useMemo(() => summarizeMeat(meals, recipes, from, todayIso), [meals, recipes, from, todayIso]);

  const days = range === 'all'
    ? (usage.firstDay ? Math.round((today.getTime() - parseDay(usage.firstDay).getTime()) / 86400000) + 1 : 0)
    : Number(range);
  const perWeek = days >= 7 ? usage.total / (days / 7) : null;

  const ranked = PROTEINS.filter(p => usage.byProtein[p] > 0).sort((a, b) => usage.byProtein[b] - usage.byProtein[a]);
  const topProtein = ranked.length ? usage.byProtein[ranked[0]] : 0;
  const monthScale = Math.max(0, ...usage.months.map(m => m.total));
  const spansYears = new Set(usage.months.map(m => m.month.slice(0, 4))).size > 1;
  const monthLabel = (key: string) => {
    const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
    return d.toLocaleDateString('en-US', spansYears ? { month: 'short', year: '2-digit' } : { month: 'short' });
  };
  const top = usage.topRecipes.slice(0, 8);

  return (
    <div>
      <div role="group" aria-label="Time range" style={{ display: 'flex', gap: 4, background: 'var(--surface-hover)', padding: 4, borderRadius: 999, marginBottom: 16 }}>
        {RANGES.map(r => {
          const active = range === r.id;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => { setRange(r.id); setOpenMonth(null); }}
              aria-pressed={active}
              style={{
                flex: 1, padding: '8px 6px', fontSize: '0.85rem', fontWeight: 700, borderRadius: 999,
                background: active ? 'var(--surface-color)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: active ? '0 1px 4px var(--hairline-strong)' : 'none',
                border: 'none', cursor: 'pointer', touchAction: 'manipulation',
              }}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {usage.meals === 0 ? (
        <div className="card">
          <p style={{ color: 'var(--text-secondary)' }}>No meals planned in this period yet.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <div style={sectionLabel}>Meat planned</div>
            <div style={{ fontSize: 48, fontWeight: 700, lineHeight: 1, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              {fmtLb(usage.total)}<span style={{ fontSize: 20, fontWeight: 600, color: 'var(--text-secondary)', marginLeft: 6 }}>lb</span>
            </div>
            <p className="text-sm" style={{ color: 'var(--text-secondary)', marginTop: 10 }}>
              {usage.firstDay && usage.lastDay && `${fmtDay(usage.firstDay)} – ${fmtDay(usage.lastDay)} · `}
              {usage.meals} meal{usage.meals === 1 ? '' : 's'}
              {perWeek !== null && usage.total > 0 && ` · about ${fmtLb(perWeek)} lb a week`}
            </p>
          </div>

          {usage.total === 0 ? (
            <div className="card">
              <p style={{ color: 'var(--text-secondary)' }}>
                None of the recipes planned in this period list meat with an amount that can be weighed.
              </p>
            </div>
          ) : (
            <>
              <div className="card">
                <div style={sectionLabel}>By protein</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {ranked.map(p => (
                    <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ width: 64, flexShrink: 0, fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>{p}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ width: `${(usage.byProtein[p] / topProtein) * 100}%`, minWidth: 2, height: BAR, background: SERIES[p], borderRadius: '0 4px 4px 0' }} />
                      </div>
                      <span style={{ width: 58, flexShrink: 0, textAlign: 'right', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                        {fmtLb(usage.byProtein[p])} lb
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <div style={sectionLabel}>By month</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginBottom: 14 }}>
                  {PROTEINS.filter(p => usage.byProtein[p] > 0).map(p => (
                    <span key={p} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      <Swatch protein={p} /> {p}
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {usage.months.map(m => {
                    const open = openMonth === m.month;
                    return (
                      <div key={m.month} style={{ borderTop: '1px solid var(--hairline)' }}>
                        <button
                          type="button"
                          onClick={() => setOpenMonth(open ? null : m.month)}
                          aria-expanded={open}
                          aria-label={`${monthLabel(m.month)}: ${fmtLb(m.total)} pounds across ${m.meals} meals. ${open ? 'Hide' : 'Show'} breakdown`}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, padding: '6px 0',
                            background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit', touchAction: 'manipulation',
                          }}
                        >
                          <span style={{ width: 48, flexShrink: 0, textAlign: 'left', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>{monthLabel(m.month)}</span>
                          <StackedBar parts={m.byProtein} scale={monthScale} />
                          <span style={{ width: 58, flexShrink: 0, textAlign: 'right', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                            {fmtLb(m.total)} lb
                          </span>
                          {open
                            ? <ChevronUp size={16} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                            : <ChevronDown size={16} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />}
                        </button>
                        {open && (
                          <div style={{ padding: '2px 0 12px 58px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {PROTEINS.filter(p => m.byProtein[p] > 0).map(p => (
                              <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                                <Swatch protein={p} />
                                <span style={{ flex: 1 }}>{p}</span>
                                <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{fmtLb(m.byProtein[p])} lb</span>
                              </div>
                            ))}
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              {m.meals} meal{m.meals === 1 ? '' : 's'} planned{m.total === 0 ? ', none with weighable meat' : ''}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {top.length > 0 && (
            <div className="card">
              <div style={sectionLabel}>Most planned</div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {top.map((r, i) => (
                  <div key={r.id} style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '10px 0', borderTop: i === 0 ? 'none' : '1px solid var(--hairline)' }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)' }}>{r.title}</span>
                    <span style={{ flexShrink: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                      {r.timesPlanned}×{r.lb > 0 ? ` · ${fmtLb(r.lb)} lb` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55, padding: '0 4px' }}>
            <p style={{ marginBottom: 6 }}>
              Read from each recipe&apos;s ingredients as written. A planned meal counts whether or not it was cooked, and doubled batches aren&apos;t recorded.
            </p>
            {usage.estimated > 0 && (
              <p style={{ marginBottom: 6 }}>
                {fmtLb(usage.estimated)} lb is estimated from cups, slices or pieces ({usage.estimatesUsed.join('; ')}).
              </p>
            )}
            {usage.boneIn > 0 && <p style={{ marginBottom: 6 }}>{fmtLb(usage.boneIn)} lb is weighed bone-in, so the edible meat is less.</p>}
            {usage.unweighableMeals > 0 && (
              <p style={{ marginBottom: 6 }}>
                {usage.unweighableMeals} meal{usage.unweighableMeals === 1 ? '' : 's'} used a recipe that lists meat without an amount; {usage.unweighableMeals === 1 ? 'it isn’t' : 'those aren’t'} in the totals.
              </p>
            )}
            <p>Broths, stocks and eggs are not counted.</p>
          </div>
        </>
      )}
    </div>
  );
}
