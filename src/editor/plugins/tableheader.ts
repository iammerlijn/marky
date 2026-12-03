// The header row of a table stays below the tab bar while the window scrolls past the table.
// position: sticky cannot do this: a wide table scrolls sideways (styles/tables.css), so the table is
// the scroll container of its rows, not the window. So the header row moves down with a
// transform. The transform does not change the layout, so the columns stay aligned and the row
// scrolls sideways with the table. The node view tells ProseMirror to ignore the change of the
// style attribute: without it, each scroll is a DOM change for ProseMirror to read.
import type { Node } from '@milkdown/kit/prose/model'
import { Plugin } from '@milkdown/kit/prose/state'
import type { EditorView, NodeView, ViewMutationRecord } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'

// How far the header row moves down: to `limit` (the bottom of the tab bar), but not below the
// bottom of the table.
export function headerShift(tableTop: number, tableHeight: number, rowHeight: number, limit: number): number {
  return Math.max(0, Math.min(limit - tableTop, tableHeight - rowHeight))
}

// The space that the pinned header row and the pinned first column (setting) cover over the
// cell of the cursor. When the editor scrolls to the cursor, it keeps the cursor clear of it
// (scrollThreshold and scrollMargin in src/app/main.ts). A pinned cell covers nothing of itself.
export function pinnedCover(view: EditorView): { top: number; left: number } {
  const { node } = view.domAtPos(view.state.selection.head)
  const cell = (node instanceof Element ? node : node.parentElement)?.closest('td, th')
  if (!cell || !view.dom.contains(cell)) return { top: 0, left: 0 }
  const header = cell.closest('table')?.querySelector<HTMLElement>('tr[data-is-header]')
  const first = cell.parentElement!.firstElementChild as HTMLElement
  const pinColumn = document.documentElement.classList.contains('pin-first-column')
  return {
    top: cell.tagName === 'TD' && header ? header.offsetHeight : 0,
    left: pinColumn && first !== cell ? first.offsetWidth : 0,
  }
}

// The header rows of all editors in the window: the window scrolls, not an editor.
const rows = new Set<HTMLTableRowElement>()
let frame = 0

function place() {
  frame = 0
  const limit = Math.max(0, document.getElementById('chrome')?.getBoundingClientRect().bottom ?? 0)
  // All reads first, then all writes: one layout for all tables.
  const shifts = [...rows].map((row) => {
    const table = row.closest('table')
    return table ? headerShift(table.getBoundingClientRect().top, table.clientHeight, row.offsetHeight, limit) : 0
  })
  ;[...rows].forEach((row, index) => {
    const transform = shifts[index] ? `translateY(${shifts[index]}px)` : ''
    if (row.style.transform !== transform) row.style.transform = transform
  })
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(place)
}

class HeaderRowView implements NodeView {
  dom = document.createElement('tr')
  contentDOM = this.dom

  constructor(private node: Node) {
    this.dom.dataset.isHeader = 'true'
    rows.add(this.dom)
  }

  update(node: Node) {
    if (node.type !== this.node.type) return false
    this.node = node
    return true
  }

  ignoreMutation(mutation: ViewMutationRecord) {
    return mutation.type === 'attributes' && mutation.target === this.dom && mutation.attributeName === 'style'
  }

  destroy() {
    rows.delete(this.dom)
  }
}

// The window listeners stay while one editor or more exists.
let editors = 0

export const tableHeader = $prose(
  () =>
    new Plugin({
      props: { nodeViews: { table_header_row: (node) => new HeaderRowView(node) } },
      view(view) {
        if (editors++ === 0) {
          addEventListener('scroll', schedule, { passive: true })
          addEventListener('resize', schedule)
        }
        // A change of height above a table, for example an image that loads, moves the table.
        const resized = new ResizeObserver(schedule)
        resized.observe(view.dom)
        schedule()
        return {
          update: schedule,
          destroy() {
            resized.disconnect()
            if (--editors === 0) {
              removeEventListener('scroll', schedule)
              removeEventListener('resize', schedule)
            }
          },
        }
      },
    }),
)
