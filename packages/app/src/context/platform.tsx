import { createSimpleContext } from "@opencode-ai/ui/context"
import type { AsyncStorage, SyncStorage } from "@solid-primitives/storage"
import type { Accessor } from "solid-js"
import { ServerConnection } from "./server"

type PickerPaths = string | string[] | null
type OpenDirectoryPickerOptions = { title?: string; multiple?: boolean }
type OpenFilePickerOptions = { title?: string; multiple?: boolean; accept?: string[]; extensions?: string[] }
type SaveFilePickerOptions = { title?: string; defaultPath?: string }
type UpdateInfo = { updateAvailable: boolean; version?: string }

export type FileSystemEntry = {
  name: string
  path: string
  isDirectory: boolean
}

export type Platform = {
  /** Platform discriminator */
  platform: "web" | "desktop"

  /** Desktop OS (Tauri only) */
  os?: "macos" | "windows" | "linux"

  /** App version */
  version?: string

  /** Open a URL in the default browser */
  openLink(url: string): void

  /** Open a local path in a local app (desktop only) */
  openPath?(path: string, app?: string): Promise<void>

  /** Restart the app  */
  restart(): Promise<void>

  /** Navigate back in history */
  back(): void

  /** Navigate forward in history */
  forward(): void

  /** Send a system notification (optional deep link) */
  notify(title: string, description?: string, href?: string): Promise<void>

  /** Open directory picker dialog (native on Tauri, server-backed on web) */
  openDirectoryPickerDialog?(opts?: OpenDirectoryPickerOptions): Promise<PickerPaths>

  /** Open native file picker dialog (Tauri only) */
  openFilePickerDialog?(opts?: OpenFilePickerOptions): Promise<PickerPaths>

  /** Save file picker dialog (Tauri only) */
  saveFilePickerDialog?(opts?: SaveFilePickerOptions): Promise<string | null>

  /** Storage mechanism, defaults to localStorage */
  storage?: (name?: string) => SyncStorage | AsyncStorage

  /** Check for updates (Tauri only) */
  checkUpdate?(): Promise<UpdateInfo>

  /** Install updates (Tauri only) */
  update?(): Promise<void>

  /** Fetch override */
  fetch?: typeof fetch

  /** Get the configured default server URL (platform-specific) */
  getDefaultServer?(): Promise<ServerConnection.Key | null>

  /** Set the default server URL to use on app startup (platform-specific) */
  setDefaultServer?(url: ServerConnection.Key | null): Promise<void> | void

  /** Get the configured WSL integration (desktop only) */
  getWslEnabled?(): Promise<boolean>

  /** Set the configured WSL integration (desktop only) */
  setWslEnabled?(config: boolean): Promise<void> | void

  /** Get the preferred display backend (desktop only) */
  getDisplayBackend?(): Promise<DisplayBackend | null> | DisplayBackend | null

  /** Set the preferred display backend (desktop only) */
  setDisplayBackend?(backend: DisplayBackend): Promise<void>

  /** Parse markdown to HTML using native parser (desktop only, returns unprocessed code blocks) */
  parseMarkdown?(markdown: string): Promise<string>

  /** Current desktop webview zoom (desktop only) */
  webviewZoom?(): number

  /** Check whether a desktop app is available */
  checkAppExists?(name: string): Promise<boolean> | boolean

  /** Read an image from the clipboard and convert it to a File */
  readClipboardImage?(): Promise<File | null>

  /** Get project root directory (desktop only) */
  getProjectRoot?(): Promise<string>

  /** Read directory contents (desktop only) */
  readDirectory?(path: string): Promise<FileSystemEntry[]>

  /** Read file contents (desktop only) */
  readFile?(path: string): Promise<string>

  /** Write file contents (desktop only) */
  writeFile?(path: string, contents: string): Promise<void>

  /** Rename/move a file or directory (desktop only) */
  renamePath?(oldPath: string, newPath: string): Promise<void>

  /** Delete a file or directory (desktop only) */
  deletePath?(path: string): Promise<void>

  /** Copy a file or directory (desktop only) */
  copyPath?(source: string, destination: string): Promise<void>

  /** Create a new file (desktop only) */
  createFile?(path: string): Promise<void>

  /** Create a new directory (desktop only) */
  createDirectory?(path: string): Promise<void>

  /** Watch a file for changes (desktop only) - returns an unwatch function */
  watchFile?(path: string, callback: (event: FileWatchEvent) => void): Promise<() => void>

  /** Get hardware acceleration disabled setting (desktop only, Windows) */
  getDisableHardwareAcceleration?(): Promise<boolean>

  /** Set hardware acceleration disabled setting (desktop only, Windows) - requires restart */
  setDisableHardwareAcceleration?(disable: boolean): Promise<void>
}

export type FileWatchEvent = {
  type: "create" | "modify" | "remove" | "rename" | "any"
  paths: string[]
}

export type DisplayBackend = "auto" | "wayland"

export const { use: usePlatform, provider: PlatformProvider } = createSimpleContext({
  name: "Platform",
  init: (props: { value: Platform }) => {
    return props.value
  },
})
