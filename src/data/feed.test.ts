import {assert} from '@augment-vir/assert';
import {itCases} from '@augment-vir/test';
import {describe, it} from 'node:test';
import {
    formatSeconds,
    groupByDay,
    isPlayed,
    markPlayed,
    markUnplayed,
    readProgress,
    selectFeedEpisodes,
    unplayedIds,
} from './feed.js';
import {type Episode, type Library} from './library-shapes.js';
import {emptyLibrary, parseLibrary, serializeLibrary} from './library.js';

const alpha = `UC${'a'.repeat(22)}`;
const beta = `UC${'b'.repeat(22)}`;
const gone = `UC${'g'.repeat(22)}`;

function makeEpisode({
    id,
    channelId,
    publishedAt,
    durationSeconds,
}: Readonly<{
    id: string;
    channelId: string;
    publishedAt: string;
    durationSeconds?: number;
}>): Episode {
    return {
        id,
        channelId,
        title: `Title ${id}`,
        publishedAt,
        thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        isShort: false,
        ...(durationSeconds
            ? {
                  durationSeconds,
              }
            : {}),
    };
}

const oldest = makeEpisode({
    id: 'aaaaaaaaaaa',
    channelId: alpha,
    publishedAt: '2026-01-01T23:00:00Z',
    durationSeconds: 100,
});
const middle = makeEpisode({
    id: 'bbbbbbbbbbb',
    channelId: beta,
    publishedAt: '2026-01-02T01:00:00Z',
});
/** Later than `middle`, though its text sorts earlier. */
const newest = makeEpisode({
    id: 'ccccccccccc',
    channelId: alpha,
    publishedAt: '2026-01-02T00:00:00-05:00',
});
const tied = makeEpisode({
    id: 'ddddddddddd',
    channelId: beta,
    publishedAt: '2026-01-02T05:00:00Z',
});
const unsubscribed = makeEpisode({
    id: 'eeeeeeeeeee',
    channelId: gone,
    publishedAt: '2026-01-03T00:00:00Z',
});

function makeLibrary(): Library {
    function channel(id: string, isSubscribed: boolean) {
        return {
            id,
            title: id,
            isSubscribed,
        };
    }
    return {
        ...emptyLibrary(),
        channels: {
            [alpha]: channel(alpha, true),
            [beta]: channel(beta, true),
            [gone]: channel(gone, false),
        },
        episodes: Object.fromEntries(
            [
                oldest,
                tied,
                unsubscribed,
                newest,
                middle,
            ].map((episode) => {
                return [
                    episode.id,
                    episode,
                ];
            }),
        ),
    };
}

function ids(episodes: ReadonlyArray<Episode>) {
    return episodes.map((episode) => episode.id);
}

describe(selectFeedEpisodes.name, () => {
    it('sorts every subscribed channel newest first', () => {
        assert.deepEquals(
            ids(
                selectFeedEpisodes({
                    library: makeLibrary(),
                }),
            ),
            [
                newest.id,
                tied.id,
                middle.id,
                oldest.id,
            ],
        );
    });

    it('narrows to one channel and to a filter', () => {
        assert.deepEquals(
            ids(
                selectFeedEpisodes({
                    library: makeLibrary(),
                    channelId: alpha,
                }),
            ),
            [
                newest.id,
                oldest.id,
            ],
        );
        assert.deepEquals(
            ids(
                selectFeedEpisodes({
                    library: makeLibrary(),
                    include(episode) {
                        return !!episode.durationSeconds;
                    },
                }),
            ),
            [oldest.id],
        );
    });

    it('has nothing for an empty library or an unsubscribed channel', () => {
        assert.deepEquals(
            selectFeedEpisodes({
                library: emptyLibrary(),
            }),
            [],
        );
        assert.deepEquals(
            selectFeedEpisodes({
                library: makeLibrary(),
                channelId: gone,
            }),
            [],
        );
    });
});

describe(groupByDay.name, () => {
    it('groups by the day the given function names', () => {
        const episodes = selectFeedEpisodes({
            library: makeLibrary(),
        });
        const utcDays = groupByDay({
            episodes,
            toDayKey(iso) {
                return new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'UTC',
                }).format(Date.parse(iso));
            },
        });
        assert.deepEquals(
            utcDays.map((group) => {
                return [
                    group.dayKey,
                    ids(group.episodes),
                ];
            }),
            [
                [
                    '2026-01-02',
                    [
                        newest.id,
                        tied.id,
                        middle.id,
                    ],
                ],
                [
                    '2026-01-01',
                    [oldest.id],
                ],
            ],
        );
        const halifaxDays = groupByDay({
            episodes,
            toDayKey(iso) {
                return new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'America/Halifax',
                }).format(Date.parse(iso));
            },
        });
        assert.deepEquals(
            halifaxDays.map((group) => group.episodes.length),
            [
                2,
                2,
            ],
        );
    });
});

describe(markPlayed.name, () => {
    it('marks only the given videos, keeping positions, and survives storage', () => {
        const library: Library = {
            ...makeLibrary(),
            watch: {
                [oldest.id]: {
                    played: false,
                    positionSeconds: 30,
                },
            },
        };
        const next = markPlayed({
            library,
            videoIds: [
                oldest.id,
                newest.id,
                'zzzzzzzzzzz',
            ],
        });
        assert.deepEquals(next.watch, {
            [oldest.id]: {
                played: true,
                positionSeconds: 30,
            },
            [newest.id]: {
                played: true,
                positionSeconds: 0,
            },
        });
        const reloaded = parseLibrary(serializeLibrary(next));
        assert.isTrue(reloaded.ok);
        assert.deepEquals(
            unplayedIds({
                library: next,
                episodes: selectFeedEpisodes({
                    library: next,
                }),
            }),
            [
                tied.id,
                middle.id,
            ],
        );
    });

    it('returns the same library when all are played', () => {
        const library = markPlayed({
            library: makeLibrary(),
            videoIds: [oldest.id],
        });
        assert.strictEquals(
            markPlayed({
                library,
                videoIds: [oldest.id],
            }),
            library,
        );
    });
});

describe(markUnplayed.name, () => {
    it('resets played state and progress', () => {
        const library = markPlayed({
            library: makeLibrary(),
            videoIds: [oldest.id],
        });
        const next = markUnplayed({
            library,
            videoId: oldest.id,
        });
        assert.isFalse(
            isPlayed({
                library: next,
                videoId: oldest.id,
            }),
        );
        assert.deepEquals(next.watch, {});
        assert.strictEquals(
            markUnplayed({
                library: next,
                videoId: oldest.id,
            }),
            next,
        );
    });
});

describe(formatSeconds.name, () => {
    itCases(formatSeconds, [
        {
            it: 'formats seconds',
            input: 5.9,
            expect: '0:05',
        },
        {
            it: 'formats minutes',
            input: 245,
            expect: '4:05',
        },
        {
            it: 'formats hours',
            input: 3723,
            expect: '1:02:03',
        },
    ]);
});

describe(readProgress.name, () => {
    function progressAt({
        episode,
        positionSeconds,
        played,
    }: Readonly<{episode: Episode; positionSeconds: number; played: boolean}>) {
        return readProgress({
            library: {
                ...makeLibrary(),
                watch: {
                    [episode.id]: {
                        positionSeconds,
                        played,
                    },
                },
            },
            episode,
        });
    }

    it('gives a fraction only when the length is known', () => {
        assert.deepEquals(
            progressAt({
                episode: oldest,
                positionSeconds: 25,
                played: false,
            }),
            {
                positionSeconds: 25,
                fraction: 0.25,
            },
        );
        assert.deepEquals(
            progressAt({
                episode: newest,
                positionSeconds: 25,
                played: false,
            }),
            {
                positionSeconds: 25,
            },
        );
    });

    it('has none when played, not started or never watched', () => {
        assert.isUndefined(
            progressAt({
                episode: oldest,
                positionSeconds: 25,
                played: true,
            }),
        );
        assert.isUndefined(
            progressAt({
                episode: oldest,
                positionSeconds: 0,
                played: false,
            }),
        );
        assert.isUndefined(
            readProgress({
                library: makeLibrary(),
                episode: oldest,
            }),
        );
    });
});
