// Paste of markdown text. Text from a terminal, a chat or a .md file has no HTML on the
// clipboard, only plain text. Without this plugin, ProseMirror puts that text in as plain
// paragraphs, so a heading or a Mermaid block shows its markdown signs. This plugin reads the
// text as markdown, the same as a file that Marky opens. A paste with HTML keeps the HTML
// handling of ProseMirror, and a paste in a code block stays plain text.
import { parserCtx } from '@milkdown/kit/core'
import { Slice } from '@milkdown/kit/prose/model'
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
      view.dispatch(view.state.tr.replaceSelection(Slice.maxOpen(doc.content)).scrollIntoView())
      return true
    },
  },
}))
