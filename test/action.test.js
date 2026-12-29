// Runs the built action, dist/index.js, as the runner does, against a stand-in
// for GitHub's API
import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SLACK_LINK = 'https://linkopen.app/1/slack%3A%2F%2Fopen'
const action = readFileSync(new URL('../action.yml', import.meta.url), 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'linkopen-action-'))

let files, comments, reviews, commits, tokens, denyComments, graphqlErrors
const server = createServer(async (request, response) => {
    const body = await new Response(request).text()
    const { pathname, searchParams } = new URL(request.url, 'http://x')
    const send = (status, json) => response.writeHead(status).end(JSON.stringify(json))
    const page = list => list.slice((searchParams.get('page') - 1) * 100, searchParams.get('page') * 100)
    tokens.add(request.headers.authorization)

    if (pathname === '/repos/o/r/pulls/7/files') return send(200, page(files))
    if (pathname === '/repos/o/r/pulls/7/comments') return send(200, page(comments))
    if (pathname.startsWith('/repos/o/r/git/blobs/')) {
        const { source } = files.find(({ sha }) => pathname.endsWith(`/${sha}`))
        return send(200, { content: Buffer.from(source).toString('base64').replace(/.{60}/g, '$&\n'), encoding: 'base64' })
    }
    if (pathname === '/repos/o/r/pulls/7/reviews' && request.method === 'POST') {
        if (denyComments) return send(403, { message: 'Resource not accessible by integration' })
        reviews.push(JSON.parse(body))
        return send(200, {})
    }
    if (pathname === '/graphql') {
        if (graphqlErrors) return send(200, { data: null, errors: graphqlErrors })
        commits.push(JSON.parse(body).variables.input)
        return send(200, { data: { createCommitOnBranch: { commit: { url: 'https://github.com/o/r/commit/1' } } } })
    }
    send(404, { message: 'Not Found' })
})

const added = (filename, source, more) => ({
    filename, source, sha: `sha${filename.length}${source.length}`, status: 'added', changes: 1,
    patch: `@@ -0,0 +1,999 @@\n${source.split('\n').map(line => `+${line}`).join('\n')}`, ...more,
})

function run({ inputs = {}, event = 'pull_request', fork = false } = {}) {
    const paths = { GITHUB_EVENT_PATH: join(dir, 'event.json'), GITHUB_OUTPUT: join(dir, 'output') }
    writeFileSync(paths.GITHUB_OUTPUT, '')
    writeFileSync(paths.GITHUB_EVENT_PATH, JSON.stringify({ pull_request: {
        number: 7,
        head: { sha: 'headsha', ref: 'docs', repo: { full_name: fork ? 'someone/r' : 'o/r' } },
        base: { repo: { full_name: 'o/r' } },
    } }))
    // The runner sets every input, with the defaults from action.yml
    const defaults = Object.fromEntries(['mode', 'auto', 'bare'].map(name =>
        [name, action.match(new RegExp(`\\n  ${name}:[^]*?default: '?(\\w+)`))[1]]))
    const env = Object.fromEntries(Object.entries({ ...defaults, token: 'secret', ...inputs }).map(([name, value]) => [`INPUT_${name.toUpperCase()}`, value]))
    const api = `http://127.0.0.1:${server.address().port}`
    return new Promise(resolve => execFile(process.execPath, [new URL('../dist/index.js', import.meta.url).pathname], {
        env: { ...paths, ...env, GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: event, GITHUB_API_URL: api, GITHUB_GRAPHQL_URL: `${api}/graphql` },
    }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr, output: readFileSync(paths.GITHUB_OUTPUT, 'utf8') })))
}

before(() => new Promise(resolve => server.listen(0, '127.0.0.1', resolve)))
after(() => {
    server.close()
    rmSync(dir, { recursive: true })
})
beforeEach(() => {
    [files, comments, reviews, commits] = [[], [], [], []]
    tokens = new Set()
    denyComments = false
    graphqlErrors = null
})

describe('suggest', () => {
    it('reviews the pull request with one suggestion per line', async () => {
        files = [
            added('README.md', '# Hi\n[a](slack://open) [b](slack://open)\nslack://open'),
            added('docs/x.mdx', '<B>\n[c](slack://open)\n</B>'),
            added('a.js', '// [d](slack://open)'),
            added('gone.md', '[e](slack://open)', { status: 'removed' }),
        ]
        const { code, output, stderr } = await run()
        assert.equal(stderr, '')
        assert.equal(code, 0)
        assert.equal(output, 'found=3\n')
        assert.deepEqual([...tokens], ['Bearer secret'])
        assert.equal(reviews.length, 1)
        const [{ commit_id, event, comments }] = reviews
        assert.deepEqual([commit_id, event], ['headsha', 'COMMENT'])
        assert.deepEqual(comments.map(({ path, line }) => [path, line]), [['README.md', 2], ['docs/x.mdx', 2]])
        assert.ok(comments[0].body.includes(`\n[a](${SLACK_LINK}) [b](${SLACK_LINK})\n`))
    })

    it('says nothing twice', async () => {
        files = [added('a.md', '[a](slack://open)')]
        await run()
        comments = reviews[0].comments
        files = [added('a.md', 'New line\n[a](slack://open)\n[b](slack://open)')]
        await run()
        assert.deepEqual(reviews[1].comments.map(({ line }) => line), [3])
        comments.push(...reviews[1].comments)
        await run()
        assert.equal(reviews.length, 2)
    })

    it('takes auto and bare', async () => {
        files = [added('a.md', 'slack://open')]
        await run({ inputs: { auto: 'false', bare: 'true' } })
        assert.ok(reviews[0].comments[0].body.includes('[slack://open](https://linkopen.app/0/slack%3A%2F%2Fopen)'))
    })

    it('reads more than one page of files', async () => {
        files = Array.from({ length: 130 }, (_, i) => added(`${'x'.repeat(i)}.md`, '[a](slack://open)'))
        assert.equal((await run()).output, 'found=130\n')
    })

    it('does nothing when there are no app links', async () => {
        files = [added('a.md', '[a](https://example.com)'), { filename: 'renamed.md', status: 'renamed', changes: 0, sha: 'x' }]
        const { code, output, stdout } = await run()
        assert.deepEqual([code, output, reviews.length], [0, 'found=0\n', 0])
        assert.ok(!stdout.includes('::'))
    })

    it('leaves annotations when the token can’t comment, as on a fork', async () => {
        denyComments = true
        files = [added('a,b:%\n::error::x.md', '\n[a](slack://open)')]
        const { code, output, stdout } = await run({ fork: true })
        assert.deepEqual([code, output], [0, 'found=1\n'])
        const commands = stdout.split('\n').filter(line => line.startsWith('::'))
        assert.equal(commands.length, 1)
        assert.ok(commands[0].startsWith('::notice file=a%2Cb%3A%25%0A%3A%3Aerror%3A%3Ax.md,line=2::'))
        assert.ok(commands[0].endsWith(SLACK_LINK.replaceAll('%', '%25')))
    })

    it('goes on after a file it can’t read', async () => {
        files = [
            added('bad.mdx', '<slack://open>'),
            added('latin1.md', Buffer.from([0xe9]).toString('latin1')),
            added('big.md', 'x', { patch: undefined }),
            added('good.md', '[a](slack://open)'),
        ]
        files[1].source = Buffer.from([0xe9])
        const { code, stdout } = await run()
        assert.equal(code, 0)
        assert.deepEqual(stdout.match(/::notice file=[^:]*/g), ['::notice file=bad.mdx', '::notice file=latin1.md', '::notice file=big.md'])
        assert.deepEqual(reviews[0].comments.map(({ path }) => path), ['good.md'])
    })
})

describe('commit', () => {
    const inputs = { mode: 'commit' }

    it('commits the changed files on the branch', async () => {
        files = [added('a.md', '\uFEFFé\r\n[a](slack://open)\r\n'), added('b.md', 'nothing')]
        const { code, stdout } = await run({ inputs })
        assert.equal(code, 0)
        assert.ok(stdout.includes('https://github.com/o/r/commit/1'))
        const [{ branch, expectedHeadOid, fileChanges, message }] = commits
        assert.deepEqual(branch, { repositoryNameWithOwner: 'o/r', branchName: 'docs' })
        assert.equal(expectedHeadOid, 'headsha')
        assert.equal(message.headline, 'Use a LinkOpen link for an app link')
        assert.deepEqual(fileChanges.additions.map(({ path, contents }) => [path, Buffer.from(contents, 'base64').toString()]),
            [['a.md', `\uFEFFé\r\n[a](${SLACK_LINK})\r\n`]])
        assert.equal(reviews.length, 0)
    })

    it('leaves lines the pull request didn’t change', async () => {
        files = [added('a.md', '[a](slack://open)\n[b](slack://open)', { patch: '@@ -1 +1,2 @@\n [a](slack://open)\n+[b](slack://open)' })]
        await run({ inputs })
        assert.equal(Buffer.from(commits[0].fileChanges.additions[0].contents, 'base64').toString(), `[a](slack://open)\n[b](${SLACK_LINK})`)
    })

    it('suggests on a pull request from a fork', async () => {
        files = [added('a.md', '[a](slack://open)')]
        await run({ inputs, fork: true })
        assert.deepEqual([commits.length, reviews.length], [0, 1])
    })

    it('leaves a branch that moved on, and fails without the permission', async () => {
        files = [added('a.md', '[a](slack://open)')]
        graphqlErrors = [{ type: 'STALE_DATA', message: 'Expected branch to point to "x"' }]
        assert.equal((await run({ inputs })).code, 0)
        graphqlErrors = [{ type: 'FORBIDDEN', message: 'Resource not accessible by integration' }]
        const { code, stdout } = await run({ inputs })
        assert.equal(code, 1)
        assert.ok(stdout.includes('::error::Resource not accessible by integration'))
    })
})

describe('setup', () => {
    it('refuses other events and unknown inputs', async () => {
        for (const options of [{ event: 'pull_request_target' }, { event: 'push' }, { inputs: { mode: 'fix' } }, { inputs: { bare: 'yes' } }]) {
            const { code, stdout } = await run(options)
            assert.equal(code, 1)
            assert.match(stdout, /^::error::/)
            assert.equal(tokens.size, 0)
        }
    })
})
