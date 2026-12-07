/**
 * localStorage utilities for managing drawings.
 *
 * Schema (unchanged from the first version, so old drawings still load):
 * - localdraw:drawings     → array of metadata { id, name, createdAt, updatedAt }
 * - localdraw:drawing:<id> → scene data { elements, appState, files }
 *
 * UI preferences:
 * - localdraw:activeId     → id of the last opened drawing
 * - localdraw:sidebarOpen  → "true" | "false"
 *
 * Write functions throw StorageFullError when the quota is reached, except
 * the preference setters, which ignore errors.
 */

const DRAWINGS_KEY = 'localdraw:drawings';
const ACTIVE_KEY = 'localdraw:activeId';
const SIDEBAR_KEY = 'localdraw:sidebarOpen';

/**
 * Background for new drawings. The app always uses Excalidraw's dark theme,
 * which shows the canvas through an invert filter. So white is shown as
 * near-black, and a dark color would be shown as light gray.
 */
export const DEFAULT_BACKGROUND = '#ffffff';

/** Thrown when localStorage has no space left for a save. */
export class StorageFullError extends Error {}

function drawingKey(id) {
  return `localdraw:drawing:${id}`;
}

/** Parse a JSON value from localStorage. Return the fallback if missing or corrupt. */
function readJSON(key, fallback) {
  try {
    const json = localStorage.getItem(key);
    return json ? JSON.parse(json) : fallback;
  } catch {
    return fallback;
  }
}

/** Write a value to localStorage. Throw StorageFullError when the quota is reached. */
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (error?.name === 'QuotaExceededError' || error?.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      throw new StorageFullError();
    }
    throw error;
  }
}

/** @returns {Array<{id: string, name: string, createdAt: number, updatedAt: number}>} */
export function getDrawingList() {
  const list = readJSON(DRAWINGS_KEY, []);
  return Array.isArray(list) ? list : [];
}

/** @returns {{elements: Array, appState: object, files: object} | null} */
export function getDrawingData(id) {
  return readJSON(drawingKey(id), null);
}

/** Return the first free name of the form "Drawing N". */
function nextDrawingName(drawings) {
  const used = new Set(drawings.map((d) => d.name));
  let n = drawings.length + 1;
  while (used.has(`Drawing ${n}`)) n++;
  return `Drawing ${n}`;
}

/** Create an empty drawing with the default (black) background and return its metadata. */
export function createDrawing() {
  const drawings = getDrawingList();
  const now = Date.now();
  const drawing = {
    id: crypto.randomUUID(),
    name: nextDrawingName(drawings),
    createdAt: now,
    updatedAt: now,
  };

  writeJSON(drawingKey(drawing.id), {
    elements: [],
    appState: { theme: 'dark', viewBackgroundColor: DEFAULT_BACKGROUND },
    files: {},
  });
  try {
    writeJSON(DRAWINGS_KEY, [...drawings, drawing]);
  } catch (error) {
    localStorage.removeItem(drawingKey(drawing.id));
    throw error;
  }
  return drawing;
}

/**
 * Save the scene of a drawing. Only a small set of appState fields is kept.
 *
 * Set `contentChanged` when elements or files changed: this also updates the
 * "last edited" time. Without it, only the view (zoom, scroll, background) is
 * saved and the stored elements are kept. So a second tab that only scrolls
 * does not overwrite drawing changes made in another tab.
 */
export function saveDrawingData(id, { elements, appState, files }, contentChanged) {
  // Another tab can delete the drawing. Do not write its scene back then.
  const drawings = getDrawingList();
  const drawing = drawings.find((d) => d.id === id);
  if (!drawing) return;

  const stored = contentChanged ? null : getDrawingData(id);
  writeJSON(drawingKey(id), {
    elements: stored?.elements ?? elements,
    appState: {
      viewBackgroundColor: appState?.viewBackgroundColor,
      theme: appState?.theme,
      zoom: appState?.zoom,
      scrollX: appState?.scrollX,
      scrollY: appState?.scrollY,
    },
    files: stored?.files ?? files ?? {},
  });

  if (contentChanged) {
    drawing.updatedAt = Date.now();
    writeJSON(DRAWINGS_KEY, drawings);
  }
}

export function renameDrawing(id, name) {
  const drawings = getDrawingList();
  const drawing = drawings.find((d) => d.id === id);
  if (drawing) {
    drawing.name = name;
    writeJSON(DRAWINGS_KEY, drawings);
  }
}

export function deleteDrawing(id) {
  // Remove the scene first: this frees space, so the smaller list always fits
  localStorage.removeItem(drawingKey(id));
  writeJSON(DRAWINGS_KEY, getDrawingList().filter((d) => d.id !== id));
}

export function getActiveId() {
  return localStorage.getItem(ACTIVE_KEY);
}

/** Store a UI preference. Ignore errors: a full storage must not break the app. */
function setPreference(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not important enough to report
  }
}

export function setActiveId(id) {
  setPreference(ACTIVE_KEY, id);
}

/** Return the stored sidebar state, or null if the user never toggled it. */
export function getSidebarOpen() {
  const value = localStorage.getItem(SIDEBAR_KEY);
  return value === null ? null : value === 'true';
}

export function setSidebarOpen(open) {
  setPreference(SIDEBAR_KEY, String(open));
}

/** Approximate bytes used by LocalDraw in localStorage (strings are stored as UTF-16). */
export function getStorageBytes() {
  let chars = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith('localdraw:')) chars += key.length + localStorage.getItem(key).length;
  }
  return chars * 2;
}
