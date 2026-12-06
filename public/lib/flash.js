// One-shot hand-off between views (module state, never persisted).
// The record view calls setFlash('postChecklist', [...]) after a successful save; the member detail view
// calls takeFlash('postChecklist') once when it renders. Reading clears it, so a reload or a later visit shows nothing.
const store = new Map();

export function setFlash(key, value) {
  store.set(key, value);
}

export function takeFlash(key) {
  const value = store.get(key);
  store.delete(key);
  return value;
}
