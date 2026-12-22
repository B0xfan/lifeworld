// The undocumented parts of Obsidian's app object LifeWorld reads, typed for the lint only
// (never bundled). Each is read defensively in the code, since Obsidian can change them.
import 'obsidian';

declare module 'obsidian' {
  // Narrower than Obsidian's own `any`: these overloads come first, so frontmatter, saved data and
  // local storage read as unknown values the code checks before use (its runtime behaviour as before).
  interface FileManager {
    processFrontMatter(file: TFile, fn: (frontmatter: Record<string, unknown>) => void, options?: DataWriteOptions): Promise<void>;
  }
  interface Plugin {
    loadData(): Promise<unknown>;
  }
  interface App {
    loadLocalStorage(key: string): unknown;
    internalPlugins?: { getEnabledPluginById?(id: string): { options?: Record<string, unknown> } | null; getPluginById?(id: string): { instance?: { revealInFolder?(file: TAbstractFile): void } } | null };
    plugins?: { plugins?: Record<string, unknown>; manifests?: Record<string, unknown>; enabledPlugins?: Set<string> };
    commands?: { commands?: Record<string, unknown>; executeCommandById(id: string): boolean };
    metadataTypeManager?: { getAssignedWidget?(name: string): unknown; setType?(name: string, type: string): unknown };
    setting: { open(): void; openTabById?(id: string): unknown };
    changeTheme?(id: string): void;
    updateTheme?(): void;
    dragManager?: { dragFile?(e: DragEvent, file: TFile): unknown; onDragStart(e: DragEvent, data: unknown): void; draggable?: { file?: TAbstractFile | null; type?: string } | null };
    importAttachments?(entries: { name: string; extension: string; filepath: string; data: Promise<ArrayBuffer> }[], folder: TFolder): Promise<(TFile | null)[]>;
  }
  // The editor's list of suggest boxes, asked in order; the first that answers wins (typed bullets' # menu).
  interface Workspace { editorSuggest?: { suggests?: unknown[] } }
  // Every tag in the vault with its count, "#tag" -> n (typed bullets leave known tags to Obsidian's own box).
  interface MetadataCache { getTags?(): Record<string, number> }
  // A suggest box's own list (selected row, Tab and → in the @ menu) and its re-check after a pick.
  interface EditorSuggest<T> { suggestions?: { selectedItem: number; values: T[]; useSelectedItem(evt: KeyboardEvent): void }; trigger?(editor: Editor, file: TFile | null, openIfClosed: boolean): void }
  interface Vault { getAbstractFileByPathInsensitive?(path: string): TAbstractFile | null; getConfig?(key: string): unknown; setConfig?(key: string, value: unknown): void; saveConfig?(): unknown }
  interface FileManager { promptForDeletion(file: TAbstractFile): Promise<void> }
  interface Menu { dom?: HTMLElement }
  interface MenuItem { setSubmenu?(): Menu }
  interface WorkspaceParent { children?: WorkspaceItem[]; selectTab?(leaf: WorkspaceLeaf): void }
  // Menu's own item and section lists (not in Obsidian's typings), read defensively.
  interface Menu { items?: unknown[]; sections?: string[]; lifeworldNoTn?: boolean }
  // Obsidian 1.13+ (newer than the typings LifeWorld builds with): set and called only on those versions.
  interface PluginSettingTab { settingItems?: unknown[]; update(): void; renderTab(): void }
}

declare global {
  // Electron's require, desktop only (the Things 3 source, behind a Mac desktop check).
  interface Window { require: (id: string) => unknown }
}
