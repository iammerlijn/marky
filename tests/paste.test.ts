// @vitest-environment happy-dom
// Paste of markdown text in the document view.
import { TextSelection } from '@milkdown/kit/prose/state'
import { afterEach, expect, test } from 'vitest'
import { open, type OpenDoc } from './helpers'

let doc: OpenDoc
afterEach(() => doc?.destroy())

function paste(data: Record<string, string>): boolean {
  const { view } = doc
  const event = { clipboardData: { getData: (type: string) => data[type] ?? '' } } as unknown as ClipboardEvent
  return view.someProp('handlePaste', (f) => f(view, event, view.state.doc.slice(0))) ?? false
}

function cursorAt(text: string) {
  const { view } = doc
  let at = -1
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(text)) at = pos + node.text!.indexOf(text)
  })
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)))
}

const mermaid = '## Flow\n\n```mermaid\nflowchart TD\n    A --> B\n```\n\n- one\n- two\n'

test('pasted markdown text becomes a heading, a diagram and a list', async () => {
  doc = await open('')
  expect(paste({ 'text/plain': mermaid })).toBe(true)
  const names: string[] = []
  doc.view.state.doc.forEach((node) => names.push(node.type.name))
  expect(names).toEqual(['heading', 'code_block', 'bullet_list'])
  expect(doc.view.dom.querySelector('.code-block[data-language="mermaid"]')).not.toBeNull()
  expect(doc.save().text).toBe(mermaid)
})

test('pasted inline markdown goes into the paragraph at the cursor', async () => {
  doc = await open('Say: !\n')
  cursorAt('!')
  expect(paste({ 'text/plain': '**bold** and `code`' })).toBe(true)
  expect(doc.save().text).toBe('Say: **bold** and `code`!\n')
})

test('spaces at the edges of pasted inline text stay', async () => {
  doc = await open('oldword\n')
  cursorAt('word')
  expect(paste({ 'text/plain': ' new **bold** ' })).toBe(true)
  expect(doc.save().text).toBe('old new **bold** word\n')
})

test('a paste with HTML keeps the HTML handling', async () => {
  doc = await open('Text\n')
  expect(paste({ 'text/plain': '# title', 'text/html': '<h1>title</h1>' })).toBe(false)
})

test('a paste in a code block stays plain text', async () => {
  doc = await open('```\ncode\n```\n')
  cursorAt('code')
  expect(paste({ 'text/plain': '# title' })).toBe(false)
})

const linkIn = () => doc.view.dom.querySelector('a[href]')?.getAttribute('href')

test('a URL in a paste with HTML becomes a link', async () => {
  doc = await open('Text\n')
  doc.view.pasteHTML('<span>see https://example.com/a_(b). now</span>')
  expect(linkIn()).toBe('https://example.com/a_(b)')
})

test('a link in pasted HTML keeps its target', async () => {
  doc = await open('Text\n')
  doc.view.pasteHTML('<a href="https://example.com/x">https://example.com/y</a>')
  expect(linkIn()).toBe('https://example.com/x')
})

test('a URL in pasted inline code stays text', async () => {
  doc = await open('Text\n')
  doc.view.pasteHTML('<code>https://example.com</code>')
  expect(linkIn()).toBeUndefined()
})

test('a URL with formatting in a part links to the full URL', async () => {
  doc = await open('Text\n')
  doc.view.pasteHTML('<span>https://example.com/<strong>docs</strong> now</span>')
  const links = [...doc.view.dom.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))
  expect(new Set(links)).toEqual(new Set(['https://example.com/docs']))
  expect(doc.view.dom.querySelector('strong')?.textContent).toBe('docs')
})

test('a URL in brackets links without the closing bracket', async () => {
  doc = await open('Text\n')
  doc.view.pasteHTML('<span>[https://example.com] and https://example.com/a[1]</span>')
  const links = [...doc.view.dom.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))
  expect(links).toEqual(['https://example.com', 'https://example.com/a[1]'])
})

test('a URL with an uppercase scheme becomes a link', async () => {
  doc = await open('Text\n')
  doc.view.pasteHTML('<span>see HTTPS://example.com now</span>')
  expect(linkIn()).toBe('HTTPS://example.com')
})

test('a URL before a long run of punctuation is trimmed fast', async () => {
  doc = await open('Text\n')
  const start = performance.now()
  doc.view.pasteHTML(`<span>https://example.com${'.)'.repeat(50_000)}</span>`)
  expect(performance.now() - start).toBeLessThan(1000)
  expect(linkIn()).toBe('https://example.com')
})

test('many URLs between formatted text are linked fast', async () => {
  doc = await open('Text\n')
  const html = Array.from({ length: 20_000 }, (_, i) => `<b>x</b> https://example.com/${i} `).join('')
  const start = performance.now()
  doc.view.pasteHTML(`<p>${html}</p>`)
  expect(performance.now() - start).toBeLessThan(10_000)
  expect(doc.view.dom.querySelectorAll('a[href]')).toHaveLength(20_000)
}, 30_000)
