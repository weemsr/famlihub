"use client";
import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Keeps a tapped element where it is on screen across a layout change.
 *
 * Opening one card in an accordion closes the card that was open. When that
 * card is above the one just tapped, everything below it slides up by its full
 * height — the title under the user's finger jumped 443px in Recipes. Safari
 * has no CSS scroll anchoring (`overflow-anchor`), so it has to be done by hand.
 *
 * Call the returned function with the tapped element *before* the state change;
 * after React commits, the page is scrolled by however far that element moved.
 */
export function useScrollAnchor() {
  const pending = useRef<{ el: HTMLElement; top: number } | null>(null);

  // No dependency list on purpose: it has to run after whichever render the
  // state change produces, and is a no-op unless an anchor was just set.
  useLayoutEffect(() => {
    const anchor = pending.current;
    if (!anchor) return;
    pending.current = null;
    if (!anchor.el.isConnected) return;
    const moved = anchor.el.getBoundingClientRect().top - anchor.top;
    if (Math.abs(moved) > 1) window.scrollBy(0, moved);
  });

  return useCallback((el: HTMLElement | null) => {
    if (el) pending.current = { el, top: el.getBoundingClientRect().top };
  }, []);
}
