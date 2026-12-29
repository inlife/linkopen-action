# GitHub Marketplace listing

GitHub takes the listing from `action.yml` (name, description, icon) and `README.md` (the page).

- **Name:** LinkOpen for Markdown. Plain "LinkOpen" isn't allowed: a GitHub user has that name.
- **Primary category:** Code review
- **Another category:** Utilities
- **Tag:** `v1.0.0`
- **Release title:** 1.0.0
- **Release notes:** Finds app links such as obsidian://, slack:// and vscode:// in the Markdown a pull
  request changes, and suggests or commits LinkOpen links that stay clickable on GitHub.

## Publish

Steps 1 to 3 were done on 2026-12-29, and the release is saved as a draft with the title and notes above.
Open the draft instead of step 4's **Draft a release**.

1. Create the public repository `inlife/linkopen-action` and push `main`.
2. Try it on a pull request (below).
3. Push the tags: `git tag v1.0.0 && git tag v1 && git push origin v1.0.0 v1`.
4. On GitHub, open `action.yml` and press **Draft a release**. Accept the GitHub Marketplace Developer
   Agreement if it asks, tick **Publish this Action to the GitHub Marketplace**, and check that it says
   "Everything looks good!".
5. Fill in the fields above and press **Publish release**. It needs two-factor authentication. GitHub
   doesn't review actions, so the listing is live at once.

## Try it on a pull request

On a branch `try`, add `.github/workflows/try.yml`, the README's workflow with
`uses: inlife/linkopen-action@main`, and `try.md`:

```md
See [the roadmap](obsidian://open?vault=Notes&file=Projects%2FRoadmap) and <slack://open>.
```

1. Open a pull request from `try`. The line gets one review comment with a suggested change that has
   two LinkOpen links. Take `suggestion.png`.
2. Push another line without app links. There's no second comment.
3. Press **Commit suggestion**. The links on the branch open linkopen.app.
4. Set `mode: commit` and `contents: write` in `try.yml`, and add another line with an app link. The
   action commits the change. Take `commit.png`.
5. Close the pull request and delete the branch.
