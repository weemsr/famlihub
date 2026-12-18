"use client";
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { UtensilsCrossed, BarChart3, CalendarDays } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { LIMITS, capLen } from '@/lib/limits';
import Fab from '@/components/Fab';
import PageHeader from '@/components/PageHeader';
import { useUndoDelete } from '@/components/UndoSnackbar';
import { useToday } from '@/components/useToday';
import { MEAL_SLOTS, type MealItem, type RecipeItem } from './_components/constants';
import WeekNavigator from './_components/WeekNavigator';
import DayCard from './_components/DayCard';
import MealModal from './_components/MealModal';
import MealRecipeViewer from './_components/MealRecipeViewer';
import MealInsights from './_components/MealInsights';

function dayLabelFor(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  const dayName = dt.toLocaleDateString('en-US', { weekday: 'long' });
  const monthStr = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${dayName} - ${monthStr} ${dt.getDate()}`;
}

export default function MealsPage() {
  const [meals, setMeals] = useState<MealItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeItem[]>([]);
  const [view, setView] = useState<'plan' | 'insights'>('plan');
  const [weekOffset, setWeekOffset] = useState<number>(0);
  // Rolls over at midnight, so the Monday–Sunday window stays correct on a tab
  // that's been open since yesterday.
  const today = useToday();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewMeal, setViewMeal] = useState<{ meal: MealItem; recipe: RecipeItem; slotId: string } | null>(null);
  const [activeDay, setActiveDay] = useState('');
  const [activeDayLabel, setActiveDayLabel] = useState('');
  const [activeMeal, setActiveMeal] = useState('');
  const [isFabAdd, setIsFabAdd] = useState(false);
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [customName, setCustomName] = useState('');
  const [mealNote, setMealNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { offerUndo, snackbar } = useUndoDelete();

  const loadData = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;

    const [mealsRes, recipesRes] = await Promise.all([
      supabase.from('items').select('*').eq('type', 'meal'),
      supabase.from('items').select('*').eq('type', 'recipe').order('created_at', { ascending: false }),
    ]);

    if (mealsRes.data) setMeals(mealsRes.data as unknown as MealItem[]);
    if (recipesRes.data) setRecipes(recipesRes.data as unknown as RecipeItem[]);
  }, []);

  const loadDataRef = useRef(loadData);
  useEffect(() => { loadDataRef.current = loadData; }, [loadData]);

  useEffect(() => {
    loadDataRef.current();
    const channel = supabase.channel('realtime:meals')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'type=eq.meal' }, () => loadDataRef.current())
      // Recipe edits (rename, new image) must refresh the planner too — meal
      // rows only reference recipes by id, so titles/thumbnails come from the
      // recipes loaded here.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'type=eq.recipe' }, () => loadDataRef.current())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const mealsBySlot = useMemo(() => {
    const m = new Map<string, MealItem[]>();
    const sorted = [...meals].sort((a, b) => {
      const ta = a.created_at || '';
      const tb = b.created_at || '';
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });
    for (const meal of sorted) {
      if (!meal.body) continue;
      const day = meal.body.day;
      const slot = meal.body.mealId;
      if (!day || !slot) continue;
      const key = `${day}:${slot}`;
      const list = m.get(key);
      if (list) list.push(meal); else m.set(key, [meal]);
    }
    return m;
  }, [meals]);

  const recipeById = useMemo(() => {
    const m = new Map<string, RecipeItem>();
    for (const r of recipes) m.set(r.id, r);
    return m;
  }, [recipes]);

  const currentWeek = useMemo(() => {
    const anchor = today;
    const todayIso = `${anchor.getFullYear()}-${String(anchor.getMonth() + 1).padStart(2, '0')}-${String(anchor.getDate()).padStart(2, '0')}`;

    const jsDay = anchor.getDay();
    const daysSinceMonday = jsDay === 0 ? 6 : jsDay - 1;

    const monday = new Date(anchor);
    monday.setDate(anchor.getDate() - daysSinceMonday + weekOffset * 7);

    return Array.from({ length: 7 }).map((_, i) => {
      const curr = new Date(monday);
      curr.setDate(monday.getDate() + i);
      const dayName = curr.toLocaleDateString('en-US', { weekday: 'long' });
      const monthStr = curr.toLocaleDateString('en-US', { month: 'short' });
      const dateNum = curr.getDate();
      const dbKey = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}-${String(curr.getDate()).padStart(2, '0')}`;
      return {
        label: `${dayName} - ${monthStr} ${dateNum}`,
        dbKey,
        dayName,
        isToday: dbKey === todayIso,
      };
    });
  }, [weekOffset, today]);

  const weekRangeLabel = useMemo(() => {
    if (currentWeek.length < 7) return '';
    const first = currentWeek[0];
    const last = currentWeek[6];
    const [fy, fm, fd] = first.dbKey.split('-').map(Number);
    const [ly, lm, ld] = last.dbKey.split('-').map(Number);
    const firstMonth = new Date(fy, fm - 1, fd).toLocaleDateString('en-US', { month: 'short' });
    const lastMonth = new Date(ly, lm - 1, ld).toLocaleDateString('en-US', { month: 'short' });
    const sameMonth = firstMonth === lastMonth && fy === ly;
    return sameMonth ? `${firstMonth} ${fd} – ${ld}` : `${firstMonth} ${fd} – ${lastMonth} ${ld}`;
  }, [currentWeek]);

  const weekQualifier =
    weekOffset === 0 ? 'This Week' :
    weekOffset === 1 ? 'Next Week' :
    weekOffset === -1 ? 'Last Week' :
    null;

  const openAddModal = (dayKey: string, dayLabel: string, mealId: string) => {
    setActiveDay(dayKey);
    setActiveDayLabel(dayLabel);
    setActiveMeal(mealId);
    setSelectedRecipeId('');
    setCustomName('');
    setMealNote('');
    setIsFabAdd(false);
    setSaveError(null);
    setIsModalOpen(true);
  };

  const saveMeal = async () => {
    if (!selectedRecipeId && !customName.trim()) return;
    setLoading(true);
    setSaveError(null);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) { setLoading(false); setSaveError('Not signed in.'); return; }

    const newBody = {
      day: activeDay,
      dayLabel: activeDayLabel,
      mealId: activeMeal,
      recipeId: selectedRecipeId,
      customName: capLen(customName.trim(), LIMITS.title),
      note: capLen(mealNote.trim(), LIMITS.note),
    };

    const { error } = await supabase.from('items').insert({
      type: 'meal',
      title: `${activeDay}-${activeMeal}`,
      body: newBody,
      user_id: userData.user.id,
    });

    setLoading(false);
    if (error) {
      // Keep the modal open so the user's input isn't lost and the failure
      // is visible, instead of closing as if the save succeeded.
      setSaveError(error.message || 'Failed to save meal.');
      return;
    }

    setIsModalOpen(false);
    loadData();
  };

  const removeMeal = async (id: string) => {
    const meal = meals.find(m => m.id === id);
    if (!meal) return;
    const label = (meal.body?.recipeId && recipeById.get(meal.body.recipeId)?.title)
      || meal.body?.customName
      || 'Meal';
    const prevMeals = meals;
    setMeals(meals.filter(m => m.id !== id));
    const { error } = await supabase.from('items').delete().eq('id', id);
    if (error) { setMeals(prevMeals); return; }
    offerUndo(label, meal as unknown as Record<string, unknown>, () => {
      setMeals(prev => (prev.some(m => m.id === meal.id) ? prev : [...prev, meal]));
    });
  };

  const openAddForToday = () => {
    const d = new Date();
    const dbKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const dayLabel = dayLabelFor(dbKey);

    const todaysSlotIds = MEAL_SLOTS.map(s => s.id);
    const booked = new Set(
      meals.filter(m => m.body?.day === dbKey).map(m => m.body.mealId)
    );
    const firstEmpty = todaysSlotIds.find(id => !booked.has(id)) || todaysSlotIds[0];

    setWeekOffset(0);
    openAddModal(dbKey, dayLabel, firstEmpty);
    setIsFabAdd(true);
  };

  return (
    <div style={{ paddingBottom: 'calc(var(--nav-height) + env(safe-area-inset-bottom) + 24px)' }}>
      <PageHeader
        icon={UtensilsCrossed}
        color="#CC3333"
        title="Meals"
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {view === 'plan' && weekOffset !== 0 && (
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className="btn"
                style={{ padding: '6px 12px', fontSize: '0.85rem', width: 'auto', borderRadius: 999, background: 'var(--surface-hover)', color: 'var(--text-primary)', touchAction: 'manipulation' }}
              >
                Today
              </button>
            )}
            {/* Switches the whole tab between the weekly planner and usage insights. */}
            <button
              type="button"
              onClick={() => setView(view === 'plan' ? 'insights' : 'plan')}
              aria-pressed={view === 'insights'}
              className="btn"
              style={{
                padding: '8px 14px', fontSize: '0.85rem', width: 'auto', borderRadius: 999, touchAction: 'manipulation',
                background: view === 'insights' ? 'var(--accent-color)' : 'var(--surface-hover)',
                color: view === 'insights' ? 'white' : 'var(--text-primary)',
              }}
            >
              {view === 'plan' ? <><BarChart3 size={16} /> Insights</> : <><CalendarDays size={16} /> Planner</>}
            </button>
          </div>
        }
      />

      {snackbar}
      {view === 'insights' && <MealInsights meals={meals} recipes={recipes} today={today} />}

      {view === 'plan' && <WeekNavigator
        weekQualifier={weekQualifier}
        weekRangeLabel={weekRangeLabel}
        onPrev={() => setWeekOffset(w => w - 1)}
        onNext={() => setWeekOffset(w => w + 1)}
      />}

      {view === 'plan' && currentWeek.map(dayObj => (
        <DayCard
          key={dayObj.dbKey}
          day={dayObj}
          mealsBySlot={mealsBySlot}
          recipeById={recipeById}
          onAdd={openAddModal}
          onRemove={removeMeal}
          onView={(meal, recipe, slotId) => setViewMeal({ meal, recipe, slotId })}
        />
      ))}

      {isModalOpen && (
        <MealModal
          activeMeal={activeMeal}
          activeDay={activeDay}
          activeDayLabel={activeDayLabel}
          isFabAdd={isFabAdd}
          selectedRecipeId={selectedRecipeId}
          customName={customName}
          mealNote={mealNote}
          recipes={recipes}
          loading={loading}
          saveError={saveError}
          onClose={() => { setIsModalOpen(false); setSaveError(null); }}
          onChangeDay={next => {
            setActiveDay(next);
            setActiveDayLabel(dayLabelFor(next));
          }}
          onSelectRecipe={id => { setSelectedRecipeId(id); setCustomName(''); }}
          onChangeCustomName={v => { setCustomName(v); setSelectedRecipeId(''); }}
          onChangeNote={setMealNote}
          onSave={saveMeal}
        />
      )}

      {viewMeal && (
        <MealRecipeViewer
          recipe={viewMeal.recipe}
          slotLabel={viewMeal.slotId}
          dayLabel={viewMeal.meal.body.dayLabel || dayLabelFor(viewMeal.meal.body.day)}
          note={viewMeal.meal.body.note}
          onClose={() => setViewMeal(null)}
        />
      )}

      {view === 'plan' && !isModalOpen && !viewMeal && (
        <Fab
          ariaLabel="Add meal for today"
          onClick={openAddForToday}
        />
      )}
    </div>
  );
}
