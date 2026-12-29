import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {type ApiResult, type ChannelApi} from './channel-api.js';
import {type RecentFeed, type ResolvedChannel} from './channel-feed.js';
import {type Library} from './library-shapes.js';
import {createMemoryBackend, LibraryStore} from './library-store.js';
import {subscribedChannels, Subscriptions} from './subscriptions.js';

const first = {
    id: `UC${'a'.repeat(22)}`,
    title: 'Alpha',
};
const second = {
    id: `UC${'b'.repeat(22)}`,
    title: 'Beta',
};

function feedOf({channel, videoId}: {channel: ResolvedChannel; videoId: string}): RecentFeed {
    return {
        channelId: channel.id,
        title: channel.title,
        episodes: [
            {
                id: videoId,
                channelId: channel.id,
                title: videoId,
                publishedAt: '2026-01-01T00:00:00Z',
                thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                isShort: false,
            },
        ],
    };
}

/** Each feed request waits until the test answers it. */
function setup(backend = createMemoryBackend()) {
    const pending: {
        channelId: string;
        answer: (result: ApiResult<RecentFeed>) => void;
    }[] = [];
    const api: ChannelApi = {
        resolveChannel(query) {
            const channel = [
                first,
                second,
            ].find((candidate) => query.includes(candidate.title));
            return Promise.resolve(
                channel
                    ? {
                          ok: true,
                          value: channel,
                      }
                    : {
                          ok: false,
                          error: 'No such channel.',
                      },
            );
        },
        fetchFeed(channelId) {
            return new Promise((answer) => {
                pending.push({
                    channelId,
                    answer,
                });
            });
        },
    };
    const store = new LibraryStore(backend);
    const subscriptions = new Subscriptions({
        store,
        api,
    });
    function library(): Library {
        const state = store.getState();
        assert.strictEquals(state.status, 'ready');
        return (state as {library: Library}).library;
    }
    function answer({index, result}: {index: number; result: ApiResult<RecentFeed>}) {
        pending[index]?.answer(result);
    }
    function succeed({
        index,
        channel,
        videoId,
    }: {
        index: number;
        channel: ResolvedChannel;
        videoId: string;
    }) {
        answer({
            index,
            result: {
                ok: true,
                value: feedOf({
                    channel,
                    videoId,
                }),
            },
        });
    }
    async function add(query: string) {
        const result = await subscriptions.add(query);
        assert.isTrue(result.ok);
        return result as Extract<typeof result, {ok: true}>;
    }
    return {
        store,
        subscriptions,
        pending,
        library,
        answer,
        succeed,
        add,
    };
}

const offline = {
    ok: false,
    error: 'offline',
} as const;

describe(subscribedChannels.name, () => {
    it('sorts by title and skips removed channels', () => {
        const channels = [
            second,
            first,
            {
                id: 'UCcccccccccccccccccccccc',
                title: 'Gone',
            },
        ].map((channel) => {
            return {
                ...channel,
                isSubscribed: channel.title !== 'Gone',
            };
        });
        assert.deepEquals(
            subscribedChannels({
                channels: Object.fromEntries(
                    channels.map((channel) => {
                        return [
                            channel.id,
                            channel,
                        ];
                    }),
                ),
            } as Partial<Library> as Library).map((channel) => channel.title),
            [
                'Alpha',
                'Beta',
            ],
        );
    });
});

describe(Subscriptions.name, () => {
    it('saves the channel, then fetches its feed once', async () => {
        const {subscriptions, pending, library, succeed, add} = setup();
        let changes = 0;
        const unsubscribe = subscriptions.subscribe(() => changes++);
        const {refreshed} = await add('Alpha');

        assert.deepEquals(subscribedChannels(library()), [
            {
                ...first,
                isSubscribed: true,
            },
        ]);
        assert.isTrue(subscriptions.getStatus(first.id).refreshing);
        assert.strictEquals(subscriptions.refresh(first.id), refreshed);
        assert.strictEquals(pending.length, 1);

        succeed({
            index: 0,
            channel: first,
            videoId: 'video000001',
        });
        await refreshed;
        assert.deepEquals(Object.keys(library().episodes), ['video000001']);
        assert.deepEquals(subscriptions.getStatus(first.id), {
            refreshing: false,
        });
        assert.strictEquals(changes, 2);
        unsubscribe();
    });

    it('refuses a duplicate and an unknown channel', async () => {
        const {subscriptions, pending, add} = setup();
        await add('Alpha');
        assert.deepEquals(await subscriptions.add('youtube.com/@Alpha'), {
            ok: false,
            error: 'You are already subscribed to Alpha.',
        });
        assert.deepEquals(await subscriptions.add('nobody'), {
            ok: false,
            error: 'No such channel.',
        });
        assert.strictEquals(pending.length, 1);
    });

    it('reports a failed save', async () => {
        const {subscriptions, pending} = setup({
            read() {
                return undefined;
            },
            write() {
                throw new Error('full');
            },
        });
        assert.isFalse((await subscriptions.add('Alpha')).ok);
        assert.strictEquals(pending.length, 0);
    });

    it('merges channels independently and keeps stale data on failure', async () => {
        const backend = createMemoryBackend();
        const before = setup(backend);
        await before.add('Alpha');
        await before.add('Beta');
        before.succeed({
            index: 0,
            channel: first,
            videoId: 'video000001',
        });
        before.succeed({
            index: 1,
            channel: second,
            videoId: 'video000002',
        });

        const {subscriptions, pending, library, answer, succeed} = setup(backend);
        const launched = subscriptions.refreshOnLaunch();
        assert.strictEquals(subscriptions.refreshOnLaunch(), launched);
        assert.strictEquals(pending.length, 2);

        answer({
            index: 0,
            result: offline,
        });
        succeed({
            index: 1,
            channel: second,
            videoId: 'video000003',
        });
        await launched;

        assert.deepEquals(Object.keys(library().episodes).sort(), [
            'video000001',
            'video000002',
            'video000003',
        ]);
        assert.deepEquals(subscriptions.getStatus(first.id), {
            refreshing: false,
            error: 'offline',
        });
        assert.isUndefined(subscriptions.getStatus(second.id).error);
        await subscriptions.refreshOnLaunch();
        assert.strictEquals(pending.length, 2);
    });

    it('ignores a late result after removal and keeps history and queue', async () => {
        const {store, subscriptions, pending, library, succeed, add} = setup();
        const {refreshed} = await add('Alpha');
        succeed({
            index: 0,
            channel: first,
            videoId: 'video000001',
        });
        await refreshed;
        store.update((current) => {
            return {
                ...current,
                watch: {
                    video000001: {
                        played: true,
                        positionSeconds: 3,
                    },
                },
                queue: ['video000001'],
            };
        });

        const late = subscriptions.refresh(first.id);
        assert.deepEquals(subscriptions.remove(first.id), {
            ok: true,
        });
        succeed({
            index: 1,
            channel: first,
            videoId: 'video000002',
        });
        await late;

        assert.deepEquals(subscribedChannels(library()), []);
        assert.deepEquals(Object.keys(library().episodes), ['video000001']);
        assert.deepEquals(library().queue, ['video000001']);
        assert.isTrue(library().watch.video000001?.played);
        assert.deepEquals(subscriptions.getStatus(first.id), {
            refreshing: false,
        });
        /** Removing again changes nothing. */
        assert.isTrue(subscriptions.remove(first.id).ok);
        await subscriptions.refresh(first.id);
        await subscriptions.refreshOnLaunch();
        assert.strictEquals(pending.length, 2);
    });

    it('resubscribes with a fresh fetch, ignoring the old one', async () => {
        const {subscriptions, pending, library, answer, succeed, add} = setup();
        const old = await add('Alpha');
        subscriptions.remove(first.id);
        const again = await add('Alpha');
        assert.strictEquals(pending.length, 2);

        answer({
            index: 0,
            result: offline,
        });
        await old.refreshed;
        assert.isTrue(subscriptions.getStatus(first.id).refreshing);

        succeed({
            index: 1,
            channel: first,
            videoId: 'video000002',
        });
        await again.refreshed;
        assert.deepEquals(Object.keys(library().episodes), ['video000002']);
    });

    it('does not merge a channel that another tab removed', async () => {
        const backend = createMemoryBackend();
        const {library, succeed, add} = setup(backend);
        const {refreshed} = await add('Alpha');
        setup(backend).subscriptions.remove(first.id);
        succeed({
            index: 0,
            channel: first,
            videoId: 'video000001',
        });
        await refreshed;
        assert.deepEquals(library().episodes, {});
    });

    it('rejects an answer for a different channel', async () => {
        const {subscriptions, library, succeed, add} = setup();
        const {refreshed} = await add('Alpha');
        succeed({
            index: 0,
            channel: second,
            videoId: 'video000002',
        });
        await refreshed;
        assert.deepEquals(library().episodes, {});
        assert.isDefined(subscriptions.getStatus(first.id).error);
    });

    it('reports a merge that could not be saved, and leaves a failed removal alone', async () => {
        const backend = createMemoryBackend();
        let isFull = false;
        const {subscriptions, succeed, add} = setup({
            read: backend.read,
            write(text) {
                if (isFull) {
                    throw new Error('full');
                }
                backend.write(text);
            },
        });
        const {refreshed} = await add('Alpha');
        isFull = true;
        assert.isFalse(subscriptions.remove(first.id).ok);
        assert.isTrue(subscriptions.getStatus(first.id).refreshing);
        succeed({
            index: 0,
            channel: first,
            videoId: 'video000001',
        });
        await refreshed;
        assert.isDefined(subscriptions.getStatus(first.id).error);
    });

    it('fetches nothing when storage is unreadable', async () => {
        const {subscriptions, pending} = setup(createMemoryBackend('{"version":99}'));
        await subscriptions.refreshOnLaunch();
        await subscriptions.refresh(first.id);
        assert.strictEquals(pending.length, 0);
    });
});
