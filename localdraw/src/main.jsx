import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { StorageFullError, createDrawing, getDrawingList } from './storage.js';

// The app needs at least one drawing. Create it here, before React renders,
// so a full storage (other tools share this origin) shows a message, not a blank page.
let startError = null;
try {
  if (getDrawingList().length === 0) createDrawing();
} catch (error) {
  startError =
    error instanceof StorageFullError
      ? 'LocalDraw cannot start: browser storage for this site is full. Free space in other tools on this site, then reload.'
      : 'LocalDraw cannot start: browser storage is not available or cannot be read. Check that this site may store data, then reload.';
}

createRoot(document.getElementById('root')).render(
  <StrictMode>{startError ? <p className="start-error">{startError}</p> : <App />}</StrictMode>
);
