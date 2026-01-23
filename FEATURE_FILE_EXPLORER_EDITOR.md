# Feature: File Explorer & Monaco Editor Panel

This PR adds an integrated file explorer and Monaco code editor to the OpenCode desktop application, allowing users to browse project files and edit them directly within the app.

## Overview

The feature introduces a split-panel layout where users can:
- Browse project files in a tree view (left sidebar)
- Edit files with full syntax highlighting (center panel)  
- Continue using the AI chat (right panel)
- Toggle between layouts using a button in the session header

## Screenshots

<!-- Add screenshots here -->

## New Files

### `packages/app/src/components/explorer-panel.tsx`
File tree explorer component with:
- Recursive folder expansion/collapse
- File icons based on extension
- Click-to-open files in the editor
- Sorted display (folders first, then files alphabetically)

### `packages/app/src/components/editor-panel.tsx`
Monaco editor component with:
- Syntax highlighting for 25+ languages (TypeScript, JavaScript, Python, Rust, Go, etc.)
- Custom "opencode" theme that syncs with the app's theme system
- Theme preview support (updates when hovering over themes in settings)
- `Ctrl+S` / `Cmd+S` keyboard shortcut to save files
- File change detection with configurable polling interval
- "Modified" indicator for unsaved changes
- "File changed on disk" warning with reload option

### `packages/app/src/context/editor.tsx`
Editor state context providing:
- `filePath` - currently open file path (signal)
- `panelVisible` - whether editor panel is shown (signal)
- `show(path)` - open a file in the editor
- `hide()` - close the editor panel
- `toggle()` - toggle editor visibility

## Modified Files

### Backend (Tauri/Rust)

#### `packages/desktop/src-tauri/src/lib.rs`
Added four new Tauri commands:
- `read_directory(path)` - Returns directory contents with file metadata (name, path, isDirectory, isFile)
- `read_file(path)` - Reads file content as UTF-8 string
- `write_file(path, content)` - Writes content to file
- `get_project_root()` - Returns the current working directory

#### `packages/desktop/src-tauri/Cargo.toml`
Added `serde_json` dependency for JSON serialization of file system entries.

### Platform Integration

#### `packages/desktop/src/index.tsx`
Implemented platform methods that invoke Tauri commands:
- `readDirectory(path)` 
- `readFile(path)`
- `writeFile(path, content)`
- `getProjectRoot()`

#### `packages/app/src/context/platform.tsx`
Added TypeScript interfaces and method signatures:
- `FileSystemEntry` type definition
- Platform method declarations for file system operations

### Layout Changes

#### `packages/app/src/pages/layout.tsx`
- Integrated `ExplorerPanel` in the left sidebar
- Added `EditorPanel` in the main content area
- Conditional rendering based on `editor.panelVisible()`
- Placeholder message when no file is open

#### `packages/app/src/pages/session.tsx`
- When editor is visible, the review panel moves inline (above the chat input)
- Resizable review panel with bottom edge drag handle
- Maintains existing behavior when editor is hidden

#### `packages/app/src/components/session/session-header.tsx`
- Added editor toggle button with dynamic icon
- Icon changes based on current state:
  - `layout-center` - editor hidden, no file selected
  - `layout-center-left` - editor hidden, file selected  
  - `layout-top-right` - editor visible

### UI Components

#### `packages/ui/src/components/resize-handle.tsx`
- Added `edge` prop to support handles at different positions
- `edge="start"` (default) - handle at top/left
- `edge="end"` - handle at bottom/right

#### `packages/ui/src/components/resize-handle.css`
- Added `::before` pseudo-element for 1px visible line
- Added `::after` pseudo-element for 3px hover highlight
- Support for `data-edge="end"` positioning

#### `packages/ui/src/components/icon.tsx`
Added three new layout icons:
- `layout-center-left` - panels with left content
- `layout-center` - centered single panel
- `layout-top-right` - panels with top-right content

### Settings

#### `packages/app/src/context/settings.tsx`
Added `editor` settings namespace with:
- `pollInterval` - file change detection interval (default: 1000ms)
- `setPollInterval(value)` - setter function

#### `packages/app/src/components/settings-general.tsx`
Added "File Editor" settings section with:
- Poll interval dropdown (500ms, 1s, 2s, 5s, or disabled)

### Internationalization

Added `"command.editor.toggle"` translation key to all 14 language files:
- `en.ts` - "Toggle Editor" (+ settings strings)
- `ar.ts`, `br.ts`, `da.ts`, `de.ts`, `es.ts`, `fr.ts`, `ja.ts`, `ko.ts`, `no.ts`, `pl.ts`, `ru.ts`, `zh.ts`, `zht.ts`

### Other Changes

#### `packages/app/src/app.tsx`
- Wrapped app with `EditorProvider` context

#### `packages/app/package.json`
- Added `monaco-editor` dependency

#### `packages/app/src/custom-elements.d.ts` & `packages/enterprise/src/custom-elements.d.ts`
- Added Solid.js JSX intrinsic element declarations for custom icon elements

## Technical Details

### Monaco Theme Integration

The Monaco editor uses a custom theme called "opencode" that:
1. Reads the `--surface-raised-stronger-non-alpha` CSS variable for background color
2. Converts the color to hex format (Monaco requirement)
3. Updates automatically when the app theme changes via Solid.js effects
4. Supports theme preview by observing mutations on the `#oc-theme` style element

### File Polling

The editor polls for external file changes at a configurable interval:
- Only polls when the file is not dirty (has unsaved changes)
- Shows "File changed on disk" warning if external changes detected while dirty
- User can click "Reload" to discard local changes and reload from disk

### Language Detection

File language is auto-detected from extension:
```
ts/tsx → typescript
js/jsx → javascript  
py → python
rs → rust
go → go
md → markdown
json, yaml, css, html, etc.
```

## Testing

1. Open a project in OpenCode desktop
2. Click the layout toggle button in the session header
3. Browse files in the left explorer panel
4. Click a file to open it in the editor
5. Edit the file and press Ctrl+S to save
6. Change themes in settings - editor background should update
7. Modify the file externally - should see "File changed on disk" warning

## Dependencies Added

- `monaco-editor` - Code editor component
- `serde_json` (Rust) - JSON serialization for file system entries
