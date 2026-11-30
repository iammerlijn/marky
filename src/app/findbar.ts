// The find bar, below the tab bar. Cmd/Ctrl+F opens it, Cmd+Option+F (macOS) or Ctrl+H (Linux)
// opens it with the replace field. It searches the view of the active tab: the document
// (src/editor/plugins/find.ts) or the source view (src/app/raw.ts).
import type { Finder, Query } from '../editor/plugins/find'

interface Props {
  // The view of the active tab, or null without tabs.
  finder: () => Finder | null
  onClose: () => void
}

const template = `<div class="row">
  <input class="find" placeholder="Find" aria-label="Find" spellcheck="false" />
  <span class="count" aria-live="polite"></span>
  <button class="icon case" type="button" aria-pressed="false" title="Match case" aria-label="Match case">Aa</button>
  <button class="icon word" type="button" aria-pressed="false" title="Whole word" aria-label="Whole word">ab</button>
  <button class="icon previous" type="button" title="Previous match (Shift+Enter)" aria-label="Previous match">
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5" /></svg>
  </button>
  <button class="icon next" type="button" title="Next match (Enter)" aria-label="Next match">
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
  </button>
  <button class="icon close" type="button" title="Close (Esc)" aria-label="Close">
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6m0-6-6 6" /></svg>
  </button>
</div>
<div class="row replace-row">
  <input class="replacement" placeholder="Replace" aria-label="Replace" spellcheck="false" />
  <button class="text replace" type="button">Replace</button>
  <button class="text replace-all" type="button">Replace All</button>
</div>`

export class FindBar {
  private bar = document.createElement('div')
  private replaceRow: HTMLElement
  private field: HTMLInputElement
  private replacement: HTMLInputElement
  private count: HTMLElement
  private caseButton: HTMLElement
  private wordButton: HTMLElement
  private shown = false
  private caseSensitive = false
  private wholeWord = false

  constructor(
    private target: HTMLElement,
    private props: Props,
  ) {
    this.bar.className = 'find-bar'
    this.bar.setAttribute('role', 'search')
    this.bar.innerHTML = template
    const $ = <T extends HTMLElement>(selector: string) => this.bar.querySelector<T>(selector)!
    this.replaceRow = $('.replace-row')
    this.field = $('.find')
    this.replacement = $('.replacement')
    this.count = $('.count')
    this.caseButton = $('.case')
    this.wordButton = $('.word')

    this.field.addEventListener('input', () => this.search())
    this.caseButton.addEventListener('click', () => {
      this.caseSensitive = !this.caseSensitive
      this.caseButton.classList.toggle('on', this.caseSensitive)
      this.caseButton.setAttribute('aria-pressed', String(this.caseSensitive))
      this.search()
    })
    this.wordButton.addEventListener('click', () => {
      this.wholeWord = !this.wholeWord
      this.wordButton.classList.toggle('on', this.wholeWord)
      this.wordButton.setAttribute('aria-pressed', String(this.wholeWord))
      this.search()
    })
    $('.previous').addEventListener('click', () => this.act((t) => t.go(-1)))
    $('.next').addEventListener('click', () => this.act((t) => t.go(1)))
    $('.close').addEventListener('click', () => this.close())
    $('.replace').addEventListener('click', () => this.act((t) => t.replace(this.replacement.value)))
    $('.replace-all').addEventListener('click', () => this.act((t) => t.replaceAll(this.replacement.value)))
    this.bar.addEventListener('keydown', (event) => this.onKey(event))
  }

  open(replace: boolean) {
    if (!this.props.finder()) return
    this.show(true)
    if (replace) this.bar.append(this.replaceRow)
    else this.replaceRow.remove()
    this.field.focus()
    this.field.select()
    this.refresh()
  }

  // The active tab or its view changed: search there. A closed bar removes the highlights.
  refresh() {
    const target = this.props.finder()
    if (!target) this.show(false)
    target?.search(this.shown ? this.query() : null)
    this.update()
  }

  // The matches or the selection changed.
  update() {
    const status = this.props.finder()?.status() ?? { current: 0, total: 0 }
    this.count.textContent = !this.field.value
      ? ''
      : status.total === 0
        ? 'No results'
        : status.current
          ? `${status.current} of ${status.total}`
          : `${status.total} ${status.total === 1 ? 'match' : 'matches'}`
  }

  private show(shown: boolean) {
    this.shown = shown
    if (shown) this.target.append(this.bar)
    else this.bar.remove()
  }

  private query(): Query {
    return { text: this.field.value, caseSensitive: this.caseSensitive, wholeWord: this.wholeWord }
  }

  private search() {
    const target = this.props.finder()
    target?.search(this.query())
    target?.go(1, true)
    this.update()
  }

  private act(action: (target: Finder) => void) {
    const target = this.props.finder()
    if (target) action(target)
    this.update()
  }

  private close() {
    this.props.finder()?.search(null)
    this.show(false)
    this.props.onClose()
  }

  private onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      this.close()
    } else if (event.key === 'Enter' && event.target === this.field) {
      event.preventDefault()
      this.act((target) => target.go(event.shiftKey ? -1 : 1))
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      this.act((target) => target.replace(this.replacement.value))
    }
  }
}
