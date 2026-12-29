import {assert} from '@augment-vir/assert';
import {readFileSync} from 'node:fs';
import {describe, it} from 'node:test';
import {type RecentFeed} from '../data/channel-feed.js';
import {handleRequest, type WorkerEnv} from './index.js';
import {type Upstream} from './upstream.js';

const channelId = 'UC0123456789_0123456789-';
const fixture = readFileSync(new URL('../data/fixtures/channel-feed.xml', import.meta.url), 'utf8');

const env: WorkerEnv = {
    ASSETS: {
        fetch() {
            return Promise.resolve(new Response('asset'));
        },
    },
};

async function getFeed({query, answer}: {query: string; answer?: () => Response}) {
    const requested: string[] = [];
    const upstream: Upstream = {
        fetch(url) {
            requested.push(url);
            return answer ? Promise.resolve(answer()) : Promise.reject(new Error('offline'));
        },
        timeoutMs: 1000,
    };
    const response = await handleRequest(
        new Request(`https://metube.demann.family/api/feed${query}`),
        env,
        upstream,
    );
    return {
        status: response.status,
        body: (await response.json()) as Partial<RecentFeed & {ok: boolean; error: string}>,
        requested,
    };
}

const query = `?channelId=${channelId}`;

describe('GET /api/feed', () => {
    it('answers with the channel and its recent episodes', async () => {
        const result = await getFeed({
            query,
            answer() {
                return new Response(fixture);
            },
        });
        assert.strictEquals(result.status, 200);
        assert.strictEquals(result.body.channelId, channelId);
        assert.strictEquals(result.body.title, 'Example Channel');
        assert.deepEquals(
            result.body.episodes?.map((episode) => episode.id),
            [
                'regular_001',
                'short-vid-2',
            ],
        );
        assert.deepEquals(result.requested, [
            `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
        ]);
    });

    it('400s a bad or missing channel ID without fetching', async () => {
        for (const bad of [
            '',
            '?channelId=UCshort',
            `?channelId=${channelId}%26x=1`,
        ]) {
            const result = await getFeed({
                query: bad,
            });
            assert.strictEquals(result.status, 400);
            assert.strictEquals(result.body.ok, false);
            assert.strictEquals(result.requested.length, 0);
        }
    });

    it('reports upstream failures, including another channel’s feed', async () => {
        const failures: {status: number; answer?: () => Response}[] = [
            {
                status: 404,
                answer() {
                    return new Response('', {
                        status: 404,
                    });
                },
            },
            {
                status: 502,
                answer() {
                    return new Response('', {
                        status: 500,
                    });
                },
            },
            {
                status: 502,
            },
            {
                status: 502,
                answer() {
                    return new Response(
                        fixture.replace(
                            `<yt:channelId>${channelId.slice(2)}<`,
                            '<yt:channelId>9999999999999999999999<',
                        ),
                    );
                },
            },
        ];
        for (const {status, answer} of failures) {
            const result = await getFeed({
                query,
                ...(answer
                    ? {
                          answer,
                      }
                    : {}),
            });
            assert.strictEquals(result.status, status);
            assert.strictEquals(result.body.ok, false);
        }
    });
});
