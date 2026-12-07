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

/** Thrown when a drawing to save is no longer in the list (deleted in another tab). */
export class DrawingMissingError extends Error {}

/** Thrown when another tab saved new content for a drawing since this tab loaded it. */
export class DrawingChangedError extends Error {}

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

/**
 * Throws if the stored list cannot be read. It is never replaced in that
 * case, because the scenes of all drawings are only reachable through it.
 * @returns {Array<{id: string, name: string, createdAt: number, updatedAt: number}>}
 */
export function getDrawingList() {
  const json = localStorage.getItem(DRAWINGS_KEY);
  if (json === null) return [];
  const list = JSON.parse(json);
  if (!Array.isArray(list) || !list.every((d) => typeof d?.id === 'string')) {
    throw new Error('localdraw:drawings is not a list of drawings');
  }
  return list;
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
 * Keep only elements that are not deleted, and only the image files they use.
 * Undo history is not stored, so deleted elements and their images only use space.
 */
function compactScene(elements, files) {
  const visible = elements.filter((element) => !element.isDeleted);
  const fileIds = new Set(visible.map((element) => element.fileId).filter(Boolean));
  const usedFiles = Object.fromEntries(
    Object.entries(files || {}).filter(([fileId]) => fileIds.has(fileId))
  );
  return { elements: visible, files: usedFiles };
}

/**
 * Save the scene of a drawing. Only a small set of appState fields is kept.
 *
 * Set `contentChanged` when elements, files or the background color changed:
 * this also updates the "last edited" time. Without it, only the view (zoom,
 * scroll) is saved, and the stored elements, files and background are kept. So a second
 * tab that only scrolls does not overwrite changes made in another tab.
 *
 * `knownUpdatedAt` is the "last edited" time this tab knows. If the stored
 * time is different, another tab saved newer content: a content save then
 * throws DrawingChangedError, so it does not overwrite that content.
 * Throws DrawingMissingError when another tab deleted the drawing.
 * Returns the stored "last edited" time after the save.
 */
export function saveDrawingData(id, { elements, appState, files }, contentChanged, knownUpdatedAt) {
  const drawings = getDrawingList();
  const drawing = drawings.find((d) => d.id === id);
  if (!drawing) throw new DrawingMissingError();
  if (contentChanged && drawing.updatedAt !== knownUpdatedAt) throw new DrawingChangedError();

  const stored = contentChanged ? null : getDrawingData(id);
  const scene = stored ? { elements: stored.elements, files: stored.files } : compactScene(elements, files);
  writeJSON(drawingKey(id), {
    elements: scene.elements ?? [],
    appState: {
      viewBackgroundColor: stored?.appState?.viewBackgroundColor ?? appState?.viewBackgroundColor,
      theme: appState?.theme,
      zoom: appState?.zoom,
      scrollX: appState?.scrollX,
      scrollY: appState?.scrollY,
    },
    files: scene.files ?? {},
  });

  if (contentChanged) {
    drawing.updatedAt = Date.now();
    writeJSON(DRAWINGS_KEY, drawings);
  }
  return drawing.updatedAt;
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
  // Read the list first: if it is unreadable, nothing is removed. Then remove
  // the scene: this frees space, so the smaller list always fits.
  const remaining = getDrawingList().filter((d) => d.id !== id);
  localStorage.removeItem(drawingKey(id));
  writeJSON(DRAWINGS_KEY, remaining);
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
    if (key?.startsWith('localdraw:')) chars += key.length + (localStorage.getItem(key) ?? '').length;
  }
  return chars * 2;
}
