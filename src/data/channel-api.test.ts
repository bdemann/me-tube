import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {createChannelApi} from './channel-api.js';

const channelId = 'UC0123456789_0123456789-';

function answering(body: string, status = 200) {
    const requested: string[] = [];
    return {
        requested,
        api: createChannelApi((url) => {
            requested.push(url);
            return Promise.resolve(
                new Response(body, {
                    status,
                }),
            );
        }),
    };
}

describe(createChannelApi.name, () => {
    it('resolves a channel and escapes the query', async () => {
        const channel = {
            id: channelId,
            title: 'Some Channel',
        };
        const {api, requested} = answering(JSON.stringify(channel));
        assert.deepEquals(await api.resolveChannel('@a&b'), {
            ok: true,
            value: channel,
        });
        assert.deepEquals(requested, ['/api/channel?q=%40a%26b']);
    });

    it('fetches a feed', async () => {
        const feed = {
            channelId,
            title: 'Some Channel',
            episodes: [{}],
        };
        const {api, requested} = answering(JSON.stringify(feed));
        assert.deepEquals((await api.fetchFeed(channelId)) as unknown, {
            ok: true,
            value: feed,
        });
        assert.deepEquals(requested, [`/api/feed?channelId=${channelId}`]);
    });

    it('passes on the Worker error message', async () => {
        const {api} = answering('{"ok":false,"error":"No such channel."}', 404);
        assert.deepEquals(await api.resolveChannel('@a'), {
            ok: false,
            error: 'No such channel.',
        });
    });

    it('rejects unexpected answers', async () => {
        for (const body of [
            'not json',
            'null',
            '[]',
            '{}',
            JSON.stringify({
                id: 'nope',
                title: 'a',
            }),
            JSON.stringify({
                channelId,
                title: 'a',
                episodes: [null],
            }),
        ]) {
            const {api} = answering(body);
            for (const result of [
                await api.resolveChannel('@a'),
                await api.fetchFeed(channelId),
            ]) {
                assert.isFalse(result.ok);
            }
        }
    });

    it('reports a network failure', async () => {
        const api = createChannelApi(() => Promise.reject(new Error('offline')));
        assert.deepEquals(await api.fetchFeed(channelId), {
            ok: false,
            error: 'Could not reach MeTube. Check your connection.',
        });
    });
});
