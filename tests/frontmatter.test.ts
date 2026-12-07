// @vitest-environment happy-dom
// Front matter.
import { undo } from '@milkdown/kit/prose/history'
import { AllSelection } from '@milkdown/kit/prose/state'
import { afterEach, describe, expect, test } from 'vitest'
import { fieldsOf, setField } from '../src/editor/plugins/fields'
import { BodySelection } from '../src/editor/plugins/frontmatter'
import { open, type OpenDoc } from './helpers'

describe('fields', () => {
  test('simple values show as fields', () => {
    expect(fieldsOf('title: Plan\ncount: 3\ndraft: true\ndate: 2026-11-25\ntags: [a, b]')).toEqual({
      kind: 'fields',
      fields: [
        { key: 'title', type: 'text', value: 'Plan' },
        { key: 'count', type: 'number', value: '3' },
        { key: 'draft', type: 'boolean', value: 'true' },
        { key: 'date', type: 'text', value: '2026-11-25' },
        { key: 'tags', type: 'list', value: 'a, b' },
      ],
    })
  })

  test.each([
    ['nested objects', 'author:\n  name: A\n  mail: a@example.com'],
    ['anchors', 'base: &b x\nother: *b'],
    ['comments', 'title: Plan # the title'],
    ['a list of objects', 'items:\n  - name: a'],
  ])('%s show as raw YAML', (_, yaml) => {
    expect(fieldsOf(yaml).kind).toBe('raw')
  })

  test('invalid YAML gives an error', () => {
    const result = fieldsOf('title: [unclosed')
    expect(result.kind).toBe('error')
  })

  test('a change of one field changes only its line', () => {
    const yaml = "title: 'Old title'\ntags: [a, b]\ndate: 2026-11-25\ndraft: false"
    expect(setField(yaml, 'title', 'New title')).toBe("title: 'New title'\ntags: [a, b]\ndate: 2026-11-25\ndraft: false")
    expect(setField(yaml, 'tags', 'a, b, c')).toBe("title: 'Old title'\ntags: [a, b, c]\ndate: 2026-11-25\ndraft: false")
    expect(setField(yaml, 'draft', 'true')).toBe("title: 'Old title'\ntags: [a, b]\ndate: 2026-11-25\ndraft: true")
  })

  test('a block list stays a block list', () => {
    expect(setField('tags:\n  - a\n  - b\ntitle: x', 'tags', 'a, c')).toBe('tags:\n  - a\n  - c\ntitle: x')
  })

  test('text that needs quotes gets quotes', () => {
    expect(setField('title: x', 'title', 'a: b')).toBe('title: "a: b"')
  })

  test('a number field keeps a number, and text that is not a number stays text', () => {
    expect(setField('count: 3', 'count', '4')).toBe('count: 4')
    expect(setField('count: 3', 'count', 'four')).toBe('count: four')
  })
})

describe('in the editor', () => {
  let doc: OpenDoc
  afterEach(() => doc?.destroy())

  const text = '---\ntitle: Plan\ntags: [a, b]\n---\n\n# Body\n\nText.\n'

  test('the front matter is one block, not a rule and a heading', async () => {
    doc = await open(text)
    const first = doc.view.state.doc.firstChild!
    expect(first.type.name).toBe('frontmatter')
    expect(first.attrs.value).toBe('title: Plan\ntags: [a, b]')
    expect(doc.view.state.doc.child(1).type.name).toBe('heading')
    expect(doc.save()).toEqual({ text, changed: false })
  })

  test('edit the front matter panel: only the front matter changes', async () => {
    doc = await open(text)
    const first = doc.view.state.doc.firstChild!
    doc.view.dispatch(doc.view.state.tr.setNodeMarkup(0, undefined, { value: setField(first.attrs.value, 'title', 'New plan') }))
    expect(doc.save().text).toBe(text.replace('title: Plan', 'title: New plan'))
  })

  test('the panel shows a field for each simple value', async () => {
    doc = await open(text)
    const labels = [...doc.view.dom.querySelectorAll('.frontmatter label')].map((l) => l.textContent)
    expect(labels).toEqual(['title', 'tags'])
  })

  test('a field edit in the panel changes the document', async () => {
    doc = await open(text)
    const input = doc.view.dom.querySelector<HTMLInputElement>('.frontmatter input[data-key="title"]')!
    input.value = 'Typed'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(doc.save().text).toBe(text.replace('title: Plan', 'title: Typed'))
  })

  test('invalid YAML shows the error and keeps the text', async () => {
    const invalid = '---\ntitle: [unclosed\n---\n\nText.\n'
    doc = await open(invalid)
    expect(doc.view.dom.querySelector('.frontmatter-error')).not.toBeNull()
    expect(doc.view.dom.querySelector<HTMLTextAreaElement>('.frontmatter textarea')!.value).toBe('title: [unclosed')
    expect(doc.save()).toEqual({ text: invalid, changed: false })
  })

  test('complex YAML shows as raw YAML and does not change after a save', async () => {
    const complex = '---\nauthor:\n  name: A # main author\nbase: &b x\n---\n\nText.\n'
    doc = await open(complex)
    expect(doc.view.dom.querySelector('.frontmatter textarea')).not.toBeNull()
    expect(doc.save()).toEqual({ text: complex, changed: false })
  })

  // WebKit paints no selection that starts before the panel, so Cmd+A did not show a selection.
  const selectAll = () => doc.view.someProp('handleKeyDown', (f) => f(doc.view, new KeyboardEvent('keydown', { key: 'a', ctrlKey: true })))

  test('select all selects all blocks below the panel', async () => {
    doc = await open(text)
    selectAll()
    const { selection, doc: node } = doc.view.state
    expect(selection.from).toBe(node.firstChild!.nodeSize)
    expect(selection.to).toBe(node.content.size)
  })

  test('select all includes a divider at the start and the end of the body', async () => {
    const dividers = '---\ntitle: Plan\n---\n\n***\n\nText.\n\n***\n'
    doc = await open(dividers)
    selectAll()
    const { selection, doc: node } = doc.view.state
    expect(node.child(1).type.name).toBe('hr')
    expect(node.lastChild!.type.name).toBe('hr')
    expect(selection.content().content.childCount).toBe(3)
  })

  test('delete after select all keeps the front matter and an empty paragraph', async () => {
    doc = await open(text)
    selectAll()
    doc.view.dispatch(doc.view.state.tr.deleteSelection())
    const { selection, doc: node } = doc.view.state
    expect(node.childCount).toBe(2)
    expect(node.firstChild!.type.name).toBe('frontmatter')
    expect(node.lastChild!.type.name).toBe('paragraph')
    expect(selection.$head.parent.type.name).toBe('paragraph')
  })

  test('Enter after select all replaces the body', async () => {
    doc = await open(text)
    selectAll()
    doc.view.someProp('handleKeyDown', (f) => f(doc.view, new KeyboardEvent('keydown', { key: 'Enter' })))
    const node = doc.view.state.doc
    expect(node.firstChild!.type.name).toBe('frontmatter')
    expect(node.textBetween(node.firstChild!.nodeSize, node.content.size)).toBe('')
  })

  test('undo after a delete selects the body again, with its dividers', async () => {
    doc = await open('---\ntitle: Plan\n---\n\n***\n\nText.\n\n***\n')
    selectAll()
    doc.view.dispatch(doc.view.state.tr.deleteSelection())
    undo(doc.view.state, doc.view.dispatch)
    expect(doc.view.state.selection).toBeInstanceOf(BodySelection)
  })

  test('select all in a document with only front matter selects all', async () => {
    doc = await open('---\ntitle: Plan\n---\n')
    selectAll()
    expect(doc.view.state.selection).toBeInstanceOf(AllSelection)
  })
})
