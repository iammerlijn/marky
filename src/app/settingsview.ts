// The settings window (Cmd+, on macOS, Ctrl+, on Linux). Each change saves at once.
import { settingsSaver, type About, type Settings } from './backend'
import type { Theme } from './theme'

interface Props {
  initial: Settings
  // Only macOS asks before Cmd+Q quits (src-tauri/src/lib.rs).
  showQuit: boolean
  // Linux has no About panel: the settings window shows the information. null on macOS.
  about: About | null
  // Rejects when the save fails. Then the controls show the old settings again.
  save: (settings: Settings) => Promise<unknown>
}

const themes: [Theme, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]
const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function mountSettings(target: HTMLElement, { initial, showQuit, about, save }: Props) {
  let settings = { ...initial }
  const saveChange = settingsSaver(initial, save)

  const main = document.createElement('main')
  main.className = 'settings'
  main.innerHTML = `<div class="row">
  <div class="text">
    <p class="label" id="appearance">Appearance</p>
    <p class="note">Light or dark, or as your system is now.</p>
  </div>
  <div class="segmented" role="radiogroup" aria-labelledby="appearance">
    ${themes.map(([, label]) => `<button type="button" role="radio">${label}</button>`).join('')}
  </div>
</div>
<div class="row">
  <div class="text">
    <label class="label" for="pin-column">Pin First Table Column</label>
    <p class="note">Keep it in view when a wide table scrolls.</p>
  </div>
  <input id="pin-column" type="checkbox" />
</div>
${showQuit ? `<div class="row">
  <div class="text">
    <label class="label" for="warn-quit">Warn Before Quitting</label>
    <p class="note">Ask before ⌘Q quits Marky.</p>
  </div>
  <input id="warn-quit" type="checkbox" />
</div>` : ''}
${about ? `<section class="about">
  <h2>About</h2>
  <p class="name">${escape(about.name)} <span>${escape(about.version)}</span></p>
  <p>${escape(about.copyright)}</p>
  <p>License: ${escape(about.license)}</p>
  <p class="link">${escape(about.repository)}</p>
</section>` : ''}`
  target.append(main)

  // The theme control: a radio group. The arrow keys choose the next or the previous theme.
  const segments = [...main.querySelectorAll<HTMLButtonElement>('.segmented button')]
  const warnQuit = main.querySelector<HTMLInputElement>('#warn-quit')
  const pinColumn = main.querySelector<HTMLInputElement>('#pin-column')!

  function render() {
    segments.forEach((button, index) => {
      const checked = settings.theme === themes[index][0]
      button.setAttribute('aria-checked', String(checked))
      button.tabIndex = checked ? 0 : -1
    })
    if (warnQuit) warnQuit.checked = settings.warnBeforeQuit
    pinColumn.checked = settings.pinFirstColumn
  }

  async function change(update: Partial<Settings>) {
    settings = { ...settings, ...update }
    render()
    settings = await saveChange(settings)
    render()
  }

  function choose(theme: Theme) {
    if (theme !== settings.theme) void change({ theme })
  }

  segments.forEach((button, index) => {
    button.addEventListener('click', () => choose(themes[index][0]))
    button.addEventListener('keydown', (event) => {
      const step = steps[event.key]
      if (!step) return
      event.preventDefault()
      const next = (index + step + themes.length) % themes.length
      segments[next].focus()
      choose(themes[next][0])
    })
  })
  warnQuit?.addEventListener('change', () => void change({ warnBeforeQuit: warnQuit.checked }))
  pinColumn.addEventListener('change', () => void change({ pinFirstColumn: pinColumn.checked }))
  render()
}
