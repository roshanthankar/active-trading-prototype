// Tiny global store. Every component re-renders on change (the app is small and
// prices tick at most ~4 times a second), so there is no selector plumbing.
import { useEffect, useState } from 'preact/hooks';

const listeners = new Set();
let version = 0;
let scheduled = false;

export const S = {}; // the state object, filled by data.js / scenes.js

export function emit() {
  version++;
  if (scheduled) return;
  scheduled = true;
  const flush = () => { if (!scheduled) return; scheduled = false; listeners.forEach((fn) => fn(version)); };
  requestAnimationFrame(flush);
  setTimeout(flush, 100); // animation frames can stall (hidden tab, headless QA); never leave the screen stale for long
}

/** Mutate state then re-render: set(s => { s.x = 1 }) */
export function set(fn) {
  fn(S);
  emit();
}

export function useStore() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = (v) => force(v);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);
  return S;
}

let uid = 1;
export const nextId = (p = 'id') => `${p}${uid++}`;
