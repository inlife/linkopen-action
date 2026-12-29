import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addedLines, findChanges, reviewComments } from '../src/pull-request.js'

const SLACK_LINK = 'https://linkopen.app/1/slack%3A%2F%2Fopen'

describe('addedLines', () => {
    it('counts the lines of the new file', () => {
        const patch = '@@ -1,3 +1,4 @@ # Title\n a\n-b\n+B\n+C\n d\n@@ -10 +11,2 @@\n+++ x\n k\n\\ No newline at end of file'
        assert.deepEqual([...addedLines(patch)], [2, 3, 11])
    })
})

describe('findChanges', () => {
    it('keeps the links on lines the pull request adds', () => {
        const source = '[a](slack://open)\n\n[b](slack://open) [c](slack://open)\n[d](slack://open)\n'
        const patch = '@@ -1,2 +1,4 @@\n [a](slack://open)\n \n+[b](slack://open) [c](slack://open)\n+[d](slack://open)'
        assert.deepEqual(findChanges(source, patch).map(({ line }) => line), [3, 3, 4])
    })
})

describe('reviewComments', () => {
    const comments = source => reviewComments('a.md', source, findChanges(source, `@@ -0,0 +1,9 @@\n${source.split('\n').map(line => `+${line}`).join('\n')}`))
    const block = body => body.slice(body.indexOf('\n\n') + 2)

    it('suggests the whole line, once', () => {
        const found = comments('# Title\r\nSee [a](slack://open) and [b](slack://open).\r\nEnd')
        assert.deepEqual(found.map(({ path, line, side }) => ({ path, line, side })), [{ path: 'a.md', line: 2, side: 'RIGHT' }])
        assert.equal(block(found[0].body), `\`\`\`suggestion\nSee [a](${SLACK_LINK}) and [b](${SLACK_LINK}).\n\`\`\``)
    })

    it('handles the first and the last line', () => {
        assert.deepEqual(comments('[a](slack://open)\n[b](slack://open)').map(({ body }) => block(body).split('\n')[1]), [`[a](${SLACK_LINK})`, `[b](${SLACK_LINK})`])
    })

    it('fences the line so that it can’t end the block', () => {
        const line = '[a](slack://open) ```` x ````'
        assert.equal(block(comments(line)[0].body), `\`\`\`\`\`suggestion\n${line.replace('slack://open', SLACK_LINK)}\n\`\`\`\`\``)
    })
})
