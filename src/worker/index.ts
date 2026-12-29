import {apiPaths} from '../data/app-info.js';
import {withSecurityHeaders} from './security-headers.js';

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

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json',
            'cache-control': 'no-store',
        },
    });
}

/**
 * The library stays in the browser, so the Worker only serves the static build plus a health check
 * for the About page. Never log request URLs or bodies: they can reveal what someone watches.
 */
export async function handleRequest(request: Request, env: WorkerEnv): Promise<Response> {
    const redirect = httpsRedirect(request);
    if (redirect) {
        return redirect;
    }
    const {pathname} = new URL(request.url);
    let response: Response;
    if (pathname === apiPaths.health) {
        response = json({
            ok: true,
            commit: env.COMMIT || 'dev',
        });
    } else if (pathname === '/api' || pathname.startsWith('/api/')) {
        response = json(
            {
                ok: false,
                error: 'Not found.',
            },
            404,
        );
    } else {
        response = await env.ASSETS.fetch(request);
    }
    return withSecurityHeaders(response);
}

export default {
    fetch(request, env) {
        return handleRequest(request, env);
    },
} satisfies ExportedHandler<WorkerEnv>;
