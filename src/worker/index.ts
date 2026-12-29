import {apiPaths} from '../data/app-info.js';
import {handleChannel} from './channel.js';
import {handleFeed} from './feed.js';
import {apiError, json} from './responses.js';
import {withSecurityHeaders} from './security-headers.js';
import {defaultUpstream, type Upstream} from './upstream.js';

/** Bindings and vars from `wrangler.jsonc`, plus secrets (`.dev.vars` locally). */
export type WorkerEnv = {
    ASSETS: {fetch: (request: Request) => Promise<Response>};
    /** Build commit; set with `wrangler deploy --var COMMIT:<sha>`. Defaults to `dev`. */
    COMMIT?: string | undefined;
};

const localHostnames = new Set([
    'localhost',
    '127.0.0.1',
    '[::1]',
]);

/** A 301 to the https URL for plain-http requests on non-local hosts, otherwise `undefined`. */
export function httpsRedirect(request: Request): Response | undefined {
    const url = new URL(request.url);
    if (url.protocol !== 'http:' || localHostnames.has(url.hostname)) {
        return undefined;
    }
    url.protocol = 'https:';
    return new Response(null, {
        status: 301,
        headers: {
            Location: url.toString(),
        },
    });
}

type ApiHandler = (params: {
    url: Readonly<URL>;
    env: Readonly<WorkerEnv>;
    upstream: Readonly<Upstream>;
}) => Response | Promise<Response>;

/** Every API route is a GET. */
const apiRoutes: ReadonlyMap<string, ApiHandler> = new Map<string, ApiHandler>([
    [
        apiPaths.health,
        ({env}) => {
            return json({
                ok: true,
                commit: env.COMMIT || 'dev',
            });
        },
    ],
    [
        apiPaths.channel,
        handleChannel,
    ],
    [
        apiPaths.feed,
        handleFeed,
    ],
]);

async function handleApi({
    request,
    env,
    upstream,
}: {
    request: Request;
    env: Readonly<WorkerEnv>;
    upstream: Readonly<Upstream>;
}): Promise<Response> {
    const url = new URL(request.url);
    const handler = apiRoutes.get(url.pathname);
    if (!handler) {
        return apiError({
            status: 404,
            error: 'Not found.',
        });
    } else if (request.method === 'GET') {
        return await handler({
            url,
            env,
            upstream,
        });
    } else {
        return apiError({
            status: 405,
            error: 'Use GET.',
        });
    }
}

/**
 * The library stays in the browser, so the Worker only serves the static build, a health check for
 * the About page and lookups of public YouTube data. Never log request URLs or bodies: they can
 * reveal what someone watches.
 */
export async function handleRequest(
    request: Request,
    env: WorkerEnv,
    upstream: Readonly<Upstream> = defaultUpstream,
): Promise<Response> {
    const redirect = httpsRedirect(request);
    if (redirect) {
        return redirect;
    }
    const {pathname} = new URL(request.url);
    const response =
        pathname === '/api' || pathname.startsWith('/api/')
            ? await handleApi({
                  request,
                  env,
                  upstream,
              })
            : await env.ASSETS.fetch(request);
    return withSecurityHeaders(response);
}

export default {
    fetch(request, env) {
        return handleRequest(request, env);
    },
} satisfies ExportedHandler<WorkerEnv>;
