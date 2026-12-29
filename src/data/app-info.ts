/** Shown in the header and on the About page. */
export const appName = 'MeTube';

export const repoUrl = 'https://github.com/bdemann/me-tube';

/** The Worker's API routes (`src/worker/index.ts`). */
export const apiPaths = {
    /** GET: `{ok: true, commit}`, the build the Worker runs. The About page compares it. */
    health: '/api/health',
} as const;
