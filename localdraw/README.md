# LocalDraw

A static HTML drawing application using Excalidraw with multi-drawing support and localStorage persistence.

## Features

- **Multiple Drawings**: Create and manage multiple separate drawings
- **localStorage Persistence**: All drawings automatically saved to browser localStorage
- **Auto-save**: Changes are saved after 300ms, and before the page is hidden or closed
- **Dark by default**: New drawings get a black canvas
- **Sidebar**: Create, open, rename (pencil, or double-click on desktop) and delete drawings. Shows when each drawing was last edited and how much browser storage LocalDraw uses. Collapses to a narrow rail on desktop. On phones (up to 730px) it is a small floating panel when closed and an overlay when open
- **Full Excalidraw Features**: Complete Excalidraw functionality including:
  - Hand-drawn style shapes and arrows
  - Text and images
  - Real-time collaboration ready
  - Export capabilities
  - Canvas state persistence (zoom, pan, background color)

## Tech Stack

- **React 19** - UI framework
- **Excalidraw** - Drawing canvas component
- **Vite** - Build tool and dev server
- **localStorage** - Client-side persistence

## Getting Started

### Install Dependencies

```bash
pnpm install
```

### Development

```bash
pnpm dev
```

Opens development server at `http://localhost:5173`

### Build

```bash
pnpm build
```

Outputs production build to `dist/` directory.

### Preview Build

```bash
pnpm preview
```

Preview the production build locally.

## Storage Schema

### Two-tier localStorage design:

1. **`localdraw:drawings`** - Metadata array
   ```json
   [
     { "id": "uuid", "name": "Drawing 1", "createdAt": 1234567890, "updatedAt": 1234567890 }
   ]
   ```

2. **`localdraw:drawing:<id>`** - Scene data per drawing
   ```json
   {
     "elements": [...],
     "appState": {
       "viewBackgroundColor": "#fff",
       "zoom": { "value": 1 },
       "scrollX": 0,
       "scrollY": 0
     },
     "files": {}
   }
   ```

This separation ensures fast sidebar loading without parsing all scene data.

3. **`localdraw:activeId`** - id of the last opened drawing
4. **`localdraw:sidebarOpen`** - `"true"` or `"false"` (desktop only)

### Background color

The app always uses Excalidraw's dark theme. Excalidraw shows the canvas through an
`invert(93%) hue-rotate(180deg)` filter in that theme, so the stored color `#ffffff`
is shown as near-black. New drawings use `#ffffff`.

## Implementation Details

- **Key-based remounting**: Uses `key={activeId}` on Excalidraw wrapper to force remount when switching drawings, since Excalidraw only reads `initialData` on mount
- **Flush before switch**: Pending changes are saved immediately before the active drawing changes
- **Safe appState persistence**: Only persists safe fields (zoom, scroll, background) to avoid localStorage quota issues
- **Edited time**: `updatedAt` changes only when elements, files or the background color change, not on zoom or scroll
- **Several tabs**: a tab does not overwrite content that another tab saved or deleted. It shows an error and keeps its own changes unsaved
- **Auto-initialization**: `main.jsx` creates the first drawing before React renders. If storage is full, it shows a message instead
- **Build output**: `dist/` is committed, because GitHub Pages serves `localdraw/dist/index.html`. Run `pnpm build` after changes

## License

ISC
