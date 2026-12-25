// A note's markdown as HTML for its detail page. Most notes carry text a crawler copied from a registry, so it is
// not trusted: HTML in a note prints as text, and a link opens a web, mail or on-site address or is not a link.
import { Marked } from "marked";

const SAFE_LINK = /^(?:https?:\/\/|mailto:|[/#])/i;

const note = new Marked({
  gfm: true,
  breaks: false,
  tokenizer: {
    // No HTML token at either level: the text then goes through marked's own escaping.
    html: () => undefined,
    tag(src) {
      const comment = /^<!--[\s\S]*?-->/.exec(src);
      return comment
        ? { type: "text", raw: comment[0], text: "", inLink: false, inRawBlock: false, block: false }
        : undefined;
    },
  },
  renderer: {
    link({ href, tokens }) {
      return SAFE_LINK.test(href) ? false : this.parser.parseInline(tokens);
    },
  },
});

export function noteHtml(md: string): string {
  return note.parse(md, { async: false }) as string;
}
