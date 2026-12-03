// The window chrome: tab bar, the "changed on disk" bar and the welcome screen.
// The logic is in tabs.ts. This file only shows it.
import { isMac } from './keys'
import { folderOf, whenLabel, type RecentFile } from './recent'
import type { Tabs } from './tabs'

export interface ChromeProps {
  tabs: Tabs
  mod: string
  // The home folder, for ~ in paths. null when it is not known.
  home: string | null
  recent: () => RecentFile[]
  onOpen: () => void
  onNew: () => void
  onOpenRecent: (path: string) => void
  onClose: (id: number) => void
  onKeepMine: (id: number) => void
  onLoad: (id: number) => void
  onToggleRaw: () => void
}

const bannerText = {
  changed: 'This file changed on disk.',
  conflict: 'This file changed on disk. Marky did not save.',
  deleted: 'This file was deleted or renamed on disk.',
  'raw-only': 'Marky cannot show this file as a document, so it shows the markdown source. A save writes the source exactly.',
  recovered: 'Marky recovered these unsaved edits after an abnormal exit. Save to keep them.',
  large: 'This file is large, so Marky shows the markdown source. As a document, it can take some seconds to open.',
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const name = (path: string | null) => (path === null ? 'Untitled' : path.split('/').pop()!)

export function mountChrome(target: HTMLElement, props: ChromeProps) {
  const { tabs, mod, home, recent } = props
  const keyLabel = (key: string) => (mod === '⌘' ? `⌘${key}` : `${mod}+${key}`)
  const rawKey = mod === '⌘' ? '⌘⇧M' : `${mod}+Shift+M`

  function html(): string {
    const active = tabs.active
    if (tabs.tabs.length === 0) return welcome(recent())
    const list = tabs.tabs
      .map((t) => {
        const n = escape(name(t.path))
        const current = t === active
        return `<div class="tab${current ? ' active' : ''}" title="${escape(t.path ?? 'Not saved yet')}">
  <button class="tab-name" type="button" data-action="activate" data-id="${t.id}" data-focus="name-${t.id}"${current ? ' aria-current="page"' : ''}>${n}</button>
  <button class="tab-close${t.dirty ? ' dirty' : ''}" type="button" data-action="close" data-id="${t.id}" data-focus="close-${t.id}" aria-label="Close ${n}">
    <svg class="dot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3" fill="currentColor" /></svg>
    <svg class="cross" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5l5 5m0-5l-5 5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" /></svg>
  </button>
</div>`
      })
      .join('')
    const raw = active !== null && active.rawText !== null
    // On macOS the tab bar is in the title bar (tauri.conf.json): its empty part moves the window.
    let out = `<nav class="tab-bar${isMac ? ' mac' : ''}" aria-label="Open files" data-tauri-drag-region>${list}
  <button class="raw-toggle${raw ? ' on' : ''}" type="button" data-action="raw" data-focus="raw" aria-label="Markdown source" aria-pressed="${raw}" title="Markdown source (${escape(rawKey)})">
    <!-- The markdown mark. -->
    <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
      <rect x="0.75" y="0.75" width="20.5" height="12.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5" />
      <path d="M4 10V4l2.5 3L9 4v6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M15 4v5.5m-2.5-2.5 2.5 2.75L17.5 7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
    </svg>
  </button>
</nav>`
    if (active?.banner) {
      const buttons =
        active.banner === 'changed' || active.banner === 'conflict'
          ? `<button type="button" data-action="keep" data-id="${active.id}" data-focus="keep">Keep mine</button>
    <button type="button" data-action="load" data-id="${active.id}" data-focus="load">Load from disk</button>`
          : active.banner === 'large'
            ? '<button type="button" data-action="raw" data-focus="show-document">Show as Document</button>'
            : ''
      out += `<div class="banner" role="alert">
  <span>${bannerText[active.banner]}</span>
  ${buttons}
</div>`
    }
    return out
  }

  function welcome(files: RecentFile[]): string {
    const recentList = files.length === 0 ? '' : `<section class="recent" aria-labelledby="recent-title">
      <h2 id="recent-title">Recent</h2>
      <ul>${files
        .map((file) => `<li>
          <button type="button" data-action="recent" data-path="${escape(file.path)}" data-focus="recent-${escape(file.path)}" title="${escape(file.path)}">
            <span class="recent-file">
              <span class="recent-name">${escape(name(file.path))}</span>
              <span class="recent-folder">${escape(folderOf(file.path, home))}</span>
            </span>
            <span class="recent-when">${escape(whenLabel(file.at))}</span>
          </button>
        </li>`)
        .join('')}</ul>
    </section>`
    return `${isMac ? '<div class="titlebar" data-tauri-drag-region>Marky</div>' : ''}
<div class="welcome">
  <div class="welcome-column">
    <div class="welcome-head">
      <svg class="app-icon" width="64" height="64" viewBox="100 100 824 824" aria-hidden="true">
        <rect x="100" y="100" width="824" height="824" rx="150" fill="#ffffff" />
        <rect x="262" y="300" width="300" height="64" rx="32" fill="#2a2b2f" />
        <rect x="342" y="420" width="220" height="64" rx="32" fill="#5e6ad2" />
        <rect x="342" y="540" width="170" height="64" rx="32" fill="#2a2b2f" />
        <rect x="262" y="660" width="250" height="64" rx="32" fill="#2a2b2f" />
      </svg>
      <div>
        <h1>Marky</h1>
        <p>Open a markdown file to start.</p>
      </div>
    </div>
    <div class="actions">
      <button class="primary" type="button" data-action="open" data-focus="open">
        <span>Open file…</span>
        <span class="shortcut">${escape(keyLabel('O'))}</span>
      </button>
      <button type="button" data-action="new" data-focus="new">
        <span>New file</span>
        <span class="shortcut">${escape(keyLabel('T'))}</span>
      </button>
    </div>
    ${recentList}
  </div>
  <p class="drop-hint">Drop a markdown file anywhere in this window to open it.</p>
</div>`
  }

  // The find bar is in the same target, after this element. display: contents, so that the
  // layout is as if the parts were children of the target.
  const root = document.createElement('div')
  root.style.display = 'contents'
  target.prepend(root)

  // Replace the DOM only when the HTML changes. Keep the focus and the scroll of the tab bar.
  let shown = ''
  function render() {
    const next = html()
    if (next === shown) return
    shown = next
    const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focus : undefined
    const scroll = root.querySelector('.tab-bar')?.scrollLeft ?? 0
    root.innerHTML = next
    const bar = root.querySelector('.tab-bar')
    if (bar) bar.scrollLeft = scroll
    if (focused) [...root.querySelectorAll<HTMLElement>('[data-focus]')].find((el) => el.dataset.focus === focused)?.focus()
  }

  root.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-action]')
    if (!button) return
    const id = Number(button.dataset.id)
    const action = button.dataset.action
    if (action === 'activate') tabs.activate(id)
    else if (action === 'close') props.onClose(id)
    else if (action === 'raw') props.onToggleRaw()
    else if (action === 'keep') props.onKeepMine(id)
    else if (action === 'load') props.onLoad(id)
    else if (action === 'open') props.onOpen()
    else if (action === 'new') props.onNew()
    else if (action === 'recent') props.onOpenRecent(button.dataset.path!)
  })
  tabs.subscribe(render)
  render()
}
