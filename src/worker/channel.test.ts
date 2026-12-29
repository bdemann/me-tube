/* eslint-disable sonarjs/no-clear-text-protocols -- plain http and ftp are inputs under test */
import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {handleRequest, type WorkerEnv} from './index.js';
import {defaultUpstream, type Upstream} from './upstream.js';

const channelId = 'UC0123456789_0123456789-';
const pageUrl = 'https://www.youtube.com/@some.handle';
const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

const page = `<html><head><link rel="alternate" type="application/rss+xml" title="RSS" href="${feedUrl}"></head><body>secret upstream html</body></html>`;
const feed = `<?xml version="1.0"?><feed><yt:channelId>${channelId.slice(2)}</yt:channelId><title>Some Channel</title></feed>`;

const env: WorkerEnv = {
    ASSETS: {
        fetch() {
            return Promise.resolve(new Response('asset'));
        },
    },
};

/** Fake YouTube: each URL has one canned response; anything else fails like a network error. */
function fakeUpstream(routes: Record<string, () => Response>) {
    const requested: string[] = [];
    const upstream: Upstream = {
        fetch(url, init) {
            requested.push(url);
            assert.strictEquals(init.redirect, 'manual');
            const route = routes[url];
            return route ? Promise.resolve(route()) : Promise.reject(new Error('offline'));
        },
        timeoutMs: 1000,
    };
    return {
        upstream,
        requested,
    };
}

function ok(body: string) {
    return () => new Response(body);
}

function status(code: number, location?: string) {
    return () => {
        return new Response('secret upstream html', {
            status: code,
            headers: location
                ? {
                      location,
                  }
                : {},
        });
    };
}

async function resolve({query, upstream}: {query: string; upstream: Upstream}) {
    const response = await handleRequest(
        new Request(`https://metube.demann.family/api/channel?q=${encodeURIComponent(query)}`),
        env,
        upstream,
    );
    const text = await response.text();
    assert.isFalse(text.includes('secret upstream html'));
    assert.isDefined(response.headers.get('Content-Security-Policy'));
    return {
        status: response.status,
        body: JSON.parse(text) as Partial<{ok: boolean; error: string; id: string; title: string}>,
    };
}

const resolved = {
    status: 200,
    body: {
        id: channelId,
        title: 'Some Channel',
    },
};

describe('GET /api/channel', () => {
    it('resolves a handle and a channel link to the same channel', async () => {
        const {upstream, requested} = fakeUpstream({
            [pageUrl]: ok(page),
            [feedUrl]: ok(feed),
        });
        for (const query of [
            '@some.handle',
            'https://m.youtube.com/@some.handle',
        ]) {
            assert.deepEquals(
                await resolve({
                    query,
                    upstream,
                }),
                resolved,
            );
        }
        assert.deepEquals(requested.slice(0, 2), [
            pageUrl,
            feedUrl,
        ]);
        assert.deepEquals(
            await resolve({
                query: `youtube.com/channel/${channelId}`,
                upstream,
            }),
            resolved,
        );
        assert.strictEquals(requested.length, 5);
    });

    it('follows redirects that stay on YouTube', async () => {
        const {upstream} = fakeUpstream({
            [pageUrl]: status(301, '/@Some.Handle'),
            'https://www.youtube.com/@Some.Handle': ok(page),
            [feedUrl]: ok(feed),
        });
        assert.deepEquals(
            await resolve({
                query: '@some.handle',
                upstream,
            }),
            resolved,
        );
    });

    it('400s invalid input without fetching', async () => {
        const {upstream, requested} = fakeUpstream({});
        for (const query of [
            '',
            'https://example.com/@some.handle',
            'https://www.youtube.com/watch?v=abc',
            'https://www.youtube.com/playlist?list=abc',
        ]) {
            const result = await resolve({
                query,
                upstream,
            });
            assert.strictEquals(result.status, 400);
            assert.strictEquals(result.body.ok, false);
        }
        assert.strictEquals(requested.length, 0);
    });

    it('400s a missing query', async () => {
        const response = await handleRequest(
            new Request('https://metube.demann.family/api/channel'),
            env,
        );
        assert.strictEquals(response.status, 400);
    });

    it('404s an unavailable channel', async () => {
        const {upstream} = fakeUpstream({
            [pageUrl]: status(404),
            [feedUrl]: status(404),
        });
        for (const query of [
            '@some.handle',
            `youtube.com/channel/${channelId}`,
        ]) {
            const result = await resolve({
                query,
                upstream,
            });
            assert.strictEquals(result.status, 404);
        }
    });

    it('502s upstream problems', async () => {
        const cases: Record<string, () => Response>[] = [
            /** Network error. */
            {},
            /** Missing discovery tag. */
            {
                [pageUrl]: ok('<html>secret upstream html</html>'),
            },
            /** Server error. */
            {
                [pageUrl]: status(500),
            },
            /** Redirects off the allowlist, to plain http, to nowhere and forever. */
            {
                [pageUrl]: status(302, 'https://consent.youtube.com/x'),
            },
            {
                [pageUrl]: status(302, 'https://example.com/'),
            },

            {
                [pageUrl]: status(302, 'http://www.youtube.com/@some.handle'),
            },
            {
                [pageUrl]: status(302),
            },
            {
                [pageUrl]: status(302, pageUrl),
            },
            /** An oversized body. */
            {
                [pageUrl]: ok('x'.repeat(5_000_001)),
            },
            /** The page names a channel whose feed is missing, broken or someone else's. */
            {
                [pageUrl]: ok(page),
                [feedUrl]: status(404),
            },
            {
                [pageUrl]: ok(page),
                [feedUrl]: status(500),
            },
            {
                [pageUrl]: ok(page),
                [feedUrl]: ok('<html>secret upstream html</html>'),
            },
            /** An empty body. */
            {
                [pageUrl]() {
                    return new Response(null);
                },
            },
        ];
        for (const routes of cases) {
            const {upstream} = fakeUpstream(routes);
            const result = await resolve({
                query: '@some.handle',
                upstream,
            });
            assert.strictEquals(result.status, 502);
            assert.strictEquals(result.body.ok, false);
        }
    });

    it('502s when YouTube takes too long', async () => {
        const result = await resolve({
            query: '@some.handle',
            upstream: {
                timeoutMs: 5,
                fetch(_url, {signal}) {
                    return new Promise((_resolve, reject) => {
                        /** Keeps the process alive: the abort timer alone would not. */
                        const keepAlive = setTimeout(reject, 5000);
                        signal?.addEventListener('abort', () => {
                            clearTimeout(keepAlive);
                            reject(new Error('aborted'));
                        });
                    });
                },
            },
        });
        assert.strictEquals(result.status, 502);
    });

    it('405s other methods', async () => {
        const response = await handleRequest(
            new Request('https://metube.demann.family/api/channel?q=@a', {
                method: 'POST',
            }),
            env,
        );
        assert.strictEquals(response.status, 405);
    });

    it('fetches through the global fetch by default', async (context) => {
        const mock = context.mock.method(globalThis, 'fetch', () => {
            return Promise.resolve(new Response(feed));
        });
        await defaultUpstream.fetch(feedUrl, {});
        assert.strictEquals(mock.mock.callCount(), 1);
    });
});
