// The parts of GitHub's API and of the runner that the action uses

import { appendFileSync } from 'node:fs'

const {
    GITHUB_API_URL = 'https://api.github.com',
    GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql',
} = process.env

export function github(token) {
    async function request(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            headers: {
                Accept: 'application/vnd.github+json',
                Authorization: `Bearer ${token}`,
                'User-Agent': 'linkopen-action',
                'X-GitHub-Api-Version': '2022-11-28',
            },
            signal: AbortSignal.timeout(30_000),
        })
        const body = await response.json().catch(() => ({}))
        if (!response.ok) {
            const error = new Error(`GitHub answered ${response.status}: ${body.message ?? 'no message'}`)
            throw Object.assign(error, { status: response.status })
        }
        return body
    }

    return {
        get: path => request(`${GITHUB_API_URL}${path}`),

        async getAll(path) {
            const all = []
            for (let page = 1; ; page++) {
                const items = await this.get(`${path}?per_page=100&page=${page}`)
                all.push(...items)
                if (items.length < 100) return all
            }
        },

        post: (path, body) => request(`${GITHUB_API_URL}${path}`, { method: 'POST', body: JSON.stringify(body) }),

        async graphql(query, variables) {
            const { data, errors } = await request(GITHUB_GRAPHQL_URL, { method: 'POST', body: JSON.stringify({ query, variables }) })
            if (errors) throw Object.assign(new Error(errors[0].message), { type: errors[0].type })
            return data
        },
    }
}

// The runner reads commands from the log, so text from a pull request must not
// start a line or end a field of one
const escapeData = text => String(text).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
const escapeProperty = text => escapeData(text).replaceAll(':', '%3A').replaceAll(',', '%2C')

export function annotate(level, message, { path, line } = {}) {
    const place = path ? ` file=${escapeProperty(path)}${line ? `,line=${line}` : ''}` : ''
    console.log(`::${level}${place}::${escapeData(message)}`)
}

export function input(name, allowed) {
    const value = (process.env[`INPUT_${name.toUpperCase()}`] ?? '').trim()
    if (allowed && !allowed.includes(value)) throw new Error(`${name} must be ${allowed.join(' or ')}, not "${value}"`)
    return value
}

export function setOutput(name, value) {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`)
}
