/**
 * Lightweight in-app event used to refresh shared chrome (the sidebar
 * “today’s portion” card) after a khatma is created, deleted or left
 * without a route change.
 */
const EVENT = 'khatma:changed';

export function emitKhatmasChanged(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onKhatmasChanged(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
