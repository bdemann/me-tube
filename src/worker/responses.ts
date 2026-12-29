export function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json',
            'cache-control': 'no-store',
        },
    });
}

/** The error shape of every API route. `error` is shown to people, so it must say what to do. */
export function apiError({status, error}: {status: number; error: string}): Response {
    return json(
        {
            ok: false,
            error,
        },
        status,
    );
}
