import {assert} from '@augment-vir/assert';
import {itCases} from '@augment-vir/test';
import {describe, it} from 'node:test';
import {type Library, type WatchState} from './library-shapes.js';
import {emptyLibrary, mergeFeed, serializeLibrary} from './library.js';
import {readStartSeconds, recordPlayback, saveDuration} from './playback.js';

const channelId = `UC${'a'.repeat(22)}`;
const videoId = 'aaaaaaaaaaa';
const episode = {
    id: videoId,
    channelId,
    title: 'Episode',
    publishedAt: '2026-01-01T00:00:00Z',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    isShort: false,
};

function makeLibrary({
    watch,
    durationSeconds,
}: Readonly<{watch?: WatchState; durationSeconds?: number}> = {}): Library {
    return {
        ...emptyLibrary(),
        channels: {
            [channelId]: {
                id: channelId,
                title: 'Alpha',
                isSubscribed: true,
            },
        },
        episodes: {
            [videoId]: {
                ...episode,
                ...(durationSeconds
                    ? {
                          durationSeconds,
                      }
                    : {}),
            },
        },
        watch: watch
            ? {
                  [videoId]: watch,
              }
            : {},
    };
}

function record({
    positionSeconds,
    durationSeconds = 100,
    started = true,
    ended = false,
    library = makeLibrary(),
}: Readonly<{
    positionSeconds: number;
    durationSeconds?: number;
    started?: boolean;
    ended?: boolean;
    library?: Library;
}>): WatchState | undefined {
    return recordPlayback({
        library,
        videoId,
        reading: {
            positionSeconds,
            durationSeconds,
        },
        started,
        ended,
    }).watch[videoId];
}

describe(readStartSeconds.name, () => {
    itCases(
        (watch: WatchState | undefined) => {
            return readStartSeconds({
                library: makeLibrary(
                    watch
                        ? {
                              watch,
                          }
                        : {},
                ),
                videoId,
            });
        },
        [
            {
                it: 'starts a new episode at 0',
                input: undefined,
                expect: 0,
            },
            {
                it: 'resumes an unfinished episode on a whole second',
                input: {
                    played: false,
                    positionSeconds: 42.7,
                },
                expect: 42,
            },
            {
                it: 'replays a played episode from 0',
                input: {
                    played: true,
                    positionSeconds: 99,
                },
                expect: 0,
            },
        ],
    );
});

describe(saveDuration.name, () => {
    const library = makeLibrary();

    it('saves a whole number of seconds that survives a feed merge', () => {
        const saved = saveDuration({
            library,
            videoId,
            durationSeconds: 599.6,
        });
        const merged = mergeFeed({
            library: saved,
            feed: {
                channelId,
                title: 'Alpha',
                episodes: [episode],
            },
        });
        assert.strictEquals(merged.episodes[videoId]?.durationSeconds, 600);
        serializeLibrary(merged);
    });

    it('changes nothing without a new, usable duration', () => {
        for (const durationSeconds of [
            0,
            -1,
            0.2,
            Number.NaN,
            Number.POSITIVE_INFINITY,
        ]) {
            assert.strictEquals(
                saveDuration({
                    library,
                    videoId,
                    durationSeconds,
                }),
                library,
            );
        }
        const known = makeLibrary({
            durationSeconds: 100,
        });
        assert.strictEquals(
            saveDuration({
                library: known,
                videoId,
                durationSeconds: 100,
            }),
            known,
        );
        assert.strictEquals(
            saveDuration({
                library,
                videoId: 'zzzzzzzzzzz',
                durationSeconds: 100,
            }),
            library,
        );
    });
});

describe(recordPlayback.name, () => {
    it('keeps 94% unplayed and counts 95% as played', () => {
        assert.deepEquals(
            record({
                positionSeconds: 94.9,
            }),
            {
                played: false,
                positionSeconds: 94,
            },
        );
        assert.deepEquals(
            record({
                positionSeconds: 95,
            }),
            {
                played: true,
                positionSeconds: 95,
            },
        );
    });

    it('counts the end as played, even with an unknown duration', () => {
        assert.deepEquals(
            record({
                positionSeconds: 50,
                durationSeconds: 0,
                ended: true,
            }),
            {
                played: true,
                positionSeconds: 50,
            },
        );
        assert.deepEquals(
            record({
                positionSeconds: 0,
                durationSeconds: 0,
                started: false,
                ended: true,
                library: makeLibrary({
                    watch: {
                        played: false,
                        positionSeconds: 7,
                    },
                }),
            }),
            {
                played: true,
                positionSeconds: 7,
            },
        );
        assert.deepEquals(
            record({
                positionSeconds: Number.NaN,
                ended: true,
            }),
            {
                played: true,
                positionSeconds: 0,
            },
        );
    });

    it('does not mark played by position while the duration is unknown', () => {
        assert.deepEquals(
            record({
                positionSeconds: 5000,
                durationSeconds: 0,
            }),
            {
                played: false,
                positionSeconds: 5000,
            },
        );
    });

    it('falls back to the saved duration', () => {
        assert.isTrue(
            record({
                positionSeconds: 96,
                durationSeconds: 0,
                library: makeLibrary({
                    durationSeconds: 100,
                }),
            })?.played,
        );
    });

    it('keeps a played episode played while replaying it', () => {
        assert.deepEquals(
            record({
                positionSeconds: 3,
                library: makeLibrary({
                    watch: {
                        played: true,
                        positionSeconds: 100,
                    },
                }),
            }),
            {
                played: true,
                positionSeconds: 3,
            },
        );
    });

    it('saves no progress before the video has played', () => {
        const library = makeLibrary();
        const next = recordPlayback({
            library,
            videoId,
            reading: {
                positionSeconds: 30,
                durationSeconds: 100,
            },
            started: false,
            ended: false,
        });
        assert.isUndefined(next.watch[videoId]);
        assert.strictEquals(next.episodes[videoId]?.durationSeconds, 100);
    });

    it('never overwrites progress with a reading the player could not give', () => {
        const library = makeLibrary({
            watch: {
                played: false,
                positionSeconds: 40,
            },
        });
        for (const positionSeconds of [
            0,
            -1,
        ]) {
            assert.deepEquals(
                record({
                    positionSeconds,
                    durationSeconds: 0,
                    library,
                }),
                library.watch[videoId],
            );
        }
    });

    it('returns the same library when nothing changes', () => {
        const library = makeLibrary({
            durationSeconds: 100,
            watch: {
                played: false,
                positionSeconds: 40,
            },
        });
        for (const id of [
            videoId,
            'zzzzzzzzzzz',
        ]) {
            assert.strictEquals(
                recordPlayback({
                    library,
                    videoId: id,
                    reading: {
                        positionSeconds: 40.4,
                        durationSeconds: 100,
                    },
                    started: true,
                    ended: false,
                }),
                library,
            );
        }
    });
});
