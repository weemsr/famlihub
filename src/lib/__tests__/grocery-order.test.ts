import { describe, it, expect } from 'vitest';
import {
  containerId, storeFromContainerId, storeOf, sectionList, planDrop, withPlacement,
  orderBetween, type OrderableGrocery,
} from '../grocery-order';
import type { GroceryStore } from '../types';

const g = (id: string, store: GroceryStore | undefined, order?: number): OrderableGrocery =>
  ({ id, body: { ...(store ? { store } : {}), ...(order !== undefined ? { order } : {}) } });

// Regular: a(10) b(20) c(30) | Costco: x(100) y(200) | Asian: empty
const items = () => [g('a', 'regular', 10), g('b', 'regular', 20), g('c', 'regular', 30),
                     g('x', 'costco', 100), g('y', 'costco', 200)];

/** Apply a plan and return each section's ids in display order. */
function layout(list: OrderableGrocery[], activeId: string, overId: string) {
  const plan = planDrop(list, activeId, overId, 999);
  const next = plan ? list.map(i => (i.id === activeId ? withPlacement(i, plan) : i)) : list;
  return {
    plan,
    regular: sectionList(next, 'regular').map(i => i.id),
    costco: sectionList(next, 'costco').map(i => i.id),
    asian: sectionList(next, 'asian').map(i => i.id),
  };
}

describe('container ids', () => {
  it('round-trips and rejects item ids', () => {
    expect(storeFromContainerId(containerId('costco'))).toBe('costco');
    expect(storeFromContainerId('3f2a-uuid')).toBeNull();
    expect(storeFromContainerId('store:walmart')).toBeNull();
  });

  it('treats store-less legacy rows as Regular', () => {
    expect(storeOf(g('old', undefined, 1))).toBe('regular');
  });
});

describe('orderBetween', () => {
  it('handles both, one, or no neighbours', () => {
    expect(orderBetween(10, 20, 0)).toBe(15);
    expect(orderBetween(10, undefined, 0)).toBe(11);
    expect(orderBetween(undefined, 10, 0)).toBe(9);
    expect(orderBetween(undefined, undefined, 42)).toBe(42);
  });
});

describe('planDrop — within a section', () => {
  it('moves an item down', () => {
    expect(layout(items(), 'a', 'c').regular).toEqual(['b', 'c', 'a']);
  });

  it('moves an item up', () => {
    expect(layout(items(), 'c', 'a').regular).toEqual(['c', 'a', 'b']);
  });

  it('is a no-op when dropped on itself', () => {
    expect(planDrop(items(), 'b', 'b')).toBeNull();
  });
});

describe('planDrop — across sections', () => {
  it('drops before the hovered item in another section', () => {
    const r = layout(items(), 'a', 'y');
    expect(r.plan?.store).toBe('costco');
    expect(r.regular).toEqual(['b', 'c']);
    expect(r.costco).toEqual(['x', 'a', 'y']);
  });

  it('can land at the top of another section', () => {
    expect(layout(items(), 'c', 'x').costco).toEqual(['c', 'x', 'y']);
  });

  it('appends when dropped on a section’s empty space', () => {
    expect(layout(items(), 'b', containerId('costco')).costco).toEqual(['x', 'y', 'b']);
  });

  it('can move into an empty section', () => {
    const r = layout(items(), 'x', containerId('asian'));
    expect(r.asian).toEqual(['x']);
    expect(r.costco).toEqual(['y']);
    expect(r.plan?.order).toBe(999); // no neighbours → "now"
  });

  it('moves a legacy store-less row out of Regular', () => {
    const list = [g('legacy', undefined, 5), ...items()];
    expect(layout(list, 'legacy', containerId('asian')).asian).toEqual(['legacy']);
  });
});

describe('planDrop — own section’s empty space', () => {
  it('moves to the end when not already last', () => {
    expect(layout(items(), 'a', containerId('regular')).regular).toEqual(['b', 'c', 'a']);
  });

  it('is a no-op when already last', () => {
    expect(planDrop(items(), 'c', containerId('regular'))).toBeNull();
  });
});

describe('withPlacement', () => {
  it('keeps unrelated body fields', () => {
    const item = { id: 'a', body: { store: 'regular' as GroceryStore, order: 1, note: 'ripe' } as never };
    const moved = withPlacement(item, { store: 'costco', order: 5 });
    expect(moved.body).toEqual({ store: 'costco', order: 5, note: 'ripe' });
  });
});
