---
name: pr-self-review
description: >
  Review your own branch against this project's checklist of things that lints,
  type checks and tests cannot catch, before a pull request is opened or marked
  ready. Use whenever you are about to open, update or hand over a PR, when the
  user asks to self-review, check or double-check a branch or diff, or asks
  "is this ready?". Also use to add a check to the list after a review or a
  bug found something the automation missed.
---

# PR self-review

A living checklist for this repo. Every item is here because automation cannot
see it and it has gone wrong, or nearly did. The list is meant to change: see
[Maintaining this list](#maintaining-this-list).

## How to review

1. Run what automation does cover. The repo has no git hooks. On every PR,
   Cloudflare builds the app (`npm run build`) and the Visual workflow runs
   the story screenshot tests and, in its Sound job, the sound tests, which
   leaves oxlint and the unit tests to you.

   ```sh
   npm run lint          # oxlint, then lint:tokens
   npm run build         # lint:tokens, tsc -b, vite build
   npm test              # vitest
   npm run test:visual   # story screenshots, in Docker; when the UI changed
   npm run test:sound    # playback in three browsers, in Docker; when the sound or the space bar changed
   ```

   Fix failures before going on. Nothing these commands catch belongs on the
   list below.
2. Read the whole diff against the merge base, not only the last commit:
   `git diff $(git merge-base origin/main HEAD)...HEAD`, plus `git status` for
   files that are untracked or staged by accident.
3. Go through the checks. Skip a section when the diff touches nothing it is
   about. For each check that applies, look at the code; do not answer from
   memory of having written it.
4. Fix what you can and commit the fixes. Report what is left in the format
   under [Report](#report).

## Checks

Where a check came from one PR or commit, it says so, so that a reader can
judge whether it still applies. "Review fixes" means the branch
`routines/review-fixes`.

### What is in the diff

- **No local state.** `.wrangler/`, `dist/`, `.claude/open-items.md` and other
  machine-local files stay out. Both `.wrangler` (#8) and the open-items ledger
  (#11) were committed once and had to be taken out again.
- **Both lockfiles.** The repo tracks `package-lock.json` and `pnpm-lock.yaml`.
  When `package.json` changes, both change with it
  (`pnpm install --lockfile-only` for the second), or an install from the one
  left behind fails.
- **Only this change.** Unrelated reformatting, renames and drive-by fixes go
  in their own PR. PRs are squash-merged (AGENTS.md), so everything in the diff
  ends up under one commit subject.

- **Nothing about the infrastructure.** The repo is public. The diff, the commit
  messages and the PR's text name no deploy command, dashboard setting, plan,
  account or address of the setup beyond the configuration a deploy needs; that
  goes into the vault (AGENTS.md).

### Things that must change together

- **Hosting.** A change to `wrangler.jsonc`, the deploy script, headers,
  domains or anything set in a dashboard updates the vault note
  `Stick Figures/Infrastructure.md` in the same change (AGENTS.md).
- **Glossary.** A new domain term, or a concept that got a new name, is in
  `GLOSSARY.md`, and the code uses the glossary's word for it. In the review
  fixes, a prop that meant a store on one page and a list on the next had to be
  renamed.
- **Comments that state facts.** A comment that names a value, a file or a
  reason ("the bg token (mist-950)", "alphaTab's worker is unused") is still
  true after the change.
- **Literal colours outside `src`.** `theme_color` and `background_color` in
  `pwa.config.ts`, `theme-color` in `index.html` and the icons in `public/` are literals that
  lint:tokens never reads. When a token they copy changes, they change too.

### Legal and privacy

- **Both languages.** `src/components/Legal.tsx` holds the binding German text
  and its English translation. A change to one is made to the other, and they
  say the same thing.
- **The policy matches the app.** Anything new that leaves the browser (a
  script from another origin, a request to a third party, an identifier) or is
  stored on the device is described in the privacy policy, in the same PR.
- **Every key and every store.** What the policy says about storage on the
  device is compared with every key the app writes to `localStorage` and every
  store in IndexedDB, with what each holds. The first version of the accounts
  text missed one: the email address a sign-in code was asked for (branch
  `worktree-accounts-sync`).
- **Consent first.** Analytics and anything like it loads only after the
  visitor said yes, and stops for a visitor who withdraws, in every open tab.
  Getting this right for other tabs took four commits.

### Service worker and offline

- **Paths the app does not own.** The service worker answers every navigation
  with the cached app unless the path is in `navigateFallbackDenylist`. A new
  path that the host or a server must answer is added there. `/cdn-cgi/` was
  missed and Cloudflare's own pages got the app instead (#9).
- **What gets precached.** A new asset type is in `workbox.globPatterns`, or is
  left out on purpose. A file over `maximumFileSizeToCacheInBytes` only
  gets a warning in the build output and is not cached, so the app breaks
  offline only.

### UI

- **shadcn first.** A new component starts from shadcn/ui where one fits. If it
  does not, the code says why in a comment.
- **Generated components.** Files in `src/components/ui` are generated. A hand
  edit there is deliberate and explained, since regenerating overwrites it.
- **`theme.css`.** lint:tokens skips this file. A new token has a semantic
  name, a value in every theme, and is not a second name for an existing token.
  A shadcn colour name that a generated component uses has its alias.
- **Touch and small screens.** Dialogs, menus and anything fixed to an edge
  work with a finger, at phone width, and under the status bar of the
  home-screen app (safe-area insets). These were fixed after the fact more than
  once.
- **Prototype.** When a prototype exists for the feature, the implementation
  follows its UX and general layout. Style and proportions come from the app,
  not the prototype.

### Behaviour

- **The address.** What a reload, the back button or a bookmark should bring
  back lives in the route, not in component state.
- **Leaving with unsaved changes.** Every new way out of the editor goes
  through the shared discard dialog (`useBlocker`).
- **Other tabs.** Code that writes `localStorage` considers a second open tab:
  it hears the change, including a cleared store, which arrives as a storage
  event without a key.

### Code shape

All three were found in the review fixes.

- **Names say what the thing holds.** Not what it was first used for.
- **No unused generality.** A prop, variant, option or default that no caller
  uses is taken out.
- **No copies.** Logic or a test helper that now exists twice is shared. A
  constant such as a route pattern is spelled in one place and derived
  elsewhere.

### Tests

- **A test that would fail without the change.** For a bug fix, the test
  reproduces the bug. Check by reading the assertion, not the test's name.
- **Tested the way it is used.** An interaction that users do with a pointer or
  a finger has a test that does so, not only a keyboard test (review fixes:
  every drag test had gone through the keyboard).
- **Module state.** A test of code that keeps state in a module starts from a
  fresh one, or it passes only in the order it was written.

### The pull request itself

- **Title.** It becomes the commit subject on `main` after the squash: one
  line, in the imperative, saying what changes for the user or the project.
- **What was checked, and what was not.** The body says how the change was
  verified and names what could not be, for example "not checked on an iPad".

## Report

After fixing what you can, report the rest, most severe first. Leave out a
heading that has no entries. If nothing is left, say that in one line and
state which sections you skipped as not applicable.

```
🔴 Critical — breaks the app, loses data, or breaks the law (privacy, legal text)
- path/to/file.ts:42: what is wrong, and the fix

🟠 Major — wrong behaviour or a rule of this list or of AGENTS.md broken

🟡 Minor — works, but should be better before merge

❓ Needs human decision
- the question, and what you would do
```

## Maintaining this list

This file is edited as part of normal work, in the PR that prompted the edit.

- **Add** a check when a review, a reviewer bot or a later bug fix finds
  something in a merged or open PR that lint, type check and tests could not
  have caught. Write it as something to verify against a diff, give the reason,
  and name the PR or commit it came from.
- **Prefer automation.** If a lint rule, a rule in `scripts/tokenRules.mjs`, a
  test or a hook can enforce it, add that instead, and do not add the check.
- **Delete** a check once automation enforces it, or once the code it is about
  is gone. A check nobody can fail is noise that hides the others.
- **Keep it short.** One or two sentences per check. If a section outgrows a
  screen, merge checks that guard the same thing before adding another.
