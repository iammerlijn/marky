// Tabs. One editor view; each tab keeps its own
// EditorState, so its content, selection and undo history stay when you change tabs.
import { closeHistory } from '@milkdown/kit/prose/history'
import { EditorState, type Plugin } from '@milkdown/kit/prose/state'
import type { Node } from '@milkdown/kit/prose/model'
import type { EditorView } from '@milkdown/kit/prose/view'
import { reloadMeta } from '../editor/plugins/collapsible'
import { BlockMapError, load, save, type Markdown, type Source } from '../markdown/preserve'
import type { Backend, SaveError } from './backend'

// A longer text opens in raw-only mode, without the block map: the parse of the document
// takes seconds and can use much memory (issue 57). "Show as Document" parses it. About 1 MB.
// The backend does not open a file above 16 MB (src-tauri/src/files.rs).
export const LARGE_TEXT = 1_000_000

export interface Tab {
  id: number
  // null for a new tab that is not saved yet.
  path: string | null
  // The blocks of the text that the editor started from: the file, or the text of raw mode.
  source: Source
  // The sources from before the reloads that the undo history can go back to, newest first.
  older: Source[]
  // The text on disk after the last open or save. The tab has unsaved edits when its text differs.
  saved: string
  version: string
  // The editor state while the tab is not active. The active tab uses view.state.
  state: EditorState
  dirty: boolean
  scroll: number
  banner: 'changed' | 'conflict' | 'deleted' | 'raw-only' | 'large' | 'recovered' | null
  // The edits come from a draft from before an abnormal exit. Auto-save does not write them.
  recovered: boolean
  // Raw mode: the markdown source that the tab shows instead of the editor. null in the editor.
  rawText: string | null
  // The text when raw mode started. Back to the editor without a change keeps the editor state.
  rawStart: string | null
  // The block map cannot read the text, or the text is large: the tab shows only raw mode,
  // and has no editor state.
  rawOnly: boolean
  // Raw-only because the text is longer than LARGE_TEXT. The block map did not read it.
  large: boolean
}

// The banner of a raw-only tab.
const rawBanner = (tab: { rawOnly: boolean; large: boolean }) => (tab.rawOnly ? (tab.large ? 'large' : 'raw-only') : null)

// The unsaved text of a tab, kept so that it comes back after an abnormal exit.
export interface Draft {
  path: string | null
  text: string
  raw: boolean
}

export type CloseAnswer = 'save' | 'discard' | 'cancel'

interface Scroll {
  get(): number
  set(top: number): void
}

export class Tabs {
  tabs: Tab[] = []
  active: Tab | null = null
  private nextId = 1
  private plugins: readonly Plugin[]
  private listeners = new Set<() => void>()
  // The save in progress for each tab.
  private saving = new Map<number, Promise<boolean>>()

  constructor(
    private view: EditorView,
    private md: Markdown,
    private backend: Backend,
    private scroll: Scroll,
    // The Save As dialog. Returns null when the user cancels.
    private choosePath: (tab: Tab) => Promise<string | null> = async () => null,
  ) {
    this.plugins = view.state.plugins
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }

  private stateOf(tab: Tab): EditorState {
    return tab === this.active ? this.view.state : tab.state
  }

  private find(id: number): Tab {
    const tab = this.tabs.find((t) => t.id === id)
    if (!tab) throw new Error(`No tab ${id}`)
    return tab
  }

  // Throws when the file cannot be opened. When the block map fails, rawOnly is true: the
  // editor cannot save the file safely, so the tab shows only the markdown source. A large
  // text is also raw-only, unless allowLarge: the user chose to show it as a document.
  private async read(path: string, allowLarge = false) {
    const opened = await this.backend.open(path).catch((error) => {
      throw new Error(String(error))
    })
    const large = !allowLarge && opened.text.length > LARGE_TEXT
    const mapped = large ? null : this.tryLoad(opened.text)
    const source = mapped ?? load(this.md, '')
    return { source, saved: opened.text, version: opened.version, state: this.stateFor(source), rawOnly: !mapped, large }
  }

  private tryLoad(text: string): Source | null {
    try {
      return load(this.md, text)
    } catch (error) {
      if (error instanceof BlockMapError) return null
      throw error
    }
  }

  private stateFor(source: Source): EditorState {
    return EditorState.create({ doc: source.doc, plugins: this.plugins })
  }

  // The text that a save writes now, and if it differs from the file.
  private output(tab: Tab): { text: string; changed: boolean } {
    const doc = this.stateOf(tab).doc
    const text = tab.rawText ?? save(this.md, this.sourceFor(tab, doc), doc).text
    return { text, changed: text !== tab.saved }
  }

  // An undo of a reload gives back the nodes of the older file. Then a save uses the source with
  // the most of the nodes, so that it writes the original text and the hidden blocks of that file.
  private sourceFor(tab: Tab, doc: Node): Source {
    if (tab.older.length === 0) return tab.source
    const key = (node: Node) => node.type.name + '\0' + node.textContent
    const keys = new Set<string>()
    doc.forEach((node) => keys.add(key(node)))
    const score = (source: Source) => source.blocks.filter((b) => b.node && keys.has(key(b.node))).length
    let best = tab.source
    for (const source of tab.older) if (score(source) > score(best)) best = source
    return best
  }

  async open(path: string): Promise<void> {
    const existing = this.tabs.find((t) => t.path === path)
    if (existing) return this.activate(existing.id)
    const read = await this.read(path)
    // A tab without a watch does not show changes by other apps. Then the file does not open.
    await this.backend.watch(path)
    const raw = read.rawOnly ? read.saved : null
    const banner = rawBanner(read)
    const tab: Tab = { id: this.nextId++, path, ...read, older: [], dirty: false, scroll: 0, banner, recovered: false, rawText: raw, rawStart: raw }
    this.tabs.push(tab)
    this.activate(tab.id)
  }

  newTab() {
    const source = load(this.md, '')
    const tab: Tab = {
      id: this.nextId++,
      path: null,
      source,
      older: [],
      saved: '',
      version: '',
      state: this.stateFor(source),
      dirty: false,
      scroll: 0,
      banner: null,
      recovered: false,
      rawText: null,
      rawStart: null,
      rawOnly: false,
      large: false,
    }
    this.tabs.push(tab)
    this.activate(tab.id)
  }

  activate(id: number) {
    const next = this.find(id)
    if (next === this.active) return
    if (this.active) {
      this.active.state = this.view.state
      this.active.scroll = this.scroll.get()
    }
    this.active = next
    this.view.updateState(next.state)
    this.scroll.set(next.scroll)
    this.emit()
  }

  // The previous (-1) or next (1) tab. After the last tab comes the first tab.
  activateNext(step: 1 | -1) {
    if (!this.active) return
    const index = this.tabs.indexOf(this.active) + step
    this.activate(this.tabs[(index + this.tabs.length) % this.tabs.length].id)
  }

  // Compares the active document with the file. Call it a short time after an edit.
  refreshDirty() {
    const tab = this.active
    if (!tab) return
    const dirty = this.output(tab).changed
    if (dirty !== tab.dirty) {
      tab.dirty = dirty
      this.emit()
    }
  }

  dirtyTabs(): Tab[] {
    return this.tabs.filter((tab) => this.output(tab).changed)
  }

  drafts(): Draft[] {
    return this.dirtyTabs().map((tab) => ({ path: tab.path, text: this.output(tab).text, raw: tab.rawText !== null }))
  }

  // A draft from before an abnormal exit. The tab of its file, or a new tab when the file cannot
  // open, shows the draft with a bar. Only a save by the user writes it. A second draft of the
  // same file (from another window) goes in a new tab, so that both drafts stay.
  async recover(draft: Draft) {
    const second = this.tabs.some((t) => t.path === draft.path && t.recovered)
    const opened = draft.path !== null && !second && (await this.open(draft.path).then(() => true, () => false))
    if (!opened) this.newTab()
    const tab = this.active!
    const source = draft.raw || tab.rawOnly ? null : this.tryLoad(draft.text)
    if (source) {
      // The source stays the file on disk: a save keeps the original text of the blocks that
      // the draft did not change.
      this.view.updateState(this.stateFor(source))
    } else {
      // Raw mode. rawStart is the file, so back to the editor reads the draft.
      tab.rawText = draft.text
      tab.rawStart = tab.saved
    }
    tab.recovered = true
    tab.banner = 'recovered'
    tab.dirty = this.output(tab).changed
    this.emit()
  }

  // Auto-save, a short time after an edit. A tab without a file, or with a bar about a change
  // on disk, waits for a save by the user.
  async autosave(id: number) {
    const tab = this.tabs.find((t) => t.id === id)
    if (!tab || tab.path === null || tab.recovered) return
    if (tab.banner === 'changed' || tab.banner === 'conflict' || tab.banner === 'deleted') return
    await this.save(id)
  }

  // Returns false when the file was not saved. Throws an Error for a disk error.
  // One save at a time for each tab: two saves with the same version make a false conflict.
  async save(id = this.active?.id): Promise<boolean> {
    if (id === undefined) return true
    const previous = this.saving.get(id)
    // Without a save in progress, the save takes the text now.
    const next = previous ? previous.catch(() => {}).then(() => this.write(id)) : this.write(id)
    this.saving.set(id, next)
    try {
      return await next
    } finally {
      if (this.saving.get(id) === next) this.saving.delete(id)
    }
  }

  private async write(id: number): Promise<boolean> {
    const tab = this.find(id)
    const result = this.output(tab)
    if (!result.changed) return true
    if (tab.path === null) return this.saveAs(tab, result.text)
    try {
      tab.version = await this.backend.save(tab.path, result.text, tab.version)
    } catch (error) {
      const e = error as SaveError
      if (e.kind !== 'Conflict') throw new Error(e.kind === 'Io' ? e.message : String(error))
      if (tab.banner !== 'deleted') tab.banner = 'conflict'
      this.emit()
      return false
    }
    // The saved text is the new original: the next save keeps all its blocks. A raw-only tab
    // does not use its source: leaveRaw() reads the text again. So a large text is not parsed.
    if (!tab.rawOnly) tab.source = this.tryLoad(result.text) ?? tab.source
    tab.saved = result.text
    // An edit during the save is not in the file.
    tab.dirty = this.output(tab).changed
    tab.banner = rawBanner(tab)
    tab.recovered = false
    this.emit()
    return true
  }

  private async saveAs(tab: Tab, text: string): Promise<boolean> {
    const path = await this.choosePath(tab)
    if (!path) return false
    tab.version = await this.backend.create(path, text).catch((error) => {
      throw new Error(String(error))
    })
    tab.path = path
    tab.source = load(this.md, text)
    tab.saved = text
    tab.dirty = this.output(tab).changed
    tab.recovered = false
    if (tab.banner === 'recovered') tab.banner = null
    this.emit()
    await this.backend.watch(path)
    return true
  }

  async close(id: number, ask: (tab: Tab) => Promise<CloseAnswer>): Promise<boolean> {
    const tab = this.find(id)
    if (this.output(tab).changed) {
      const answer = await ask(tab)
      if (answer === 'cancel') return false
      if (answer === 'save' && !(await this.save(id))) return false
    }
    if (tab.path !== null) await this.backend.unwatch(tab.path)
    const index = this.tabs.indexOf(tab)
    this.tabs.splice(index, 1)
    if (tab === this.active) {
      this.active = null
      const next = this.tabs[index] ?? this.tabs[index - 1]
      if (next) this.activate(next.id)
    }
    this.emit()
    return true
  }

  // A `file-changed` event from the watcher.
  async changed(path: string, version: string | null) {
    const tab = this.tabs.find((t) => t.path === path)
    if (!tab || version === tab.version) return
    if (version === null) {
      tab.banner = 'deleted'
    } else if (!this.output(tab).changed) {
      await this.reload(tab, true)
    } else {
      tab.banner = 'changed'
    }
    this.emit()
  }

  // With keepEdits, an edit while the file is read stays: then the tab shows the bar.
  private async reload(tab: Tab, keepEdits = false) {
    if (tab.path === null) return
    const [doc, raw] = [this.stateOf(tab).doc, tab.rawText]
    // A large file that the user shows as a document stays a document. A file that becomes
    // large on disk is raw-only.
    const shownLarge = !tab.rawOnly && tab.saved.length > LARGE_TEXT
    const { source, saved, version, state, rawOnly, large } = await this.read(tab.path, shownLarge)
    if (keepEdits && (this.stateOf(tab).doc !== doc || tab.rawText !== raw)) {
      tab.banner = 'changed'
      this.emit()
      return
    }
    // The new file replaces the document in one step of the undo history, so undo gives back
    // the text from before the reload, and then the edits from before it. A tab without a
    // block map has no edits in its editor state: it gets a new state.
    const keepHistory = !tab.rawOnly && !rawOnly
    // A document that becomes large is not parsed: it keeps its editor state with the undo
    // history, and shows the source. "Show as Document" then puts the new text in that state.
    // older is not empty while the state has the history of a document.
    const keepState = rawOnly && large && (!tab.rawOnly || tab.older.length > 0)
    // Keep only some older sources: an undo past them saves with the source of the new file.
    if (!tab.rawOnly) tab.older = [tab.source, ...tab.older].slice(0, 10)
    if (!keepHistory && !keepState) tab.older = []
    // The file replaces a recovered draft too.
    Object.assign(tab, { source, saved, version, rawOnly, large, dirty: false, recovered: false, banner: rawBanner({ rawOnly, large }) })
    if (tab.rawText !== null || rawOnly) tab.rawText = tab.rawStart = saved
    if (keepState) {
      this.emit()
      return
    }
    if (tab === this.active) {
      const top = this.scroll.get()
      if (keepHistory) this.replaceDoc(source).forEach((tr) => this.view.dispatch(tr(this.view.state)))
      else this.view.updateState(state)
      this.scroll.set(top)
    } else {
      tab.state = keepHistory ? this.replaceDoc(source).reduce((s, tr) => s.apply(tr(s)), tab.state) : state
    }
    this.emit()
  }

  // The nodes of source.doc go into the document unchanged, so a save finds them as clean blocks.
  // The second transaction closes the undo step, so that typing just after the reload is a new step.
  private replaceDoc(source: Source) {
    const replace = (s: EditorState) =>
      closeHistory(s.tr.replaceWith(0, s.doc.content.size, source.doc.content).setMeta(reloadMeta, true))
    return [replace, (s: EditorState) => closeHistory(s.tr)]
  }

  // Keep mine: the next save writes the edits over the file on disk.
  async keepMine(id: number) {
    const tab = this.find(id)
    if (tab.path === null) return
    tab.version = await this.backend.version(tab.path)
    tab.banner = null
    this.emit()
  }

  async loadFromDisk(id: number) {
    await this.reload(this.find(id))
  }

  // Raw mode: show the text that a save writes.
  enterRaw(id = this.active?.id) {
    if (id === undefined) return
    const tab = this.find(id)
    tab.rawText = tab.rawStart = this.output(tab).text
    this.emit()
  }

  // The text of the source editor of the active tab, after each change.
  setRawText(text: string) {
    if (this.active?.rawText != null) this.active.rawText = text
  }

  // Back to the editor. Throws when the block map fails for the new text: then the tab
  // stays in raw mode.
  leaveRaw(id = this.active?.id) {
    if (id === undefined) return
    const tab = this.find(id)
    if (tab.rawText === null) return
    if (tab.rawText !== tab.rawStart || tab.rawOnly) {
      // The new text is the new original: a save writes it exactly, and new edits only change
      // their own blocks. Throws a BlockMapError when the text still cannot be mapped.
      tab.source = load(this.md, tab.rawText)
      if (tab.rawOnly && tab.older.length > 0) {
        // A document that became large on disk: its state still has the undo history.
        if (tab === this.active) this.replaceDoc(tab.source).forEach((tr) => this.view.dispatch(tr(this.view.state)))
        else tab.state = this.replaceDoc(tab.source).reduce((s, tr) => s.apply(tr(s)), tab.state)
      } else {
        const state = this.stateFor(tab.source)
        tab.older = []
        if (tab === this.active) this.view.updateState(state)
        else tab.state = state
      }
    }
    tab.rawText = tab.rawStart = null
    if (tab.rawOnly) {
      tab.rawOnly = tab.large = false
      tab.banner = null
    }
    this.emit()
  }

  session(): { paths: string[]; active: string | null } {
    const paths = this.tabs.flatMap((t) => (t.path === null ? [] : [t.path]))
    return { paths, active: this.active?.path ?? null }
  }
}
