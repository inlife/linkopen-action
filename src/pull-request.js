// What a pull request changed, and what to say about it

import { applyReplacements, findReplacements } from './markdown.js'

// The numbers of the lines a patch adds or changes
export function addedLines(patch) {
    const lines = new Set()
    let number = 0
    for (const line of patch.split('\n')) {
        const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)
        if (hunk) number = Number(hunk[1])
        else if (line.startsWith('+')) lines.add(number++)
        else if (line.startsWith(' ')) number++
    }
    return lines
}

// The replacements on the lines the patch adds, each with its line number
export function findChanges(source, patch, options) {
    const added = addedLines(patch)
    let line = 1
    let counted = 0
    return findReplacements(source, options)
        .map(replacement => {
            line += source.slice(counted, replacement.start).split('\n').length - 1
            counted = replacement.start
            return { ...replacement, line }
        })
        .filter(({ line }) => added.has(line))
}

// One review comment per line, with every app link on it replaced
export function reviewComments(path, source, replacements) {
    return [...new Set(replacements.map(({ line }) => line))].map(line => {
        const onLine = replacements.filter(replacement => replacement.line === line)
        const start = source.lastIndexOf('\n', onLine[0].start - 1) + 1
        const end = source.indexOf('\n', start)
        const text = applyReplacements(
            source.slice(start, end === -1 ? undefined : end),
            onLine.map(replacement => ({ ...replacement, start: replacement.start - start, end: replacement.end - start })),
        ).replace(/\r$/, '')
        return { path, line, side: 'RIGHT', body: suggestion(text) }
    })
}

function suggestion(text) {
    // Longer than any run of backticks in the text, so the text can't end the block
    const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map(run => run.length))
    const fence = '`'.repeat(longest + 1)
    return 'GitHub doesn’t make app links clickable. A [LinkOpen](https://linkopen.app) link opens the same place in the app:'
        + `\n\n${fence}suggestion\n${text}\n${fence}`
}
