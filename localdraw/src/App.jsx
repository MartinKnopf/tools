import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './App.css';
import Sidebar from './Sidebar.jsx';
import * as storage from './storage.js';

const SAVE_DELAY_MS = 300;
const NARROW_QUERY = '(max-width: 640px)';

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
  // always writes to the drawing the changes belong to.
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  const versionRef = useRef(null);

  // Scene for the active drawing. Excalidraw reads it only on mount, so the
  // canvas is remounted (key={activeId}) when the user opens another drawing.
  const initialData = useMemo(() => {
    const data = storage.getDrawingData(activeId) ?? {};
    // Excalidraw can change element versions while it loads a scene, so the
    // first onChange sets the baseline for "content changed".
    versionRef.current = null;
    return {
      elements: data.elements ?? [],
      files: data.files ?? {},
      appState: {
        ...data.appState,
        viewBackgroundColor: data.appState?.viewBackgroundColor ?? storage.DEFAULT_BACKGROUND,
      },
    };
  }, [activeId]);

  // Write pending changes now
  const flushSave = useCallback(() => {
    clearTimeout(timerRef.current);
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;

    try {
      storage.saveDrawingData(pending.id, pending.scene, pending.touch);
      setSaveError(null);
    } catch (error) {
      setSaveError(
        error instanceof storage.StorageFullError
          ? 'Browser storage is full. Recent changes are not saved. Delete drawings or images to free space.'
          : 'Could not save the drawing.'
      );
      return;
    }
    if (pending.touch) setDrawings(storage.getDrawingList());
    setStorageBytes(storage.getStorageBytes());
  }, []);

  // Collect changes from Excalidraw and save them after a short delay
  const handleChange = useCallback(
    (elements, appState, files) => {
      const version = contentVersion(elements, files);
      const changed = versionRef.current !== null && version !== versionRef.current;
      const touch = changed || pendingRef.current?.touch === true;
      versionRef.current = version;

      pendingRef.current = { id: activeId, scene: { elements, appState, files }, touch };
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flushSave, SAVE_DELAY_MS);
    },
    [activeId, flushSave]
  );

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
    if (id === activeId) return;
    flushSave();
    setActiveId(id);
  };

  // Create a drawing, open it, and let the user type a name
  const createDrawing = () => {
    flushSave();
    try {
      const drawing = storage.createDrawing();
      setDrawings(storage.getDrawingList());
      setActiveId(drawing.id);
      setSidebarOpen(true);
      setRenamingId(drawing.id);
    } catch {
      setSaveError('Browser storage is full. Delete drawings to make a new one.');
    }
  };

  // Finish renaming. `name` is null when the user cancelled.
  const renameDrawing = (id, name) => {
    setRenamingId(null);
    if (!name) return;
    storage.renameDrawing(id, name);
    setDrawings(storage.getDrawingList());
  };

  // Delete a drawing after confirmation. Open a neighbour if it was active.
  const deleteDrawing = (id) => {
    const index = drawings.findIndex((d) => d.id === id);
    if (!confirm(`Delete "${drawings[index].name}"? This cannot be undone.`)) return;

    if (id === activeId) {
      clearTimeout(timerRef.current);
      pendingRef.current = null;
    } else {
      flushSave();
    }

    storage.deleteDrawing(id);
    let list = storage.getDrawingList();
    if (list.length === 0) {
      storage.createDrawing();
      list = storage.getDrawingList();
    }
    setDrawings(list);
    setStorageBytes(storage.getStorageBytes());
    if (id === activeId) setActiveId(list[Math.min(index, list.length - 1)].id);
  };

  return (
    <div className="app">
      <Sidebar
        open={sidebarOpen}
        drawings={drawings}
        activeId={activeId}
        renamingId={renamingId}
        storageBytes={storageBytes}
        saveError={saveError}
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
        <Excalidraw
          key={activeId}
          theme="dark"
          handleKeyboardGlobally
          initialData={initialData}
          onChange={handleChange}
        />
      </main>
    </div>
  );
}
