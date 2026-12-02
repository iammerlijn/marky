// Paste of markdown text. Text from a terminal, a chat or a .md file has no HTML on the
// clipboard, only plain text. Without this plugin, ProseMirror puts that text in as plain
// paragraphs, so a heading or a Mermaid block shows its markdown signs. This plugin reads the
// text as markdown, the same as a file that Marky opens. A paste with HTML keeps the HTML
// handling of ProseMirror, and a paste in a code block stays plain text. In a paste with HTML,
// a bare URL becomes a link, the same as in pasted markdown text.
import { parserCtx } from '@milkdown/kit/core'
import { Fragment, type Node, type Schema, Slice } from '@milkdown/kit/prose/model'
import { Plugin } from '@milkdown/kit/prose/state'
import { $prose } from '@milkdown/kit/utils'

// A web URL, without the punctuation after it. A ')' at the end stays only when it closes a '('
// in the URL, as in https://en.wikipedia.org/wiki/Foo_(bar).
const URL_PATTERN = /https?:\/\/[^\s<>]+/g

function trimUrl(url: string): string {
  for (;;) {
    const last = url.at(-1)!
    const open = url.split('(').length, close = url.split(')').length
    if ('.,:;!?\'"'.includes(last) || (last === ')' && close > open)) url = url.slice(0, -1)
    else return url
  }
}

// The text with a link mark on each bare URL. Text that is a link or code stays the same.
function linkText(node: Node, schema: Schema): Node[] {
  const link = schema.marks.link
  if (node.marks.some((mark) => mark.type === link || mark.type.spec.code)) return [node]
  const text = node.text!
  const parts: Node[] = []
  let at = 0
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = trimUrl(match[0])
    if (match.index > at) parts.push(node.cut(at, match.index))
    parts.push(schema.text(url, link.create({ href: url }).addToSet(node.marks)))
    at = match.index + url.length
  }
  if (at === 0) return [node]
  if (at < text.length) parts.push(node.cut(at))
  return parts
}

function linkify(fragment: Fragment, schema: Schema): Fragment {
  const nodes: Node[] = []
  fragment.forEach((node) => {
    if (node.isText) nodes.push(...linkText(node, schema))
    else nodes.push(node.type.spec.code ? node : node.copy(linkify(node.content, schema)))
  })
  return Fragment.from(nodes)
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
