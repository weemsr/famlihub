import type { GroceryBody, GroceryStore } from './types';

/**
 * Ordering and cross-section moves for the Groceries tab, kept free of React
 * and dnd-kit so the rules can be unit tested.
 *
 * Sort rule: one continuous number line. An item's effective sort key is its
 * `body.order` when set, otherwise its `created_at` epoch ms. New items stamp
 * `order = Date.now()`, so they land below everything else, and legacy rows
 * without an `order` keep their creation-time position on the same scale.
 * A move only ever rewrites the moved row: its new order is placed between its
 * new neighbours, so no other row needs a DB write.
 */

export interface OrderableGrocery {
  id: string;
  body?: GroceryBody;
  created_at?: string;
}

export const STORES: readonly GroceryStore[] = ['regular', 'costco', 'asian'];

const CONTAINER_PREFIX = 'store:';

/** Drop-zone id for a section. Distinct from item ids, which are UUIDs. */
export function containerId(store: GroceryStore): string {
  return `${CONTAINER_PREFIX}${store}`;
}

/** The store a drop-zone id refers to, or null if the id is an item. */
export function storeFromContainerId(id: string): GroceryStore | null {
  if (!id.startsWith(CONTAINER_PREFIX)) return null;
  const store = id.slice(CONTAINER_PREFIX.length) as GroceryStore;
  return STORES.includes(store) ? store : null;
}

/** Rows without a store predate the field and have always shown under Regular. */
export function storeOf(item: OrderableGrocery): GroceryStore {
  const store = item.body?.store;
  return store && STORES.includes(store) ? store : 'regular';
}

export function effectiveOrder(item: OrderableGrocery): number {
  const order = item.body?.order;
  if (typeof order === 'number' && Number.isFinite(order)) return order;
  return item.created_at ? new Date(item.created_at).getTime() : 0;
}

export function compareGrocery(a: OrderableGrocery, b: OrderableGrocery): number {
  return effectiveOrder(a) - effectiveOrder(b);
}

/** A section's items in display order. */
export function sectionList<T extends OrderableGrocery>(items: T[], store: GroceryStore): T[] {
  return items.filter(i => storeOf(i) === store).sort(compareGrocery);
}

/** An order value that sorts strictly between two neighbours. */
export function orderBetween(before: number | undefined, after: number | undefined, now: number): number {
  if (before !== undefined && after !== undefined) return (before + after) / 2;
  if (before !== undefined) return before + 1;
  if (after !== undefined) return after - 1;
  return now;
}

export interface Placement {
  store: GroceryStore;
  order: number;
}

/**
 * Where the dragged item lands when released over `overId`, which is either
 * another item or a section's drop zone. Returns null when nothing would
 * change, so the caller can skip the DB write.
 *
 * - Over an item in the same section: take that item's slot (normal reorder).
 * - Over an item in another section: slot in just before it.
 * - Over a section's empty space: go to the end of that section.
 */
export function planDrop(
  items: OrderableGrocery[],
  activeId: string,
  overId: string,
  now: number = Date.now(),
): Placement | null {
  const active = items.find(i => i.id === activeId);
  if (!active || activeId === overId) return null;
  const fromStore = storeOf(active);

  const zoneStore = storeFromContainerId(overId);
  if (zoneStore) {
    const others = sectionList(items, zoneStore).filter(i => i.id !== activeId);
    const last = others[others.length - 1];
    if (zoneStore === fromStore && (!last || effectiveOrder(active) > effectiveOrder(last))) {
      return null; // already at the end of its own section
    }
    return { store: zoneStore, order: orderBetween(last ? effectiveOrder(last) : undefined, undefined, now) };
  }

  const over = items.find(i => i.id === overId);
  if (!over) return null;
  const toStore = storeOf(over);

  if (toStore === fromStore) {
    const list = sectionList(items, toStore);
    const from = list.findIndex(i => i.id === activeId);
    const to = list.findIndex(i => i.id === overId);
    if (from < 0 || to < 0 || from === to) return null;
    const reordered = list.slice();
    reordered.splice(to, 0, reordered.splice(from, 1)[0]);
    const before = reordered[to - 1];
    const after = reordered[to + 1];
    return {
      store: toStore,
      order: orderBetween(
        before ? effectiveOrder(before) : undefined,
        after ? effectiveOrder(after) : undefined,
        now,
      ),
    };
  }

  const list = sectionList(items, toStore);
  const idx = list.findIndex(i => i.id === overId);
  const before = list[idx - 1];
  return {
    store: toStore,
    order: orderBetween(before ? effectiveOrder(before) : undefined, effectiveOrder(over), now),
  };
}

/** Apply a placement to one row's body, preserving its other fields. */
export function withPlacement<T extends OrderableGrocery>(item: T, placement: Placement): T {
  return { ...item, body: { ...(item.body || {}), store: placement.store, order: placement.order } };
}
