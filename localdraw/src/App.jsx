import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Excalidraw, hashElementsVersion } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './App.css';
import Sidebar from './Sidebar.jsx';
import * as storage from './storage.js';

const SAVE_DELAY_MS = 300;
// Same width as Excalidraw's own phone layout. Keep in sync with App.css.
const NARROW_QUERY = '(max-width: 730px)';
const LEAVE_MESSAGE = 'Recent changes to this drawing could not be saved. Leave it and lose them?';
const STORAGE_FULL_MESSAGE =
  'Browser storage is full. Recent changes are not saved. Delete drawings or images to free space.';

/**
 * Return a value that changes when the drawing content (elements, images or
 * background color) changes, but not on zoom, scroll or selection. Excalidraw
 * gives each element a new random versionNonce on every change, and the hash
 * includes it. Ids and versions are added for imported scenes, which can
 * reuse nonces.
 */
function contentVersion(elements, appState, files) {
  const ids = elements.map((element) => `${element.id}@${element.version}`).join(',');
  const fileIds = Object.keys(files || {}).join(',');
  return `${hashElementsVersion(elements)}:${ids}:${fileIds}:${appState.viewBackgroundColor}`;
}

/** Return true while the screen is narrow (phone layout). Updates on resize. */
function useIsNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return narrow;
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
  // main.jsx makes sure the list has at least one drawing
  const [drawings, setDrawings] = useState(storage.getDrawingList);
  const [activeId, setActiveId] = useState(() => pickInitialActiveId(drawings));
  const [sidebarOpen, setSidebarOpen] = useState(pickInitialSidebarOpen);
  const [renamingId, setRenamingId] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [storageBytes, setStorageBytes] = useState(storage.getStorageBytes);
  const narrow = useIsNarrow();

  // Debounced save state. `pending` keeps its drawing id, so a late flush
  // always writes to the drawing the changes belong to. A failed content save
  // stays pending, so the next flush tries again. A failed zoom/scroll-only
  // save is dropped.
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  // Content version and view last seen in onChange: { id, version, view }
  const versionRef = useRef(null);
  // "Last edited" time of the scene this tab shows (see saveDrawingData).
  // It changes only when the scene is loaded or its content is saved.
  const knownUpdatedAtRef = useRef(null);

  // Scene for the active drawing and its "last edited" time, read together.
  // Excalidraw reads the scene only on mount, so the canvas is remounted
  // (key={activeId}) when the user opens another drawing.
  const { initialData, loadedUpdatedAt } = useMemo(() => {
    const data = storage.getDrawingData(activeId) ?? {};
    return {
      loadedUpdatedAt: storage.getDrawingList().find((d) => d.id === activeId)?.updatedAt,
      initialData: {
        elements: data.elements ?? [],
        files: data.files ?? {},
        appState: {
          ...data.appState,
          viewBackgroundColor: data.appState?.viewBackgroundColor ?? storage.DEFAULT_BACKGROUND,
        },
      },
    };
  }, [activeId]);

  // Write pending changes now. Return false if edits could not be saved.
  // A failed zoom/scroll-only save is dropped: it loses no drawing content.
  const flushSave = useCallback(() => {
    clearTimeout(timerRef.current);
    const pending = pendingRef.current;
    if (!pending) return true;

    try {
      const updatedAt = storage.saveDrawingData(
        pending.id,
        pending.scene,
        pending.contentChanged,
        knownUpdatedAtRef.current
      );
      if (pending.contentChanged) knownUpdatedAtRef.current = updatedAt;
    } catch (error) {
      if (!pending.contentChanged) {
        pendingRef.current = null;
        return true;
      }
      if (error instanceof storage.StorageFullError) setSaveError(STORAGE_FULL_MESSAGE);
      else if (error instanceof storage.DrawingMissingError) {
        setSaveError('This drawing was deleted in another tab. Recent changes are not saved.');
      } else if (error instanceof storage.DrawingChangedError) {
        setSaveError('This drawing was changed in another tab. Reload the page to see it. Recent changes here are not saved.');
      } else setSaveError('Could not save the drawing. Recent changes are not saved.');
      return false;
    }
    pendingRef.current = null;
    setSaveError(null);
    if (pending.contentChanged) {
      setDrawings(storage.getDrawingList());
      setStorageBytes(storage.getStorageBytes());
    }
    return true;
  }, []);

  // Collect changes from Excalidraw and save them after a short delay
  const handleChange = useCallback(
    (elements, appState, files) => {
      const version = contentVersion(elements, appState, files);
      const view = `${appState.zoom.value}:${appState.scrollX}:${appState.scrollY}`;
      const previous = versionRef.current;
      versionRef.current = { id: activeId, version, view };

      // The first call after a drawing opens is Excalidraw loading the scene.
      // Excalidraw can change element versions while it loads, so this call
      // only sets the baseline and saves nothing.
      if (previous?.id !== activeId) {
        knownUpdatedAtRef.current = loadedUpdatedAt;
        return;
      }

      const pending = pendingRef.current?.id === activeId ? pendingRef.current : null;
      const contentChanged = version !== previous.version || pending?.contentChanged === true;
      // Selection, hover or tool changes: nothing to save
      if (!contentChanged && view === previous.view) return;
      pendingRef.current = { id: activeId, scene: { elements, appState, files }, contentChanged };
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flushSave, SAVE_DELAY_MS);
    },
    [activeId, loadedUpdatedAt, flushSave]
  );

  // Save pending changes before leaving the active drawing. If that fails,
  // ask the user. Return false if the user wants to stay.
  const confirmLeave = () => {
    if (flushSave()) return true;
    if (!confirm(LEAVE_MESSAGE)) return false;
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

  const toggleSidebar = () => {
    const open = !sidebarOpen;
    setSidebarOpen(open);
    if (!narrow) storage.setSidebarOpen(open);
  };

  // Open another drawing. On phones, close the sidebar to show the canvas.
  const openDrawing = (id) => {
    if (id !== activeId && !confirmLeave()) return;
    if (narrow) setSidebarOpen(false);
    setActiveId(id);
  };

  // Create a drawing, open it, and let the user type a name. Unsaved changes
  // of the current drawing are dropped only after the new drawing exists.
  const createDrawing = () => {
    if (!flushSave() && !confirm(LEAVE_MESSAGE)) return;
    let drawing;
    try {
      drawing = storage.createDrawing();
    } catch (error) {
      setSaveError(
        error instanceof storage.StorageFullError
          ? 'Browser storage is full. Delete drawings or images to make a new one.'
          : 'Could not create the drawing.'
      );
      return;
    }
    clearTimeout(timerRef.current);
    pendingRef.current = null;
    setSaveError(null);
    setDrawings(storage.getDrawingList());
    setStorageBytes(storage.getStorageBytes());
    setActiveId(drawing.id);
    setSidebarOpen(true);
    if (!narrow) storage.setSidebarOpen(true);
    setRenamingId(drawing.id);
  };

  // Finish renaming. `name` is null when the user cancelled. After Enter or
  // Escape on desktop, focus the canvas, so shortcuts work at once.
  const renameDrawing = (id, name, byKey) => {
    setRenamingId(null);
    if (byKey && !narrow) document.querySelector('.canvas .excalidraw')?.focus();
    if (!name) return;
    try {
      storage.renameDrawing(id, name);
    } catch (error) {
      setSaveError(
        error instanceof storage.StorageFullError
          ? 'Browser storage is full. The new name is not saved.'
          : 'Could not rename the drawing.'
      );
      return;
    }
    setDrawings(storage.getDrawingList());
    if (!pendingRef.current) setSaveError(null);
  };

  // Delete a drawing after confirmation. Open a neighbour if it was active.
  const deleteDrawing = (id) => {
    const index = drawings.findIndex((d) => d.id === id);
    if (!confirm(`Delete "${drawings[index].name}"? This cannot be undone.`)) return;

    let list;
    try {
      // Another tab deleted the open drawing, and it has unsaved edits. The
      // app must open another drawing after this delete, so ask first.
      const activeGone = !storage.getDrawingList().some((d) => d.id === activeId);
      if (activeGone && id !== activeId && pendingRef.current && !confirm(LEAVE_MESSAGE)) return;

      storage.deleteDrawing(id);
      list = storage.getDrawingList();
    } catch {
      setSaveError('Could not delete the drawing.');
      return;
    }

    // There is always one drawing. The delete freed space, so the new empty
    // drawing fits. If it still does not, reload: main.jsx shows the problem.
    if (list.length === 0) {
      try {
        list = [storage.createDrawing()];
      } catch {
        location.reload();
        return;
      }
    }
    setDrawings(list);
    setStorageBytes(storage.getStorageBytes());

    // The active drawing is gone (deleted here or in another tab): drop its
    // pending changes and open a neighbour
    if (!list.some((d) => d.id === activeId)) {
      clearTimeout(timerRef.current);
      pendingRef.current = null;
      setSaveError(null);
      setActiveId(list[Math.min(index, list.length - 1)].id);
      return;
    }
    // Deleting frees space, so try again to save changes that failed before
    if (flushSave()) setSaveError(null);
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
      {saveError && (
        <p className="save-error" role="alert">
          {saveError}
        </p>
      )}
      {/* inert: while the phone drawer covers the canvas, Tab must not reach it */}
      <main className="canvas" inert={sidebarOpen && narrow}>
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
