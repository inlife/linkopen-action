// Reads a pull request's changed Markdown through the API and suggests or
// commits LinkOpen links. Everything in the pull request is untrusted: it's
// read as text, and never checked out, run or put in a shell command.

import { readFileSync } from 'node:fs'
import { annotate, github, input, setOutput } from './github.js'
import { applyReplacements } from './markdown.js'
import { findChanges, reviewComments } from './pull-request.js'

const MARKDOWN = /\.(md|mdx|markdown)$/i

const COMMIT = `mutation ($input: CreateCommitOnBranchInput!) {
    createCommitOnBranch(input: $input) { commit { url } }
}`

async function main() {
    const mode = input('mode', ['suggest', 'commit'])
    const options = { auto: input('auto', ['true', 'false']) === 'true', bare: input('bare', ['true', 'false']) === 'true' }
    if (process.env.GITHUB_EVENT_NAME !== 'pull_request') {
        throw new Error(`This action runs on pull_request, not on ${process.env.GITHUB_EVENT_NAME}`)
    }
    const { pull_request: pull } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
    const api = github(input('token'))
    const repo = `/repos/${process.env.GITHUB_REPOSITORY}`

    const files = []
    for (const file of await api.getAll(`${repo}/pulls/${pull.number}/files`)) {
        if (!MARKDOWN.test(file.filename) || file.status === 'removed') continue
        const changes = await readChanges(api, repo, file, options)
        if (changes?.replacements.length) files.push(changes)
    }

    const found = files.reduce((sum, { replacements }) => sum + replacements.length, 0)
    setOutput('found', found)
    console.log(`App links in the changed Markdown: ${found}`)
    if (found === 0) return

    if (mode === 'commit' && pull.head.repo?.full_name === pull.base.repo.full_name) await commit(api, pull, files, found)
    else await suggest(api, repo, pull, files)
}

async function readChanges(api, repo, file, options) {
    const path = file.filename
    if (!file.patch) {
        // Renamed without changes, or too large a change for GitHub to show
        if (file.changes) annotate('notice', 'Not checked for app links: the change is too large', { path })
        return null
    }
    const { content } = await api.get(`${repo}/git/blobs/${file.sha}`)
    try {
        const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.from(content, 'base64'))
        return { path, source, replacements: findChanges(source, file.patch, { ...options, mdx: /x$/i.test(path) }) }
    } catch (error) {
        annotate('notice', `Not checked for app links: ${error.message}`, { path })
        return null
    }
}

async function suggest(api, repo, pull, files) {
    const comments = files.flatMap(({ path, source, replacements }) => reviewComments(path, source, replacements))
    try {
        // A push runs the action again, so leave out what an earlier run said
        const key = ({ path, body }) => `${path}\n${body}`
        const said = new Set((await api.getAll(`${repo}/pulls/${pull.number}/comments`)).map(key))
        const fresh = comments.filter(comment => !said.has(key(comment)))
        if (fresh.length === 0) return console.log('An earlier run already suggested them')

        await api.post(`${repo}/pulls/${pull.number}/reviews`, {
            commit_id: pull.head.sha,
            event: 'COMMENT',
            body: 'These app links can be links that stay clickable on GitHub.',
            comments: fresh,
        })
        console.log(`Lines with a suggestion: ${fresh.length}`)
    } catch (error) {
        // On a pull request from a fork, GitHub makes the token read-only
        if (error.status !== 403) throw error
        console.log('The token can’t comment on this pull request, so the links are annotations')
        for (const { path, replacements } of files) {
            for (const { line, link } of replacements) {
                annotate('notice', `GitHub doesn’t make this app link clickable. As a LinkOpen link: ${link}`, { path, line })
            }
        }
    }
}

async function commit(api, pull, files, found) {
    const additions = files.map(({ path, source, replacements }) => ({
        path,
        contents: Buffer.from(applyReplacements(source, replacements)).toString('base64'),
    }))
    try {
        const { createCommitOnBranch } = await api.graphql(COMMIT, {
            input: {
                branch: { repositoryNameWithOwner: pull.head.repo.full_name, branchName: pull.head.ref },
                expectedHeadOid: pull.head.sha,
                message: { headline: found === 1 ? 'Use a LinkOpen link for an app link' : `Use LinkOpen links for ${found} app links` },
                fileChanges: { additions },
            },
        })
        console.log(`Committed ${createCommitOnBranch.commit.url}`)
    } catch (error) {
        // Someone pushed since this run started; the run for that push does the work
        if (error.type !== 'STALE_DATA') throw error
        annotate('notice', 'The branch has a newer commit, so this run changed nothing')
    }
}

main().catch(error => {
    annotate('error', error.message)
    process.exitCode = 1
})
