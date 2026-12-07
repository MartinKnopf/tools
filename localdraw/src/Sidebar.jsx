import { useEffect, useRef, useState } from 'react';

/** Small inline SVG icons (24px grid, stroke-based). */
const ICON_PATHS = {
  panel: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 3v18',
  plus: 'M12 5v14M5 12h14',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
};

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

// English, like the rest of the UI
const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** Format a timestamp as "just now", "5 minutes ago", "yesterday", or a date. */
function formatEdited(timestamp, now) {
  if (!Number.isFinite(timestamp)) return '';
  const minutes = Math.floor((now - timestamp) / 60000);
  if (minutes < 1) return 'Edited just now';
  if (minutes < 60) return `Edited ${relativeTime.format(-minutes, 'minute')}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Edited ${relativeTime.format(-hours, 'hour')}`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Edited ${relativeTime.format(-days, 'day')}`;
  return `Edited ${new Date(timestamp).toLocaleDateString()}`;
}

/** Format a byte count as KB or MB. */
function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Return the current time and update it every minute (for the "Edited ..." labels). */
function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Inline text field to rename a drawing. Enter or blur saves, Escape cancels.
 * Calls onDone(name or null, byKey).
 */
function RenameInput({ name, onDone }) {
  const [value, setValue] = useState(name);
  const doneRef = useRef(false);

  // Select the full name so the user can type a new one immediately
  const inputRef = useRef(null);
  useEffect(() => inputRef.current?.select(), []);

  const finish = (save, byKey) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(save ? value.trim() : null, byKey);
  };

  return (
    <input
      ref={inputRef}
      className="rename-input"
      autoFocus
      aria-label="Drawing name"
      value={value}
      maxLength={100}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        // Enter confirms an IME candidate (Safari reports keyCode 229 instead)
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') finish(true, true);
        if (e.key === 'Escape') finish(false, true);
      }}
    />
  );
}

/**
 * Sidebar to list, open, create, rename and delete drawings.
 * When `open` is false, it shows only the toggle and "new" buttons: a narrow
 * rail on desktop, a small floating panel on phones (see App.css).
 */
export default function Sidebar({
  open,
  drawings,
  activeId,
  renamingId,
  storageBytes,
  onToggle,
  onSelect,
  onCreate,
  onStartRename,
  onRename,
  onDelete,
}) {
  const now = useNow();
  const activeRef = useRef(null);

  // Keep the active drawing visible in the list (e.g. after "New drawing")
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeId, open]);

  return (
    <aside className={`ld-sidebar ${open ? 'open' : 'closed'}`} aria-label="Drawings">
      <header className="ld-sidebar-header">
        <button
          className="icon-button"
          onClick={onToggle}
          title={open ? 'Hide drawings' : 'Show drawings'}
          aria-label={open ? 'Hide drawings' : 'Show drawings'}
          aria-expanded={open}
        >
          <Icon name="panel" />
        </button>
        {open && <h1>LocalDraw</h1>}
      </header>

      <button
        className={open ? 'new-button' : 'icon-button'}
        onClick={onCreate}
        title="New drawing"
        aria-label="New drawing"
      >
        <Icon name="plus" />
        {open && <span>New drawing</span>}
      </button>

      {open && (
        <>
          <ul className="drawing-list">
            {drawings.map((drawing) => {
              const active = drawing.id === activeId;
              return (
                <li
                  key={drawing.id}
                  ref={active ? activeRef : null}
                  className={`drawing ${active ? 'active' : ''}`}
                >
                  {renamingId === drawing.id ? (
                    <RenameInput
                      name={drawing.name}
                      onDone={(name, byKey) => onRename(drawing.id, name, byKey)}
                    />
                  ) : (
                    <>
                      <button
                        className="drawing-open"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => onSelect(drawing.id)}
                        onDoubleClick={() => onStartRename(drawing.id)}
                        title={drawing.name}
                      >
                        <span className="drawing-name">{drawing.name}</span>
                        <span className="drawing-meta">
                          {formatEdited(drawing.updatedAt, now)}
                        </span>
                      </button>
                      <div className="drawing-actions">
                        <button
                          className="icon-button"
                          onClick={() => onStartRename(drawing.id)}
                          title="Rename"
                          aria-label={`Rename ${drawing.name}`}
                        >
                          <Icon name="pencil" />
                        </button>
                        <button
                          className="icon-button danger"
                          onClick={() => onDelete(drawing.id)}
                          title="Delete"
                          aria-label={`Delete ${drawing.name}`}
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          <footer className="ld-sidebar-footer">
            <p>
              {drawings.length} {drawings.length === 1 ? 'drawing' : 'drawings'} ·{' '}
              {formatBytes(storageBytes)} stored in this browser
            </p>
          </footer>
        </>
      )}
    </aside>
  );
}
