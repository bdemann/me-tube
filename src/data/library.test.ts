import {assert} from '@augment-vir/assert';
import {itCases} from '@augment-vir/test';
import {describe, it} from 'node:test';
import {type Episode, type Library} from './library-shapes.js';
import {
    emptyLibrary,
    mergeFeed,
    parseLibrary,
    salvageLibrary,
    serializeLibrary,
} from './library.js';

const channelId = `UC${'a'.repeat(22)}`;
const otherChannelId = `UC${'b'.repeat(22)}`;

function episode(overrides: Readonly<Partial<Episode>> = {}): Episode {
    return {
        id: 'video000001',
        channelId,
        title: 'First',
        publishedAt: '2026-01-02T03:04:05+00:00',
        thumbnailUrl: 'https://i.ytimg.com/vi/video000001/hqdefault.jpg',
        isShort: false,
        ...overrides,
    };
}

function fullLibrary(): Library {
    return {
        ...emptyLibrary(),
        channels: {
            [channelId]: {
                id: channelId,
                title: 'Channel',
                isSubscribed: true,
            },
        },
        episodes: {
            video000001: episode({
                durationSeconds: 600,
            }),
        },
        watch: {
            video000001: {
                played: false,
                positionSeconds: 12.5,
            },
        },
        queue: ['video000001'],
        settings: {
            hidePlayed: true,
            hideShorts: true,
            minimumMinutes: 5,
        },
    };
}

describe(parseLibrary.name, () => {
    it('round trips a full and an empty library', () => {
        for (const library of [
            fullLibrary(),
            emptyLibrary(),
        ]) {
            assert.deepEquals(parseLibrary(serializeLibrary(library)), {
                ok: true,
                library,
            });
        }
    });

    function withPart(part: Readonly<Record<string, unknown>>): string {
        return JSON.stringify({
            ...fullLibrary(),
            ...part,
        });
    }

    function withEpisode(overrides: Readonly<Record<string, unknown>>): string {
        return withPart({
            episodes: {
                video000001: {
                    ...episode(),
                    ...overrides,
                },
            },
        });
    }

    itCases(
        (text: string) => {
            const result = parseLibrary(text);
            return result.ok ? 'ok' : `${result.reason}: ${result.problem}`;
        },
        [
            {
                it: 'rejects bad JSON',
                input: '{',
                expect: 'malformed: not JSON',
            },
            {
                it: 'rejects a non-object',
                input: '[]',
                expect: 'malformed: no version',
            },
            {
                it: 'rejects a missing version',
                input: '{}',
                expect: 'malformed: no version',
            },
            {
                it: 'reports a future version',
                input: '{"version": 2, "somethingNew": true}',
                expect: 'future-version: saved by a newer version',
            },
            {
                it: 'rejects a version that never existed',
                input: '{"version": 0}',
                expect: 'malformed: unsupported version',
            },
            {
                it: 'rejects unknown fields',
                input: withPart({
                    extra: 1,
                }),
                expect: 'malformed: unknown field',
            },
            {
                it: 'rejects a missing section',
                input: withPart({
                    watch: [],
                }),
                expect: 'malformed: missing section',
            },
            {
                it: 'rejects a channel under the wrong key',
                input: withPart({
                    channels: {
                        [otherChannelId]: fullLibrary().channels[channelId],
                    },
                }),
                expect: 'malformed: bad channel',
            },
            {
                it: 'rejects a bad channel ID',
                input: withPart({
                    channels: {
                        nope: {
                            id: 'nope',
                            title: '',
                            isSubscribed: true,
                        },
                    },
                }),
                expect: 'malformed: bad channel',
            },
            {
                it: 'rejects an unsafe thumbnail URL',
                input: withEpisode({
                    thumbnailUrl: 'javascript:alert(1)',
                }),
                expect: 'malformed: bad episode',
            },
            {
                it: 'rejects a relative thumbnail URL',
                input: withEpisode({
                    thumbnailUrl: '/a.jpg',
                }),
                expect: 'malformed: bad episode',
            },
            {
                it: 'rejects a bad date',
                input: withEpisode({
                    publishedAt: 'yesterday',
                }),
                expect: 'malformed: bad episode',
            },
            {
                it: 'rejects a zero duration',
                input: withEpisode({
                    durationSeconds: 0,
                }),
                expect: 'malformed: bad episode',
            },
            {
                it: 'rejects an infinite duration',
                input: withEpisode({
                    durationSeconds: 1,
                }).replace('"durationSeconds":1', '"durationSeconds":1e999'),
                expect: 'malformed: bad episode',
            },
            {
                it: 'rejects an episode of a missing channel',
                input: withEpisode({
                    channelId: otherChannelId,
                }),
                expect: 'malformed: bad episode',
            },
            {
                it: 'rejects a negative position',
                input: withPart({
                    watch: {
                        video000001: {
                            played: false,
                            positionSeconds: -1,
                        },
                    },
                }),
                expect: 'malformed: bad watch state',
            },
            {
                it: 'rejects watch state for a missing episode',
                input: withPart({
                    watch: {
                        video000009: {
                            played: true,
                            positionSeconds: 0,
                        },
                    },
                }),
                expect: 'malformed: bad watch state',
            },
            {
                it: 'rejects a queue that is not a list',
                input: withPart({
                    queue: {},
                }),
                expect: 'malformed: bad queue',
            },
            {
                it: 'rejects a repeated queue entry',
                input: withPart({
                    queue: [
                        'video000001',
                        'video000001',
                    ],
                }),
                expect: 'malformed: bad queue',
            },
            {
                it: 'rejects a queue entry without an episode',
                input: withPart({
                    queue: ['video000009'],
                }),
                expect: 'malformed: bad queue',
            },
            {
                it: 'rejects a fractional minimum',
                input: withPart({
                    settings: {
                        ...fullLibrary().settings,
                        minimumMinutes: 1.5,
                    },
                }),
                expect: 'malformed: bad settings',
            },
        ],
    );
});

describe(serializeLibrary.name, () => {
    it('refuses an invalid library', () => {
        assert.throws(() => {
            return serializeLibrary({
                ...emptyLibrary(),
                queue: ['video000009'],
            });
        });
    });
});

describe(salvageLibrary.name, () => {
    function salvage(part: Readonly<Record<string, unknown>>) {
        const result = salvageLibrary(
            JSON.stringify({
                ...fullLibrary(),
                ...part,
            }),
        );
        assert.isDefined(result);
        assert.isTrue(parseLibrary(JSON.stringify(result.library)).ok);
        return result;
    }

    it('returns a valid library unchanged', () => {
        assert.deepEquals(salvage({}), {
            library: fullLibrary(),
            droppedCount: 0,
        });
    });

    it('leaves a newer version alone', () => {
        assert.isUndefined(salvageLibrary('{"version":2}'));
    });

    it('salvages nothing from documents it cannot understand', () => {
        for (const text of [
            '{',
            '[]',
            '{}',
            '{"version":0}',
        ]) {
            assert.deepEquals(salvageLibrary(text), {
                library: emptyLibrary(),
                droppedCount: 1,
            });
        }
    });

    it('strips unknown fields without dropping anything', () => {
        const library = fullLibrary();
        assert.deepEquals(
            salvage({
                extra: 1,
                channels: {
                    [channelId]: {
                        ...library.channels[channelId],
                        extra: 1,
                    },
                },
            }),
            {
                library,
                droppedCount: 0,
            },
        );
    });

    it('drops bad channels and everything that depended on them', () => {
        const {library, droppedCount} = salvage({
            channels: {
                [channelId]: 'junk',
            },
        });
        assert.deepEquals(library, {
            ...emptyLibrary(),
            settings: fullLibrary().settings,
        });
        assert.strictEquals(droppedCount, 4);
    });

    it('keeps the good episodes and watch states', () => {
        const full = fullLibrary();
        const {library, droppedCount} = salvage({
            episodes: {
                ...full.episodes,
                video000002: episode({
                    id: 'video000002',
                    thumbnailUrl: 'nope',
                }),
                video000003: episode(),
            },
            watch: {
                ...full.watch,
                video000002: {
                    played: true,
                    positionSeconds: 0,
                },
            },
        });
        assert.deepEquals(library, full);
        assert.strictEquals(droppedCount, 3);
    });

    it('drops dangling and repeated queue entries', () => {
        const {library, droppedCount} = salvage({
            queue: [
                'video000001',
                'video000009',
                7,
                'video000001',
            ],
        });
        assert.deepEquals(library.queue, ['video000001']);
        assert.strictEquals(droppedCount, 3);
    });

    it('defaults settings one field at a time', () => {
        const {library, droppedCount} = salvage({
            settings: {
                hidePlayed: true,
                minimumMinutes: -1,
            },
        });
        assert.deepEquals(library.settings, {
            hidePlayed: true,
            hideShorts: false,
            minimumMinutes: 0,
        });
        assert.strictEquals(droppedCount, 1);
    });

    it('counts sections of the wrong type', () => {
        const {library, droppedCount} = salvage({
            watch: [],
            queue: {},
            settings: 1,
        });
        assert.deepEquals(library.watch, {});
        assert.strictEquals(droppedCount, 3);
    });

    it('treats missing sections as empty', () => {
        assert.deepEquals(salvageLibrary('{"version":1}'), {
            library: emptyLibrary(),
            droppedCount: 0,
        });
    });
});

describe(mergeFeed.name, () => {
    const feed = {
        channelId,
        title: 'Renamed',
        episodes: [
            episode({
                title: 'Edited',
            }),
            episode({
                id: 'video000002',
            }),
        ],
    };

    it('adds a new subscribed channel', () => {
        const merged = mergeFeed({
            library: emptyLibrary(),
            feed,
        });
        assert.isTrue(merged.channels[channelId]?.isSubscribed);
        assert.deepEquals(Object.keys(merged.episodes), [
            'video000001',
            'video000002',
        ]);
        assert.isTrue(parseLibrary(JSON.stringify(merged)).ok);
    });

    it('keeps history, duration and older entries across repeated merges', () => {
        const library = fullLibrary();
        const once = mergeFeed({
            library,
            feed,
        });
        const twice = mergeFeed({
            library: once,
            feed: {
                ...feed,
                episodes: [],
            },
        });
        const again = mergeFeed({
            library: twice,
            feed,
        });
        assert.deepEquals(again, once);
        assert.strictEquals(again.channels[channelId]?.title, 'Renamed');
        assert.strictEquals(again.episodes['video000001']?.title, 'Edited');
        assert.strictEquals(again.episodes['video000001'].durationSeconds, 600);
        assert.deepEquals(again.watch, library.watch);
        assert.deepEquals(again.queue, library.queue);
        assert.deepEquals(again.settings, library.settings);
        assert.strictEquals(library.episodes['video000001']?.title, 'First');
    });

    it('takes a newly reported duration', () => {
        const merged = mergeFeed({
            library: fullLibrary(),
            feed: {
                ...feed,
                episodes: [
                    episode({
                        durationSeconds: 700,
                    }),
                ],
            },
        });
        assert.strictEquals(merged.episodes['video000001']?.durationSeconds, 700);
    });

    it('does not resubscribe a removed channel', () => {
        const library = fullLibrary();
        library.channels[channelId] = {
            id: channelId,
            title: 'Channel',
            isSubscribed: false,
        };
        assert.isFalse(
            mergeFeed({
                library,
                feed,
            }).channels[channelId]?.isSubscribed,
        );
    });

    it('skips invalid and foreign episodes', () => {
        const merged = mergeFeed({
            library: emptyLibrary(),
            feed: {
                ...feed,
                episodes: [
                    episode({
                        thumbnailUrl: 'http://example.com/a.jpg',
                    }),
                    episode({
                        id: 'video000002',
                        channelId: otherChannelId,
                    }),
                ],
            },
        });
        assert.deepEquals(merged.episodes, {});
    });

    it('ignores a feed with a bad channel ID', () => {
        const library = emptyLibrary();
        assert.strictEquals(
            mergeFeed({
                library,
                feed: {
                    ...feed,
                    channelId: '__proto__',
                },
            }),
            library,
        );
    });
});
