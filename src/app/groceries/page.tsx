"use client";
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Plus, ShoppingBag, Trash2, GripVertical } from 'lucide-react';
import {
  DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors,
  closestCenter, pointerWithin, MeasuringStrategy,
  type CollisionDetection, type DragStartEvent, type DragOverEvent, type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { supabase } from '@/lib/supabase';
import { groceryOrderStamp, type GroceryBody, type GroceryStore } from '@/lib/types';
import { LIMITS, capLen } from '@/lib/limits';
import {
  effectiveOrder, planDrop, sectionList, storeFromContainerId, storeOf, withPlacement,
} from '@/lib/grocery-order';
import PageHeader from '@/components/PageHeader';
import { useUndoDelete } from '@/components/UndoSnackbar';
import SortableGroceryRow from './_components/SortableGroceryRow';
import GroceryDropZone from './_components/GroceryDropZone';

interface GroceryItem {
  id: string;
  title: string;
  is_completed: boolean;
  body: GroceryBody;
  created_at?: string;
}

const SECTIONS: { store: GroceryStore; title: string }[] = [
  { store: 'regular', title: 'Regular Groceries' },
  { store: 'costco', title: 'Costco Run' },
  { store: 'asian', title: 'Asian Market' },
];

/**
 * Prefer whatever the pointer is actually over, and among those prefer a row
 * to a section's drop zone (the zone sits behind its rows). Keyboard drags
 * have no pointer, so they fall back to the nearest centre.
 */
const collisionDetection: CollisionDetection = args => {
  const hits = pointerWithin(args);
  if (hits.length > 0) {
    const rows = hits.filter(h => storeFromContainerId(String(h.id)) === null);
    return rows.length > 0 ? rows : hits;
  }
  return closestCenter(args);
};

export default function GroceriesPage() {
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [inputs, setInputs] = useState<Record<GroceryStore, string>>({ regular: '', costco: '', asian: '' });
  const [loaded, setLoaded] = useState(false);
  const { offerUndo, snackbar } = useUndoDelete();

  // Drag state. The snapshot is the list as it was when the drag began: it is
  // both the revert point and how we tell whether the drop changed anything.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStore, setOverStore] = useState<GroceryStore | null>(null);
  const [originStore, setOriginStore] = useState<GroceryStore | null>(null);
  const dragSnapshot = useRef<GroceryItem[] | null>(null);
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);

  // One pointer sensor covers mouse and touch. Drags only start from the grip,
  // which has touch-action: none, so there's no page scroll to protect and no
  // need for a press-and-hold delay — the old 200ms hold was exactly what iOS
  // reads as "start selecting text". 5px of movement still separates a drag
  // from a stray tap on the handle.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // If the page unmounts mid-drag, don't leave the whole app unselectable.
  useEffect(() => () => document.body.classList.remove('is-dragging'), []);

  // Fetch is separated from state application (applied in a .then callback)
  // for react-hooks/set-state-in-effect compliance; memoized so the mount
  // effect's dependency is stable.
  const loadItems = useCallback(() => {
    const fetchItems = async (): Promise<GroceryItem[] | null> => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return null;
      const { data } = await supabase.from('items').select('*').eq('type', 'grocery');
      return (data as unknown as GroceryItem[]) ?? null;
    };
    fetchItems().then(d => {
      // Don't let a realtime refresh yank the list out from under a drag in
      // progress; the drop's own write triggers a fresh load afterwards.
      if (d && !dragSnapshot.current) setItems(d);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    loadItems();
    const channel = supabase.channel('realtime:groceries')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'type=eq.grocery' }, () => {
        loadItems();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadItems]);

  const lists = useMemo(() => ({
    regular: sectionList(items, 'regular'),
    costco: sectionList(items, 'costco'),
    asian: sectionList(items, 'asian'),
  }), [items]);

  const addItem = async (store: GroceryStore) => {
    const text = capLen(inputs[store].trim(), LIMITS.title);
    if (!text) return;

    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;

    const previous = inputs[store];
    setInputs(prev => ({ ...prev, [store]: '' }));

    const body: GroceryBody = { store, order: groceryOrderStamp() };
    const { data, error } = await supabase.from('items').insert({
      type: 'grocery',
      title: text,
      body,
      user_id: userData.user.id,
    }).select().single();

    if (error) {
      setInputs(prev => ({ ...prev, [store]: previous }));
      return;
    }
    // Show it immediately instead of waiting for the realtime echo.
    if (data) setItems(prev => [...prev, data as unknown as GroceryItem]);
  };

  const toggleItem = async (id: string, currentStatus: boolean) => {
    const prevItems = items;
    setItems(items.map(i => i.id === id ? { ...i, is_completed: !currentStatus } : i));
    const { error } = await supabase.from('items').update({ is_completed: !currentStatus }).eq('id', id);
    if (error) setItems(prevItems);
  };

  const deleteItem = async (id: string) => {
    const item = items.find(i => i.id === id);
    if (!item) return;
    const prevItems = items;
    setItems(items.filter(i => i.id !== id));
    const { error } = await supabase.from('items').delete().eq('id', id);
    if (error) { setItems(prevItems); return; }
    offerUndo(item.title, item as unknown as Record<string, unknown>, () => {
      setItems(prev => (prev.some(i => i.id === item.id) ? prev : [...prev, item]));
    });
  };

  /**
   * Delete every item in one section. Confirmed first because it's a bulk
   * action, and still undoable afterwards: the deleted rows are kept whole so
   * Undo re-inserts them with their original ids, order, and checked state.
   */
  const clearSection = async (store: GroceryStore, title: string) => {
    const doomed = sectionList(items, store);
    const count = doomed.length;
    if (count === 0) return;
    const noun = `${count} item${count === 1 ? '' : 's'}`;
    if (typeof window !== 'undefined' && !window.confirm(`Delete all ${noun} from ${title}?`)) return;

    const ids = new Set(doomed.map(i => i.id));
    const prevItems = items;
    setItems(prev => prev.filter(i => !ids.has(i.id)));
    const { error } = await supabase.from('items').delete().in('id', [...ids]);
    if (error) { setItems(prevItems); return; }

    offerUndo(
      title,
      doomed as unknown as Record<string, unknown>[],
      () => setItems(prev => [...prev, ...doomed.filter(d => !prev.some(p => p.id === d.id))]),
      `Cleared ${noun} from ${title}`,
    );
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    // The finger crosses other sections' text and inputs on the way to the
    // target; make the whole page unselectable for the drag and drop any
    // selection the long-press already began.
    document.body.classList.add('is-dragging');
    window.getSelection()?.removeAllRanges();
    dragSnapshot.current = itemsRef.current;
    setActiveId(String(active.id));
    const dragged = itemsRef.current.find(i => i.id === active.id);
    setOriginStore(dragged ? storeOf(dragged) : null);
  };

  /**
   * Crossing into another section happens here, mid-drag, so the row visibly
   * joins the section under the finger and can then be positioned within it.
   * Reordering inside a section is left to the sortable animation until drop.
   */
  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) { setOverStore(null); return; }
    const current = itemsRef.current;
    const dragged = current.find(i => i.id === active.id);
    if (!dragged) return;

    const overId = String(over.id);
    const overItem = current.find(i => i.id === overId);
    const target = storeFromContainerId(overId) ?? (overItem ? storeOf(overItem) : null);
    setOverStore(target);
    if (!target || target === storeOf(dragged)) return;

    const plan = planDrop(current, dragged.id, overId);
    if (plan) setItems(prev => prev.map(i => (i.id === dragged.id ? withPlacement(i, plan) : i)));
  };

  const endDrag = () => {
    document.body.classList.remove('is-dragging');
    dragSnapshot.current = null;
    setActiveId(null);
    setOverStore(null);
    setOriginStore(null);
  };

  const handleDragCancel = () => {
    const snapshot = dragSnapshot.current;
    endDrag();
    if (snapshot) setItems(snapshot);
  };

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    const snapshot = dragSnapshot.current;
    endDrag();
    if (!snapshot) return;
    // Released outside every section: treat as a cancel, including undoing any
    // section change that happened while hovering.
    if (!over) { setItems(snapshot); return; }

    const id = String(active.id);
    let next = itemsRef.current;
    const plan = planDrop(next, id, String(over.id));
    if (plan) {
      next = next.map(i => (i.id === id ? withPlacement(i, plan) : i));
      setItems(next);
    }

    const before = snapshot.find(i => i.id === id);
    const after = next.find(i => i.id === id);
    if (!before || !after) return;
    if (storeOf(before) === storeOf(after) && effectiveOrder(before) === effectiveOrder(after)) return;

    // Only the moved row is written: its order already sits between its new
    // neighbours, and its store changes if it crossed sections.
    const { error } = await supabase.from('items').update({ body: after.body }).eq('id', id);
    if (error) setItems(snapshot);
  };

  const activeItem = activeId ? items.find(i => i.id === activeId) ?? null : null;
  const dragging = activeItem !== null;

  return (
    <div>
      <PageHeader icon={ShoppingBag} color="#E05B1C" title="Groceries" />
      {snackbar}

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        // Sections grow and shrink as a row crosses between them, so their
        // drop zones must be re-measured continuously during the drag.
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {SECTIONS.map(({ store, title }) => {
          const list = lists[store];
          return (
            <div key={store} className="card" style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 16 }}>
                <h3 style={{ marginBottom: 0 }}>{title}</h3>
                {list.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearSection(store, title)}
                    aria-label={`Delete all items from ${title}`}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
                      padding: '6px 10px', fontSize: '0.8rem', fontWeight: 600,
                      borderRadius: 999, border: '1px solid var(--hairline-strong)',
                      background: 'transparent', color: 'var(--danger-color)',
                      cursor: 'pointer', touchAction: 'manipulation',
                    }}
                  >
                    <Trash2 size={14} /> Clear all
                  </button>
                )}
              </div>

              <div className="flex gap-2" style={{ marginBottom: 12 }}>
                <input
                  type="text"
                  className="input"
                  placeholder={`Add to ${title}...`}
                  value={inputs[store]}
                  onChange={e => setInputs(prev => ({ ...prev, [store]: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && addItem(store)}
                  maxLength={LIMITS.title}
                />
                <button className="btn" style={{ padding: '0 16px', width: 'auto' }} onClick={() => addItem(store)} aria-label={`Add to ${title}`}>
                  <Plus size={24} />
                </button>
              </div>

              <GroceryDropZone
                store={store}
                ids={list.map(i => i.id)}
                // Only a move *into* this section is highlighted; reordering
                // within the section it started in needs no extra cue.
                highlight={dragging && overStore === store && originStore !== store}
              >
                {!loaded && list.length === 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 0' }}>
                    <div className="skeleton" style={{ height: 14, width: '58%' }} />
                    <div className="skeleton" style={{ height: 14, width: '36%' }} />
                  </div>
                )}
                {loaded && list.length === 0 && (
                  <span style={{ color: 'var(--text-secondary)', fontSize: 14, padding: '12px 0' }}>
                    {dragging ? 'Drop here' : 'No items yet.'}
                  </span>
                )}
                {list.map(item => (
                  <SortableGroceryRow
                    key={item.id}
                    id={item.id}
                    title={item.title}
                    isCompleted={item.is_completed}
                    onToggle={() => toggleItem(item.id, item.is_completed)}
                    onDelete={() => deleteItem(item.id)}
                  />
                ))}
              </GroceryDropZone>
            </div>
          );
        })}

        {/* Rendered outside the sections so the dragged row can travel between
            them without being clipped or remounted under the finger. */}
        <DragOverlay>
          {activeItem ? (
            <div
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px',
                background: 'var(--surface-color)', borderRadius: 12,
                border: '1px solid var(--hairline-strong)',
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.18)', cursor: 'grabbing',
              }}
            >
              <GripVertical size={18} style={{ color: 'var(--text-secondary)' }} />
              <span className={`checkbox-label ${activeItem.is_completed ? 'completed' : ''}`}>{activeItem.title}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
