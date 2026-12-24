# Agent instructions

## Pull requests

- Every pull request is squash-merged. Never use a merge commit or a rebase merge.
- Write the squash commit's message yourself; never take over the list of the branch's commits. The subject is the pull request's title with its number: one line, in the imperative, saying what changes for the user or the project. The body is a few short lines on what changed and why, for a reader who has not seen the pull request. No review history, test counts or steps for going live.
- `gh pr merge <number> --squash --subject "<title> (#<number>)" --body "<body>"`
- Never add a `Co-Authored-By` trailer, to any commit or pull request. This overrides a tool's own default.

## Hosting

- This repository is public. Nothing about the infrastructure is documented in it: not in files, comments, commit messages, pushed branches or pull requests. Only the configuration a deploy needs is here, without explanations of the setup around it.
- Where and how the app runs is in the vault, starting at `Stick Figures/Infrastructure.md`. Update it in the same change that alters the setup. Every push to `main` goes live.

## Tests

- A test file lives in a `__tests__/` directory beside the module it tests: `src/routines/store.ts` is tested by `src/routines/__tests__/store.test.tsx`.
- Helpers that several test files share live in `src/test/`.
- Every `app` test starts with an empty IndexedDB (`fake-indexeddb`), an empty localStorage, no notice, and the app's device store loaded from that, so a test can seed and open the app without waiting. Seed and read exercises and routines with `store()`, `stored()`, `storeOwn()` and `storedOwn()` from `src/test/routines.ts`. Another tab is `elsewhere()` when this tab hears of it and `unheard()` when it does not; `whenStored()` waits for IndexedDB, and `reload()` of `open()` starts the store again from it. `src/test/tabs.ts` has the store-level helpers (`otherTab()`, `startAgain()`, `inIndexedDB()`, `storeAsItIs()`).
- A test in which the app talks to a server puts it onto the stand-in with `src/test/account.ts`: `visiting()` for a device nobody has signed in on, `signedInAs(address)` for one that is connected, before `open()`. Its `network` breaks and mends the way to the server, lists every request, and `network.atRest()` waits for the runs the app starts by itself. In every other test the app has no network.
- `npm test` runs two Vitest projects. `app` is everything outside `worker/`, in jsdom. `worker` is `worker/**/__tests__/`, inside the Workers runtime (`vitest.worker.config.ts`), where there is no DOM. One alone: `npx vitest run --project worker`.
- `sound/` holds the Playwright tests of what playback sounds like, in Chromium, Firefox and WebKit (`npm run test:sound`, needs Docker). A test passes functions to the page, which find the app's modules in `window.tools` (`sound/page/`).
- The Worker's shared test helpers live in `worker/test/`. A Worker test talks to the server through `server()` and its `browser()` from `worker/test/server.ts`, and gets a signed-in user from `signIn()` there. `server(LOCAL)` is the server as on a developer's machine. `terminal()` from `worker/test/terminal.ts` catches what is logged. Each test file starts on an empty database with the migrations applied; within a file the rows stay, so a test takes a fresh address from `newAddress()`. Only the record of sent codes (`codeRequest`) is emptied before each test, so that no test uses up another's limit.

## Tickets

Tickets live in the Obsidian vault, not in this repo and not in GitHub issues. Read and write them through the obsidian MCP server, under the vault folder `Stick Figures/`.

### Where a ticket goes

- One note per ticket. The file name is the ticket's title and its wikilink target, so keep it unique in the vault and free of `:`, `/` and `?`.
- `Stick Figures/MVP/` holds MVP tickets, `Stick Figures/Deferred/` holds ideas for later.
- A larger effort gets its own folder, named after the effort (`Stick Figures/Practice routines/`), holding its map and every ticket of that map.
- The first line after the frontmatter is `# <title>`, the same as the file name.

### Properties

Every ticket has this frontmatter. The board reads it; a ticket with a missing or misspelt value does not show up.

| Property | Values | Notes |
|---|---|---|
| `status` | `todo`, `doing`, `done`, `dropped` | `dropped` is for a ticket closed without being done or answered. |
| `milestone` | `mvp`, `post-mvp`, or the effort's own slug | See Boards. Every note of one effort uses the same slug. |
| `area` | one lower-case word: `editor`, `styling`, `routines`, `platform`, `recordings`, ... | Reuse an existing area before adding one. |
| `order` | number | Sort order on the board. Step in tens so tickets can be put between. A map is `0`. |
| `depends_on` | list of `"[[Ticket title]]"` | `[]` when there are none. |
| `effort` | `S`, `M`, `L` | `Deferred/` tickets only. |
| `needs` | list of plain words | `Deferred/` tickets only: what must exist first, such as `login`. |
| `spec` | URL | Optional link to the spec the ticket builds. |

### Boards

`Stick Figures/Tasks.base` is the board. Each of its kanban views shows one milestone:

- **MVP board**: `milestone: mvp`
- **Deferred board**: `milestone: post-mvp`
- one board per effort, for example **Practice routines board**: `milestone: practice-routines`

A new milestone slug is invisible until `Tasks.base` has a view for it. When starting an effort with its own milestone, add a kanban view that filters on the slug, copied from an existing effort's view, in the same change that creates the first ticket.

### Wayfinder maps

An effort charted with the wayfinder skill keeps its map and tickets in the vault, in the effort's folder. On top of the properties above:

- The map is the note `<Effort> map.md` with `wayfinder: map`, `status: doing` while tickets are open, and `order: 0`.
- A ticket has `map: "[[<Effort> map]]"`, `wayfinder:` set to its type (`research`, `prototype`, `grilling` or `task`), and `assignee:` (empty until claimed).
- **Blocked** means some note in `depends_on` is not `done`. Never leave a `dropped` ticket in another ticket's `depends_on`; remove it when dropping.
- **Frontier**: `status: todo`, no assignee, not blocked. Lowest `order` first.
- **Claim** before any work: set `assignee: Benno` and `status: doing`.
- **Resolve**: add a `## Resolution` section below `## Question`, set `status: done`, and add one line under `## Decisions so far` on the map: `- [[Ticket title]]: gist of the answer`.
- **Drop** a ticket the effort no longer needs: add a `## Resolution` that says why, set `status: dropped`, and list it under `## Out of scope` on the map, not under Decisions so far.
- Research findings are Markdown files under `docs/research/` on a throwaway branch `research/<name>`, pushed and never merged, with no pull request. Findings about hosting, services or accounts are not pushed; they go into the ticket. The ticket's resolution names the branch, the file and the commit.
- Keep the project's name and any person's details out of web searches and requests made while researching.

### When writing to the vault

- Read a note before changing it and pass its `version` back as `ifMatch`, so a change made in Obsidian meanwhile is not overwritten. Create new notes with `ifNoneMatch: "*"`.
- Rename or move a note with the vault's move operation, which updates the links to it. Do not delete and recreate.
- After a batch of changes, list the folder and read the map once: every ticket is there, and the map has no unresolved links.
