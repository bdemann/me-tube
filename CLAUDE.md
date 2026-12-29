# CLAUDE.md: MeTube agent handbook

MeTube is a phone-first PWA that reads YouTube channel feeds: choose channels, open a chronological
feed, play an episode. Start with `README.md`. Work items are GitHub issues on `bdemann/me-tube`
(tracker: #1). It follows the same stack and conventions as the sibling apps `run` and
`shopping-list`.

## Commands (read this before running anything)

Every Bash call is a fresh shell and the default Node (22.x) is rejected by virmator. Put Node 24
first on `PATH`:

```bash
export PATH=$HOME/.nvm/versions/node/v24.20.0/bin:$PATH && npm run test:all
```

| Command                 | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `npm start`             | Vite dev server on http://localhost:5173 (no Worker)                |
| `npm run build`         | Production build to `dist/` (includes manifest + service worker)    |
| `npm run test:all`      | compile, then coverage tests, no-eval, spelling, format, deps, lint |
| `npm test`              | Unit tests only (`src/**/*.test.ts`, node:test via tsx)             |
| `npm run test:coverage` | Tests with c8; **100% per file** is enforced for `src/data`         |
| `npm run test:e2e`      | Builds, then Playwright against `wrangler dev` at 360px wide        |
| `npm run format`        | Prettier write                                                      |
| `npm run lint`          | ESLint with `--fix`; **always run `npm run format` after it**       |

**Never** run bare `virmator`, `npx virmator`, or `virmator <anything> --help`: it infinite-loops and
eats all memory. Never run `virmator init` (it clobbers `package.json`). Use the npm scripts.

**`npm run test:all`, `npm run build` and `npm run test:e2e` must pass before opening a PR.**
`npm run compile` writes `tsc` output into `dist/`, so run `npm run build` again afterwards before
serving `dist/`.

### Running the real thing

```bash
npm run build
npx wrangler dev --host localhost:8799 --port 8799   # http://localhost:8799, Worker + assets
```

Never run remote wrangler commands (`--remote`, `deploy`, `secret put`); CI deploys (below).

## Deploy

`.github/workflows/deploy.yml` runs on every push to `main` (and by hand:
`gh workflow run deploy`). It runs `test:all` and `build`, then `wrangler deploy` with the commit, to
the `metube.demann.family` custom domain in `wrangler.jsonc`. It is skipped unless the repo variable
`CLOUDFLARE_DEPLOY` is `true`. `/api/health` and the About page show the deployed commit.

**Rollback:** the owner runs `npx wrangler rollback` for an immediate switch to the previous
version, then reverts the bad PR (a PR too), because the next merge deploys `main` again. Reverting
alone also works: merging the revert redeploys. Installed apps pick up the change on their next
online visit. A rollback does not undo library data, so never revert past a library version bump
(the older app would treat the data as newer and not load it).

**Owner-only setup, once:**

1. Add the repo secrets `CLOUDFLARE_API_TOKEN` (the "Edit Cloudflare Workers" token template,
   including the `demann.family` zone) and `CLOUDFLARE_ACCOUNT_ID`
   (`gh secret set <name>`, which prompts for the value).
2. Check that the `demann.family` zone is on that account and has no existing DNS record for
   `metube`; the first deploy creates the custom domain's record and certificate.
3. `gh variable set CLOUDFLARE_DEPLOY --body true`, then `gh workflow run deploy`.
4. Run the phone smoke test in [`docs/release-checklist.md`](docs/release-checklist.md).

### Installing a just-published package

`.npmrc` sets `min-release-age=5` (days), and npm 11 ignores its exclude list. For a fresh
`@bdemann/*` or electrovir package only, add `--min-release-age=0` to that one install command.

## Architecture

-   `src/data/`: pure logic and shapes, tested to 100%. No DOM. Shared with the Worker.
-   The library (all user data) is one versioned document: `library-shapes.ts`, `library.ts` (parse,
    serialize, feed merge) and `library-store.ts`. The UI changes it only through
    `getLibraryStore().update(...)` (`src/ui/storage.ts`) and checks the result. `parseLibrary` is
    strict (imports); loading storage falls back to `salvageLibrary`, which drops bad entries and
    unknown keys after backing up the original. A new field needs a version bump and migration.
-   `src/ui/`: element-vir 27 elements. `elements/me-tube-app.element.ts` is the shell (header,
    app-kit `BottomNav` and `SlideDrawer`, `AboutPage`); each screen has its own
    `elements/*-screen.element.ts`. `styles.ts` holds what screens share.
-   Player: `openEpisode` (`src/ui/open-episode.ts`) is the one way in and never auto-plays or
    advances. Resume and played rules are in `src/data/playback.ts`, saving and teardown in
    `playback-session.ts`; `src/ui/youtube-player.ts` is the only code that talks to YouTube's
    IFrame API. E2e tests serve a fake `YT.Player` and never load real YouTube.
-   `src/router.ts`: spa-router-vir routes `/` (Feed), `/subscriptions`, `/queue` (tabs),
    `/settings`, `/about` (drawer), `/watch/<videoId>` (player).
-   `src/worker/`: Cloudflare Worker: https redirect, `/api/health`, `/api/channel?q=`, security
    headers, static assets. `upstream.ts` is the only way to reach YouTube (fixed hosts, checked
    redirects, timeout); tests inject a fake.
    The CSP is tight (`default-src` and `connect-src` are `'self'`); an issue that needs YouTube
    frames, scripts or thumbnails widens only that directive, with a test.
-   `src/sw.ts`: workbox service worker for the app shell only (precached assets, network-first
    pages, never `/api`, nothing from other sites). Install also fetches `/`, and every page is
    cached under that one key, so a fresh install opens offline on any route.
-   `www-static/`: `index.css` (design tokens) and icons. `art/icon.svg` is the icon source.

## Conventions

-   **Android first**; iPhone must work acceptably. Check layouts at 360px.
-   All library data stays in the browser. No accounts, sync or server-side storage.
-   **Personal data never goes in logs:** no channels, episodes, watch history, URLs or search text,
    in the browser console or the Worker.
-   Calm UI: flat opaque surfaces, stable layouts, no blur, carousels or nagging. Colors only
    through the `--me-*` CSS vars in `www-static/index.css` (light and dark); `--kit-*` themes
    app-kit.
-   Workers forbid `new Function`, so the Worker may not use date-vir, url-vir's `parseUrl` or
    object-shape-tester's compiled checks (`npm run test:no-eval` catches this).
-   Time: `new Date` is banned by lint (`@virmator/no-raw-date`); use date-vir in the UI, ISO strings
    and `Date.parse` in `src/data`.
-   Tests: `*.test.ts` next to the source, `describe` from `node:test`, `assert` / `itCases` from
    `@augment-vir/assert` / `@augment-vir/test`. Browser tests are `e2e/*.e2e.ts`.
-   Lint rule `@virmator/prefer-params-object`: more than 3 params, or 2+ of the same type, take one
    destructured object. Lint `--fix` rewrites sort comparators `(a, b)` into an object param and
    breaks them; write comparators inline.
-   Element state is read-only; keep mutable handles (unsubscribe, timers) in a `runtime` object.
    State/input names must not clash with `HTMLElement` / Lit members (`title`, `update`, ...).
-   Add new words to `cspell.config.cjs`.

## Working model

Opus plans and reviews (`model:opus`). Sonnet agents implement one issue each (`model:sonnet`) from
the issue text, on a branch `issue-<n>-<slug>`, and open a PR that says `Closes #<n>`. Issues that
need Benjamin (accounts, secrets, decisions) are `needs:benjamin`.
