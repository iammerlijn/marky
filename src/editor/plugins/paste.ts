// Paste of markdown text. Text from a terminal, a chat or a .md file has no HTML on the
// clipboard, only plain text. Without this plugin, ProseMirror puts that text in as plain
// paragraphs, so a heading or a Mermaid block shows its markdown signs. This plugin reads the
// text as markdown, the same as a file that Marky opens. A paste with HTML keeps the HTML
// handling of ProseMirror, and a paste in a code block stays plain text. In a paste with HTML,
// a bare URL becomes a link, the same as in pasted markdown text.
import { parserCtx } from '@milkdown/kit/core'
import { Fragment, type MarkType, type Node, type Schema, Slice } from '@milkdown/kit/prose/model'
import { Plugin } from '@milkdown/kit/prose/state'
import { $prose } from '@milkdown/kit/utils'

// A web URL, without the punctuation after it. A ')' or ']' at the end stays only when it closes
// a '(' or '[' in the URL, as in https://en.wikipedia.org/wiki/Foo_(bar).
const URL_PATTERN = /https?:\/\/[^\s<>]+/gi
const PAIRS: Record<string, string> = { ')': '(', ']': '[' }

function urlLength(url: string): number {
  const count = (char: string) => url.split(char).length - 1
  const extra: Record<string, number> = {}
  for (const close in PAIRS) extra[close] = count(close) - count(PAIRS[close])
  let end = url.length
  for (;;) {
    const last = url[end - 1]
    if ('.,:;!?\'"'.includes(last)) end--
    else if (extra[last] > 0) { extra[last]--; end-- }
    else return end
  }
}

// A link mark on each bare URL in a run of text nodes. A URL can go across nodes with different
// marks, for example https://example.com/<strong>docs</strong>: each part keeps its marks.
function linkRun(run: Node[], link: MarkType): Node[] {
  const text = run.map((node) => node.text).join('')
  const urls = [...text.matchAll(URL_PATTERN)].map((match) => {
    const to = match.index + urlLength(match[0])
    return { from: match.index, to, href: text.slice(match.index, to) }
  })
  if (urls.length === 0) return run
  // The URL boundaries are in order, so one walk over them serves all nodes.
  const bounds = urls.flatMap((url) => [url.from, url.to])
  const parts: Node[] = []
  let start = 0, bound = 0, next = 0
  for (const node of run) {
    const end = start + node.text!.length
    while (bound < bounds.length && bounds[bound] <= start) bound++
    const cuts = [start]
    while (bound < bounds.length && bounds[bound] < end) cuts.push(bounds[bound++])
    cuts.push(end)
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i], cuts[i + 1]]
      if (from === to) continue
      const part = node.cut(from - start, to - start)
      while (next < urls.length && urls[next].to <= from) next++
      const url = urls[next]
      parts.push(url && url.from <= from ? part.mark(link.create({ href: url.href }).addToSet(part.marks)) : part)
    }
    start = end
  }
  return parts
}

// Inline nodes with links on bare URLs. Text that is a link or code stays the same, and it
// ends a run, the same as a node that is not text.
function linkInline(nodes: Node[], schema: Schema): Node[] {
  const link = schema.marks.link
  const result: Node[] = []
  let run: Node[] = []
  for (const node of nodes) {
    if (node.isText && !node.marks.some((mark) => mark.type === link || mark.type.spec.code)) run.push(node)
    else { result.push(...linkRun(run, link), node); run = [] }
  }
  return result.concat(linkRun(run, link))
}

function linkify(fragment: Fragment, schema: Schema): Fragment {
  const nodes: Node[] = []
  fragment.forEach((node) => nodes.push(node))
  if (nodes[0]?.isInline) return Fragment.from(linkInline(nodes, schema))
  return Fragment.from(nodes.map((node) => node.type.spec.code ? node : node.copy(linkify(node.content, schema))))
}

export const paste = $prose((ctx) => new Plugin({
  props: {
    transformPasted: (slice, view) => {
      if (view.state.selection.$from.parent.type.spec.code) return slice
      return new Slice(linkify(slice.content, view.state.schema), slice.openStart, slice.openEnd)
    },
    handlePaste: (view, event) => {
      const data = event.clipboardData
      const text = data?.getData('text/plain') ?? ''
      if (!text || data!.getData('text/html') || view.state.selection.$from.parent.type.spec.code) return false
      const doc = ctx.get(parserCtx)(text)
      if (!doc || typeof doc === 'string' || doc.childCount === 0) return false
      // An open slice, the same as a paste of HTML: one paragraph goes into the paragraph at the cursor.
      let content = doc.content
      const only = doc.firstChild!
      if (doc.childCount === 1 && only.type.name === 'paragraph') {
        // The parser removes spaces at the start and end of a paragraph. Inside a sentence, they
        // separate the pasted words from the words around them, so they go back.
        const schema = view.state.schema
        const [lead, trail] = [/^[ \t]*/, /[ \t]*$/].map((edge) => text.match(edge)![0])
        const inline = Fragment.from(lead ? schema.text(lead) : []).append(only.content)
          .append(Fragment.from(trail ? schema.text(trail) : []))
        content = Fragment.from(only.copy(inline))
      }
      view.dispatch(view.state.tr.replaceSelection(Slice.maxOpen(content)).scrollIntoView())
      return true
    },
  },
}))
