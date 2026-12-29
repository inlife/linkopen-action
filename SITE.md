# GitHub Action: page brief

- **Slug:** `github-action`
- **Name:** GitHub Action
- **Listing:** LISTING_URL_TBD (will be https://github.com/marketplace/actions/linkopen-for-markdown)
- **One sentence:** Finds app links in a pull request's Markdown and suggests links that stay
  clickable on GitHub.
- **Platforms:** GitHub Actions
- **Sends:** nothing. Links are made on the runner; the action calls only GitHub's API.
- **Source:** https://github.com/inlife/linkopen-action

## Install

1. Add `.github/workflows/linkopen.yml` with the workflow from the README's "Use it".
2. Open a pull request that adds an app link to a Markdown file.
3. Press **Commit suggestion** on the review comment.

To have the action commit the change itself, set `mode: commit` and `contents: write`.

## Screenshots, from the test pull request

1. `suggestion.png`: the review comment on `[the roadmap](obsidian://open?vault=Notes&file=Projects%2FRoadmap)`
   with its suggested change.
2. `commit.png`: the action's commit in `mode: commit`, open on its diff.

## Notes for the page

- On a pull request from a fork it leaves annotations, because GitHub makes the token read-only there.
- It leaves code, front matter and HTML alone.
- For a docs site, the remark and markdown-it plugins change the links at build time and leave the
  source as it is. The page can link to them.
