import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { visit } from 'unist-util-visit'
import { isAppLink } from '../src/app-links.js'
import { applyReplacements, findReplacements } from '../src/markdown.js'

const { vectors } = JSON.parse(readFileSync(new URL('../node_modules/linkopen/vectors.json', import.meta.url), 'utf8'))
const appLinks = vectors.filter(v => !v.refused && isAppLink(v.url))

const NOTE = 'obsidian://open?vault=Notes&file=Inbox'
const NOTE_LINK = 'https://linkopen.app/s/1kAHDkPYC4KYM6PAHBJAdgIzADyA'
const SLACK_LINK = 'https://linkopen.app/1/slack%3A%2F%2Fopen'
const DRAFT = 'myapp://open?q=(draft)'
const DRAFT_LINK = vectors.find(v => v.url === DRAFT).auto

const convert = (source, options) => applyReplacements(source, findReplacements(source, options))
const linksIn = source => {
    const links = []
    visit(fromMarkdown(source), ['link', 'definition'], node => { links.push(node.url) })
    return links
}

describe('links', () => {
    it('has vectors to check', () => assert.ok(appLinks.length >= 30))
    for (const { url, auto, manual } of appLinks) {
        const destination = `<${url.replace(/[&\\]/g, '\\$&')}>`
        it(`makes the site's links for ${url}`, () => {
            assert.deepEqual(linksIn(convert(`a [x](${destination}) b`)), [auto])
            assert.deepEqual(linksIn(convert(`a [x](${destination}) b`, { auto: false })), [manual])
            if (!url.includes(' ')) {
                assert.deepEqual(linksIn(convert(`a [x](${url}) b`)), [auto])
                assert.deepEqual(linksIn(convert(`a <${url}> b`)), [auto])
                assert.deepEqual(linksIn(convert(`[x]: ${url}`)), [auto])
            }
        })
    }

    it('changes the address and nothing else', () => {
        assert.equal(convert(`*  See [**my**  note]( ${NOTE}  'Inbox' ),\n   ok\n`), `*  See [**my**  note]( ${NOTE_LINK}  'Inbox' ),\n   ok\n`)
        assert.equal(convert(`[a][Ref]\n\n[Ref]:   ${NOTE}  "Inbox"\n`), `[a][Ref]\n\n[Ref]:   ${NOTE_LINK}  "Inbox"\n`)
        assert.equal(convert(`[a](<${NOTE}>)`), `[a](<${NOTE_LINK}>)`)
    })

    it('puts a link with brackets in <>', () => {
        assert.ok(DRAFT_LINK.includes('('))
        assert.equal(convert(`[a](${DRAFT})`), `[a](<${DRAFT_LINK}>)`)
        assert.equal(convert(`[a](<${DRAFT}>)`), `[a](<${DRAFT_LINK}>)`)
    })

    it('makes <slack://open> a link with that text', () => {
        assert.equal(convert('Go to <slack://open>.'), `Go to [slack://open](${SLACK_LINK}).`)
        const url = 'myapp://a_b/_c_/*d*&amp;e'
        const [paragraph] = fromMarkdown(convert(`<${url}>`)).children
        assert.deepEqual(paragraph.children.map(node => [node.type, node.children[0].value]), [['link', url]])
        assert.ok(convert(`<${NOTE}>`).startsWith(`[${NOTE}](`))
    })

    it('reads entities and escapes', () => {
        assert.equal(convert('[a](obsidian://open?vault=Notes&amp;file=Inbox)'), `[a](${NOTE_LINK})`)
        assert.equal(convert('[a](obsidian://open\\?vault=Notes&file=Inbox)'), `[a](${NOTE_LINK})`)
    })

    it('finds links in quotes, lists, tables, footnotes and after tabs', () => {
        const source = `> 1. [a](slack://open)\n>    - [b](slack://open)\n\n-\t[c](slack://open)\n\n\t[d](slack://open)\n\n| a | b |\n|---|---|\n| é🔗 | [e](slack://open) |\n\n[^1]: \t[f](slack://open)\n`
        assert.equal(convert(source), source.replaceAll('slack://open', SLACK_LINK))
    })

    it('keeps line ends and the byte order mark', () => {
        assert.equal(convert('\uFEFFa\r\n[b](slack://open)\r\n'), `\uFEFFa\r\n[b](${SLACK_LINK})\r\n`)
    })

    it('leaves the rest', () => {
        const source = [
            '---', `url: ${NOTE}`, '---', '',
            `[a](https://example.com) ![b](slack://open) \`[c](slack://open)\` [d](mailto:d@example.com) [e](${NOTE_LINK})`, '',
            '```md', '[f](slack://open)', NOTE, '```', '',
            '    [g](slack://open)', '',
            `<!-- ${NOTE} -->`, '', `<a href="${NOTE}">h</a>`, '',
        ].join('\n')
        assert.equal(convert(source, { bare: true }), source)
    })
})

describe('bare links', () => {
    it('stay unless bare is on', () => {
        assert.equal(convert(`Open ${NOTE}.`), `Open ${NOTE}.`)
        assert.equal(convert(`Open ${NOTE}.`, { bare: true }), `Open [${NOTE}](${NOTE_LINK}).`)
    })

    it('are found on every line of a paragraph and in a footnote', () => {
        assert.equal(convert('> a slack://open\n> (slack://open) b\n\n[^1]: slack://open', { bare: true }),
            `> a [slack://open](${SLACK_LINK})\n> ([slack://open](${SLACK_LINK})) b\n\n[^1]: [slack://open](${SLACK_LINK})`)
    })

    it('stay inside a link', () => {
        const source = '[slack://open](https://example.com) [slack://open][r]\n\n[r]: https://example.com'
        assert.equal(convert(source, { bare: true }), source)
    })

    it('read entities', () => {
        assert.equal(convert('obsidian://open?vault=Notes&amp;file=Inbox', { bare: true }), `[obsidian://open?vault=Notes&amp;file=Inbox](${NOTE_LINK})`)
    })
})

describe('MDX', () => {
    const source = `import A from './a.js'\n\n<Note>\n  [a](slack://open)\n</Note>\n\n{/* [b](slack://open) */}\n\n<A href="slack://open" x={"slack://open"} /> slack://open\n`

    it('finds links in JSX and leaves attributes and expressions', () => {
        assert.equal(convert(source, { mdx: true, bare: true }),
            source.replace('[a](slack://open)', `[a](${SLACK_LINK})`).replace('/> slack://open', `/> [slack://open](${SLACK_LINK})`))
    })

    it('throws when it is not valid MDX', () => {
        assert.throws(() => findReplacements('<slack://open>', { mdx: true }))
    })
})
