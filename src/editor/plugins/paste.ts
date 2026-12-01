// Paste of markdown text. Text from a terminal, a chat or a .md file has no HTML on the
// clipboard, only plain text. Without this plugin, ProseMirror puts that text in as plain
// paragraphs, so a heading or a Mermaid block shows its markdown signs. This plugin reads the
// text as markdown, the same as a file that Marky opens. A paste with HTML keeps the HTML
// handling of ProseMirror, and a paste in a code block stays plain text.
import { parserCtx } from '@milkdown/kit/core'
import { Fragment, Slice } from '@milkdown/kit/prose/model'
import { Plugin } from '@milkdown/kit/prose/state'
import { $prose } from '@milkdown/kit/utils'

export const paste = $prose((ctx) => new Plugin({
  props: {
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
