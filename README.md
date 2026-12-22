# Homebrew tap for AgentMux

Part of [AgentMux](https://agentmux.ai), the open-source software factory for people and agents.

Install AgentMux on an Apple Silicon Mac:

```
brew install --cask agentmuxai/tap/agentmux
```

AgentMux updates itself from inside the app, so `brew upgrade` leaves it alone unless you ask for it with `brew upgrade --cask --greedy agentmux`.

To remove it, and the data it keeps in `~/.agentmux`:

```
brew uninstall --cask --zap agentmux
```

The cask is generated from each release's signed manifest in [agentmuxai/agentmux](https://github.com/agentmuxai/agentmux); do not edit `Casks/agentmux.rb` by hand.

## How the cask is kept current

Each AgentMux release ends with a step that updates the cask: `scripts/bump.sh` reads the release's signed envelope, checks it against the pinned keys in `update-keys.json`, and renders `Casks/agentmux.rb` from the signed manifest; the person or agent cutting the release then opens an ordinary pull request from a branch named `bump-X.Y.Z`. Merging needs an approving review and three passing checks:

- `scripts`: the renderer's and the provenance rule's tests.
- `cask`: on a macOS runner, `brew style`, `brew audit --strict`, then install and uninstall. The audit's `--online` half runs only when the change touches `Casks/agentmux.rb`: it is livecheck comparing the cask with the latest release, which is a fact about the cask already on `main`, not about a change that leaves the cask alone, so an unrelated change is never failed for a cask that is behind (that is `stale`'s report).
- `provenance`: runs from `main`, so a pull request cannot change the rule that judges it, and it judges the commit it reports on. A pull request may change `Casks/agentmux.rb`, `.github/`, `scripts/`, `update-keys.json`, `README.md`, `.gitattributes` and `LICENSE`, and nothing else (a formula of the same name, another cask, `cmd/` and the migration files would change what `brew install` installs). A pull request that changes the cask must carry, byte for byte, what `main` renders from the signed release the cask names, at a version not lower than `main`'s. The cask is read as data and never run.

A scheduled workflow (`bump.yml`, set to run every hour; GitHub in practice starts it only every 6 to 12 hours, so run it by hand for an immediate bump) opens that pull request itself when the cask is behind the latest release and no pull request for it is open: it runs `scripts/bump.sh`, checks that nothing but `Casks/agentmux.rb` changed, and opens a draft pull request from `bump-X.Y.Z` with a short-lived token for this repository that the actions broker gives to that one file on `main` (the Actions token cannot be used: the GitHub Actions setting that lets a workflow create pull requests also lets it approve them, and a workflow on any branch could use that to approve a pull request of its own, so that setting stays off). It approves nothing and merges nothing: the pull request stays a draft until the release has passed its upgrade tests, which run after it is published, and the release owner then marks it ready and merges it. The same workflow also runs when a release asks for it (a `repository_dispatch` of type `release` sent by the release's own run, with a short-lived token for this repository alone), so the cask follows a release at once; the schedule stays as the backstop. A branch `bump-X.Y.Z` with no open pull request stops it with an error until a person deletes the branch or opens the pull request from it.

A second scheduled workflow (`stale.yml`, on the same cadence) only watches: when the cask is behind the latest release it fails and opens (or updates) one issue saying so, and it closes the issue when the cask has caught up. It opens no pull request and holds no token for one.

`update-keys.json` is a copy of the update keys the app pins; when the app rotates its signing key, update it here in the same change.

To change the cask template, use two pull requests: first the renderer change in `scripts/render-cask.mjs` (the cask is untouched, so `provenance` passes), then a pull request with the cask re-rendered by the new renderer, which `main`'s new renderer then proves.
