# LinkOpen for Markdown

GitHub doesn't make app links such as `obsidian://`, `slack://` and `vscode://` clickable. This action
finds them in the Markdown a pull request changes and suggests the [LinkOpen](https://linkopen.app)
link for each: an https link that opens the same place in the app.

```diff
- See [the roadmap](obsidian://open?vault=Notes&file=Projects%2FRoadmap).
+ See [the roadmap](https://linkopen.app/s/1kAHDkPYC4KYM6PAHAFATmAVlAxhGBSATAGIBKYAhgCYC2pADkA).
```

## Use it

Add `.github/workflows/linkopen.yml`:

```yaml
name: LinkOpen

on:
  pull_request:
    paths: ['**.md', '**.mdx', '**.markdown']

permissions:
  contents: read
  pull-requests: write

jobs:
  links:
    runs-on: ubuntu-latest
    steps:
      - uses: inlife/linkopen-action@v1
```

It needs no `actions/checkout` step. Each changed line with an app link gets a review comment with a
suggested change, ready for **Commit suggestion**. A line that already has the comment doesn't get
another one on the next push.

## Commit instead

With `mode: commit` the action changes the lines itself, in one commit on the pull request's branch:

```yaml
permissions:
  contents: write
  pull-requests: read

jobs:
  links:
    runs-on: ubuntu-latest
    steps:
      - uses: inlife/linkopen-action@v1
        with:
          mode: commit
```

GitHub holds other workflows on a commit made with the workflow's own token until someone approves
them. To have them run at once, pass a GitHub App's token as `token`.

## Inputs

| Input | Default | What it does |
|---|---|---|
| `mode` | `suggest` | `suggest` adds review comments; `commit` changes the lines on the branch. |
| `auto` | `true` | The link opens the app at once. With `false`, it shows a page with an Open button first. |
| `bare` | `false` | Also turns app links written out in the text, such as `obsidian://open?vault=Notes`, into links. Only links with `://` count. |
| `token` | the workflow's token | The token to read the pull request and to comment or commit with. |

The output `found` is the number of app links on the changed lines. To make them fail the check:

```yaml
    steps:
      - uses: inlife/linkopen-action@v1
        id: linkopen
      - if: steps.linkopen.outputs.found != '0'
        run: exit 1
```

## Pull requests from forks

GitHub makes the token read-only on a pull request from a fork, so the action can't comment or commit
there. It leaves annotations with the LinkOpen links instead. GitHub shows the first 10; the run's log
has all of them.

## What it changes

It changes the address in `[text](slack://open)`, `<slack://open>` and `[ref]: slack://open`, in
`.md`, `.mdx` and `.markdown` files, and only on lines the pull request adds or changes.

It leaves alone:

- web links and other links that don't name an app: `http:`, `https:`, `mailto:`, `tel:`, `sms:`, `irc:`,
  `ircs:`, `xmpp:`
- `file:`, `blob:`, `about:`, `pathname:`, and `javascript:`, `data:` and `vbscript:`, which LinkOpen
  refuses
- code, front matter, images, and HTML or JSX attributes such as `<a href="slack://open">`

The links are the ones linkopen.app makes, but the action makes them itself and calls nothing except
GitHub's API.

## Security

A pull request is untrusted, so the action reads its files as text through GitHub's API. It never
checks them out, runs them or puts their text in a shell command. Run it on `pull_request`; it refuses
other events, `pull_request_target` included. The permissions above are all it needs: with
`mode: suggest` it can't change the repository.

To pin the exact code, use a commit instead of `v1`:
`uses: inlife/linkopen-action@<commit sha>`.

## Development

```bash
npm ci
npm run build   # src/ to dist/index.js, which the runner runs; commit both
npm test        # runs dist/ against a stand-in for GitHub's API
```

To release, push a tag such as `v1.0.1`, publish a release for it, and move `v1` to it:

```bash
git tag -f v1 v1.0.1 && git push -f origin v1
```

## License

MIT
