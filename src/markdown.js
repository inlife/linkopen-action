// Finds the app links in a Markdown source and what to put in their place.
// It changes the source text and not a syntax tree, so nothing else in the
// file moves.

import { makeLink } from 'linkopen'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { frontmatterFromMarkdown } from 'mdast-util-frontmatter'
import { gfmFootnoteFromMarkdown } from 'mdast-util-gfm-footnote'
import { mdxFromMarkdown } from 'mdast-util-mdx'
import { frontmatter } from 'micromark-extension-frontmatter'
import { gfmFootnote } from 'micromark-extension-gfm-footnote'
import { mdxjs } from 'micromark-extension-mdxjs'
import { decodeString } from 'micromark-util-decode-string'
import { SKIP, visit } from 'unist-util-visit'
import { findAppLinks, isAppLink } from './app-links.js'

// The tree has a link's address but not where it is in the source, so this
// notes it on the node
function noteAddress(token) {
    this.stack.at(-1).address = { start: token.start.offset, end: token.end.offset }
    this.buffer()
}
const addresses = { enter: { resourceDestinationString: noteAddress, definitionDestinationString: noteAddress } }

function parse(source, mdx) {
    const extensions = [frontmatter(['yaml', 'toml']), gfmFootnote()]
    const mdastExtensions = [frontmatterFromMarkdown(['yaml', 'toml']), gfmFootnoteFromMarkdown(), addresses]
    if (mdx) {
        extensions.push(mdxjs())
        mdastExtensions.push(mdxFromMarkdown())
    }
    return fromMarkdown(source, { extensions, mdastExtensions })
}

// An address with brackets has to be in <> between the brackets of a link
const inBrackets = link => /[()]/.test(link) ? `<${link}>` : link
// What would mean something else in the text of a link than in <>. A _ between
// letters and an & that starts no entity mean nothing.
const SPECIAL = /[\\`*~[\]|]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|&(?=#?\w+;)/gu
const escaped = text => text.replace(SPECIAL, '\\$&')

// Returns [{ start, end, link, text }]: put text in place of source.slice(start, end).
// Throws when an .mdx file isn't valid MDX.
export function findReplacements(source, { auto = true, bare = false, mdx = false } = {}) {
    // The parser doesn't count a byte order mark
    const offset = source.startsWith('\uFEFF') ? 1 : 0
    const text = source.slice(offset)
    const found = []
    const replace = (start, end, link, by) => found.push({ start: start + offset, end: end + offset, link, text: by })
    const toLink = url => makeLink(url, { auto })

    visit(parse(text, mdx), node => {
        if ((node.type === 'link' || node.type === 'definition') && isAppLink(node.url)) {
            const link = toLink(node.url)
            const { address } = node
            if (address) {
                const { start, end } = address
                replace(start, end, link, text[start - 1] === '<' ? link : inBrackets(link))
            } else {
                // <slack://open>
                replace(node.position.start.offset, node.position.end.offset, link, `[${escaped(node.url)}](${inBrackets(link)})`)
            }
        }
        // A link's own text stays: there are no links inside links
        if (node.type === 'link' || node.type === 'linkReference') return SKIP

        if (bare && node.type === 'text') {
            const start = node.position.start.offset
            for (const { url, ...at } of findAppLinks(text.slice(start, node.position.end.offset))) {
                const link = toLink(decodeString(url))
                replace(start + at.start, start + at.end, link, `[${url}](${inBrackets(link)})`)
            }
        }
    })
    return found
}

export function applyReplacements(source, replacements) {
    let result = ''
    let end = 0
    for (const replacement of replacements) {
        result += source.slice(end, replacement.start) + replacement.text
        end = replacement.end
    }
    return result + source.slice(end)
}
