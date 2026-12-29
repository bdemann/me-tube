/** Shown in the header and on the About page. */
export const appName = 'MeTube';

export const repoUrl = 'https://github.com/bdemann/me-tube';

/** The Worker's API routes (`src/worker/index.ts`). */
export const apiPaths = {
    /** GET: `{ok: true, commit}`, the build the Worker runs. The About page compares it. */
    health: '/api/health',
    /** GET `?q=`: `{id, title}` for a `@handle` or channel link. */
    channel: '/api/channel',
    /** GET `?channelId=`: `{channelId, title, episodes}`, the channel's recent videos. */
    feed: '/api/feed',
} as const;
