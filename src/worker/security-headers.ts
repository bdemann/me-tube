/** Baseline security headers added to every response the Worker returns. */
export const securityHeaders = {
    'Content-Security-Policy': [
        "default-src 'self'",
        /** Episode thumbnails come straight from YouTube's image hosts. */
        [
            "img-src 'self'",
            'https://i.ytimg.com',
            ...Array.from(
                {
                    length: 9,
                },
                (unused, index) => `https://i${index + 1}.ytimg.com`,
            ),
        ].join(' '),
        /**
         * `'unsafe-eval'` is required by the UI stack: element-vir checks state observables with
         * observavir, which uses object-shape-tester's compiled (new Function) checks. Without it
         * the app fails to render. Inline scripts stay blocked; scripts still load only from self.
         * Revisit if object-shape-tester gains a non-compiled checking mode.
         *
         * Youtube.com serves the IFrame player API and the widget script it loads.
         */
        "script-src 'self' 'unsafe-eval' https://www.youtube.com",
        /** The embedded episode player. */
        'frame-src https://www.youtube.com',
        /** The browser only talks to this app's own Worker. */
        "connect-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        /** `default-src` does not cover form targets; no form ever leaves the page. */
        "form-action 'self'",
    ].join('; '),
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
} as const;

/** Returns a copy of the response with {@link securityHeaders} set (the original may be immutable). */
export function withSecurityHeaders(response: Response): Response {
    const headers = new Headers(response.headers);
    for (const [
        name,
        value,
    ] of Object.entries(securityHeaders)) {
        headers.set(name, value);
    }
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}
