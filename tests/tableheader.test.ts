// @vitest-environment happy-dom
// The header row of a table stays below the tab bar while the window scrolls past the table.
import { afterEach, expect, test } from 'vitest'
import { headerShift } from '../src/editor/plugins/tableheader'
import { open, type OpenDoc } from './helpers'

let doc: OpenDoc
afterEach(() => doc?.destroy())

// A table of 300px with a header row of 30px, and a tab bar that ends at 40px.
test('the header row stays in place while the table is below the tab bar', () => {
  expect(headerShift(100, 300, 30, 40)).toBe(0)
  expect(headerShift(40, 300, 30, 40)).toBe(0)
})

test('the header row moves down to the tab bar while the table goes under it', () => {
  expect(headerShift(-60, 300, 30, 40)).toBe(100)
})

test('the header row does not go below the bottom of the table', () => {
  expect(headerShift(-500, 300, 30, 40)).toBe(270)
})

test('the editor does not read the moved header row as a change of the document', async () => {
  doc = await open('| A | B |\n|---|---|\n| one | two |\n')
  const before = doc.view.state.doc
  const row = doc.view.dom.querySelector<HTMLElement>('tr[data-is-header]')!
  row.style.transform = 'translateY(100px)'
  // The mutation observer of the editor runs after the change.
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(doc.view.state.doc).toBe(before)
  expect(doc.view.dom.querySelector('tr[data-is-header]')).toBe(row)
  expect(doc.save().changed).toBe(false)
})
