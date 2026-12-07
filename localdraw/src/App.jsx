import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './App.css';
import Sidebar from './Sidebar.jsx';
import * as storage from './storage.js';

const SAVE_DELAY_MS = 300;
const NARROW_QUERY = '(max-width: 640px)';
const STORAGE_FULL_MESSAGE =
  'Browser storage is full. Recent changes are not saved. Delete drawings or images to free space.';

/**
 * Return a value that changes when the drawing content changes, but not on
 * zoom, scroll or selection. Element versions only go up, so the sum works.
 */
function contentVersion(elements, files) {
  const sum = elements.reduce((total, element) => total + element.version, 0);
  return `${elements.length}:${sum}:${Object.keys(files || {}).length}`;
}

/** Load the drawing list. Create a first drawing if the list is empty. */
function loadInitialDrawings() {
  const list = storage.getDrawingList();
  return list.length > 0 ? list : [storage.createDrawing()];
}

/** Pick the drawing to open on start: the last opened one, else the first. */
function pickInitialActiveId(drawings) {
  const stored = storage.getActiveId();
  return drawings.some((d) => d.id === stored) ? stored : drawings[0].id;
}

/** Sidebar starts closed on phones, else it uses the last stored state. */
function pickInitialSidebarOpen() {
  if (window.matchMedia(NARROW_QUERY).matches) return false;
  return storage.getSidebarOpen() ?? true;
}

/** Main app: drawing sidebar + one Excalidraw canvas for the active drawing. */
export default function App() {
  const [drawings, setDrawings] = useState(loadInitialDrawings);
  const [activeId, setActiveId] = useState(() => pickInitialActiveId(drawings));
  const [sidebarOpen, setSidebarOpen] = useState(pickInitialSidebarOpen);
  const [renamingId, setRenamingId] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [storageBytes, setStorageBytes] = useState(storage.getStorageBytes);

  // Debounced save state. `pending` keeps its drawing id, so a late flush
  // always writes to the drawing the changes belong to. A failed save stays
  // pending, so the next flush tries again.
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  // Content version last seen in onChange: { id, version }
  const versionRef = useRef(null);

  // Scene for the active drawing. Excalidraw reads it only on mount, so the
  // canvas is remounted (key={activeId}) when the user opens another drawing.
  const initialData = useMemo(() => {
    const data = storage.getDrawingData(activeId) ?? {};
    return {
      elements: data.elements ?? [],
      files: data.files ?? {},
      appState: {
        ...data.appState,
        viewBackgroundColor: data.appState?.viewBackgroundColor ?? storage.DEFAULT_BACKGROUND,
      },
    };
  }, [activeId]);

  // Write pending changes now. Return false if they could not be saved.
  const flushSave = useCallback(() => {
    clearTimeout(timerRef.current);
    const pending = pendingRef.current;
    if (!pending) return true;

    try {
      storage.saveDrawingData(pending.id, pending.scene, pending.contentChanged);
    } catch (error) {
      setSaveError(
        error instanceof storage.StorageFullError
          ? STORAGE_FULL_MESSAGE
          : 'Could not save the drawing. Recent changes are not saved.'
      );
      return false;
    }
    pendingRef.current = null;
    setSaveError(null);
    if (pending.contentChanged) setDrawings(storage.getDrawingList());
    setStorageBytes(storage.getStorageBytes());
    return true;
  }, []);

  // Collect changes from Excalidraw and save them after a short delay
  const handleChange = useCallback(
    (elements, appState, files) => {
      const version = contentVersion(elements, files);
      const previous = versionRef.current;
      versionRef.current = { id: activeId, version };

      // The first call after a drawing opens is Excalidraw loading the scene.
      // Excalidraw can change element versions while it loads, so this call
      // only sets the baseline and saves nothing.
      if (previous?.id !== activeId) return;

      const pending = pendingRef.current;
      const contentChanged = version !== previous.version || pending?.contentChanged === true;
      pendingRef.current = { id: activeId, scene: { elements, appState, files }, contentChanged };
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flushSave, SAVE_DELAY_MS);
    },
    [activeId, flushSave]
  );

  // Save pending changes before leaving the active drawing. If that fails,
  // ask the user. Return false if the user wants to stay.
  const confirmLeave = () => {
    if (flushSave()) return true;
    if (!confirm('Recent changes to this drawing could not be saved. Leave it and lose them?')) {
      return false;
    }
    pendingRef.current = null;
    setSaveError(null);
    return true;
  };

  // Save before the page is hidden or closed
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flushSave();
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushSave]);

  // Remember the open drawing and the sidebar state
  useEffect(() => storage.setActiveId(activeId), [activeId]);

  const isNarrow = () => window.matchMedia(NARROW_QUERY).matches;

  const toggleSidebar = () => {
    const open = !sidebarOpen;
    setSidebarOpen(open);
    if (!isNarrow()) storage.setSidebarOpen(open);
  };

  // Open another drawing. On phones, close the sidebar to show the canvas.
  const openDrawing = (id) => {
    if (isNarrow()) setSidebarOpen(false);
    if (id === activeId || !confirmLeave()) return;
    setActiveId(id);
  };

  // Create a drawing, open it, and let the user type a name
  const createDrawing = () => {
    if (!confirmLeave()) return;
    try {
      const drawing = storage.createDrawing();
      setDrawings(storage.getDrawingList());
      setActiveId(drawing.id);
      setSidebarOpen(true);
      setRenamingId(drawing.id);
    } catch {
      setSaveError('Browser storage is full. Delete drawings or images to make a new one.');
    }
  };

  // Finish renaming. `name` is null when the user cancelled.
  const renameDrawing = (id, name) => {
    setRenamingId(null);
    if (!name) return;
    try {
      storage.renameDrawing(id, name);
      setDrawings(storage.getDrawingList());
    } catch {
      setSaveError('Browser storage is full. The new name is not saved.');
    }
  };

  // Delete a drawing after confirmation. Open a neighbour if it was active.
  const deleteDrawing = (id) => {
    const index = drawings.findIndex((d) => d.id === id);
    if (!confirm(`Delete "${drawings[index].name}"? This cannot be undone.`)) return;

    const wasActive = id === activeId;
    if (wasActive) {
      clearTimeout(timerRef.current);
      pendingRef.current = null;
      setSaveError(null);
    }

    storage.deleteDrawing(id);
    let list = storage.getDrawingList();
    if (list.length === 0) list = [storage.createDrawing()];
    setDrawings(list);
    setStorageBytes(storage.getStorageBytes());

    if (wasActive) setActiveId(list[Math.min(index, list.length - 1)].id);
    // Deleting frees space, so try again to save changes that failed before
    else flushSave();
  };

  return (
    <div className="app">
      <Sidebar
        open={sidebarOpen}
        drawings={drawings}
        activeId={activeId}
        renamingId={renamingId}
        storageBytes={storageBytes}
        onToggle={toggleSidebar}
        onSelect={openDrawing}
        onCreate={createDrawing}
        onStartRename={setRenamingId}
        onRename={renameDrawing}
        onDelete={deleteDrawing}
      />
      {sidebarOpen && (
        <button
          className="backdrop"
          aria-label="Close drawings"
          tabIndex={-1}
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <main className="canvas">
        {saveError && (
          <p className="save-error" role="alert">
            {saveError}
          </p>
        )}
        <Excalidraw
          key={activeId}
          theme="dark"
          // Focus the canvas so shortcuts work at once, except when a new
          // drawing opens with its name field focused
          autoFocus={renamingId === null}
          initialData={initialData}
          onChange={handleChange}
        />
      </main>
    </div>
  );
}
