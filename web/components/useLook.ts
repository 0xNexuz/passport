"use client";

import { useEffect, useRef } from "react";

// One pointer listener for the whole page. Each subscriber gets the pointer position at most once per frame.
type Sub = (x: number, y: number) => void;
const subs = new Set<Sub>();
let px = -1;
let py = -1;
let frame = 0;
let bound = false;

function flush() {
  frame = 0;
  subs.forEach((s) => s(px, py));
}
function onPointer(e: PointerEvent) {
  px = e.clientX;
  py = e.clientY;
  if (!frame) frame = requestAnimationFrame(flush);
}
function onScroll() {
  if (px >= 0 && !frame) frame = requestAnimationFrame(flush);
}

/**
 * Makes an element "look" at the pointer. Sets --lx and --ly on it, each from -1 to 1, pointing from the element's
 * centre towards the pointer (full strength once the pointer is `reach` pixels away). CSS does the actual moving.
 * On touch screens it follows taps and drags. Does nothing when the visitor prefers reduced motion.
 */
export function useLook<T extends HTMLElement | SVGElement>(reach = 320) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sub: Sub = (x, y) => {
      const b = el.getBoundingClientRect();
      const dx = x - (b.left + b.width / 2);
      const dy = y - (b.top + b.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / reach) / d;
      el.style.setProperty("--lx", (dx * k).toFixed(3));
      el.style.setProperty("--ly", (dy * k).toFixed(3));
    };
    subs.add(sub);
    if (!bound) {
      bound = true;
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onPointer, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
    }
    if (px >= 0) sub(px, py);
    return () => {
      subs.delete(sub);
    };
  }, [reach]);
  return ref;
}
