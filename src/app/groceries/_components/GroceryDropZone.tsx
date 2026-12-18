"use client";
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { containerId } from '@/lib/grocery-order';
import type { GroceryStore } from '@/lib/types';

/**
 * One section's list as a drop target. Registering the section itself as a
 * droppable (not just its rows) is what lets an item land in an empty section,
 * or below the last row of a full one.
 */
export default function GroceryDropZone({
  store,
  ids,
  highlight,
  children,
}: {
  store: GroceryStore;
  ids: string[];
  /** A drag from another section is currently hovering here. */
  highlight: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: containerId(store) });

  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      <div
        ref={setNodeRef}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          // Always leave a target to drop onto, even when the section is empty.
          minHeight: 48,
          margin: '0 -8px',
          padding: '4px 8px',
          borderRadius: 12,
          outline: highlight ? '2px dashed var(--accent-color)' : '2px dashed transparent',
          background: highlight ? 'color-mix(in srgb, var(--accent-color) 10%, transparent)' : 'transparent',
          transition: 'background 120ms ease, outline-color 120ms ease',
        }}
      >
        {children}
      </div>
    </SortableContext>
  );
}
