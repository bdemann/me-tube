# MeTube

A mobile-first YouTube subscription reader. Choose channels, open a chronological feed, and play an episode without browsing YouTube. Planned for metube.demann.family.

## V1 plan

-   Refresh public channel RSS on launch. Keep previously seen episodes locally. Uploads that leave the recent feed between visits may be missed.
-   Browse all subscriptions or one channel. Gray out played episodes, show progress, mark individual episodes played or unplayed, and mark a feed played.
-   Resume in the YouTube player. Count 95% as played. Restrict related videos to the channel and never start another episode automatically. Background behavior belongs to the browser.
-   Maintain a manual queue. Drawer settings control played visibility, Shorts, minimum known duration, and local data import/export.
-   Use TypeScript, element-vir, app-kit, Vite and Cloudflare Workers. Keep personal data in the browser. No accounts, sync, scheduled collection, playlists, notifications, favorites, custom speed controls or ad blocking.

## Episode durations

YouTube's channel RSS has no video length, so `/api/feed` leaves `durationSeconds` unset and the length stays unknown. We know of no reliable keyless source: the Data API needs a key, and scraping each watch page is fragile and costs one request per video. The embedded player can report a length once a video has been loaded, which is too late for filtering unopened episodes.

## Implementation

Follow [the v1 tracker](https://github.com/bdemann/me-tube/issues/1). Planning and review use model:opus. Each model:sonnet issue gets one implementation agent, one issue-<number>-<slug> branch and one PR with Closes #<number>. Wait for dependencies to merge. Flag owner actions with needs:benjamin. Never commit secrets.

## Development

Node 24 (`.nvmrc`). `npm ci`, then `npm start` for the Vite dev server, `npm run test:all` for the checks, and `npm run test:e2e` for the browser tests against the built Worker. See [CLAUDE.md](CLAUDE.md).
