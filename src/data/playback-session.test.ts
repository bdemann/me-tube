import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {type Library, type WatchState} from './library-shapes.js';
import {createMemoryBackend, LibraryStore} from './library-store.js';
import {emptyLibrary, serializeLibrary} from './library.js';
import {
    sampleIntervalMs,
    startPlayback,
    type PlayerEvents,
    type PlayerProblem,
} from './playback-session.js';
import {type Reading} from './playback.js';

const channelId = `UC${'a'.repeat(22)}`;
const videoId = 'aaaaaaaaaaa';

function makeLibrary(watch?: WatchState): Library {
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
                id: videoId,
                channelId,
                title: 'Episode',
                publishedAt: '2026-01-01T00:00:00Z',
                thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                isShort: false,
            },
        },
        watch: watch
            ? {
                  [videoId]: watch,
              }
            : {},
    };
}

/** A fake player, clock and store around one session. */
function setup({
    watch,
    stored = serializeLibrary(makeLibrary(watch)),
    readDuringCreate = false,
}: Readonly<{watch?: WatchState; stored?: string; readDuringCreate?: boolean}> = {}) {
    const store = new LibraryStore(createMemoryBackend(stored));
    const log = {
        startSeconds: -1,
        destroyed: 0,
        ended: 0,
        saves: [] as boolean[],
        problems: [] as PlayerProblem[],
        timers: new Set<() => void>(),
        intervals: [] as number[],
    };
    const fake = {
        reading: {
            positionSeconds: 0,
            durationSeconds: 100,
        } as Reading,
        broken: false,
        events: undefined as PlayerEvents | undefined,
    };
    const session = startPlayback({
        videoId,
        store,
        createPlayer({startSeconds, events}) {
            log.startSeconds = startSeconds;
            fake.events = events;
            if (readDuringCreate) {
                events.onReady();
            }
            return {
                read() {
                    if (fake.broken) {
                        throw new Error('gone');
                    }
                    return fake.reading;
                },
                destroy() {
                    log.destroyed++;
                    if (fake.broken) {
                        throw new Error('gone');
                    }
                },
            };
        },
        every({callback, milliseconds}) {
            log.intervals.push(milliseconds);
            log.timers.add(callback);
            return () => {
                log.timers.delete(callback);
            };
        },
        onEnded() {
            log.ended++;
        },
        onProblem(problem) {
            log.problems.push(problem);
        },
        onSaveResult(saved) {
            log.saves.push(saved);
        },
    });

    return {
        session,
        log,
        fake,
        emit(state: Parameters<PlayerEvents['onStateChange']>[0], positionSeconds?: number) {
            if (positionSeconds != undefined) {
                fake.reading = {
                    ...fake.reading,
                    positionSeconds,
                };
            }
            fake.events?.onStateChange(state);
        },
        tick(positionSeconds: number) {
            fake.reading = {
                ...fake.reading,
                positionSeconds,
            };
            log.timers.forEach((callback) => callback());
        },
        watch() {
            const state = store.getState();
            return state.status === 'ready' ? state.library.watch[videoId] : undefined;
        },
        duration() {
            const state = store.getState();
            return state.status === 'ready'
                ? state.library.episodes[videoId]?.durationSeconds
                : undefined;
        },
    };
}

describe(startPlayback.name, () => {
    it('resumes at the saved position and saves the duration once ready', () => {
        const test = setup({
            watch: {
                played: false,
                positionSeconds: 30,
            },
        });
        assert.strictEquals(test.log.startSeconds, 30);
        test.emit('cued');
        test.fake.events?.onReady();
        assert.strictEquals(test.duration(), 100);
        assert.strictEquals(test.watch()?.positionSeconds, 30);
        assert.deepEquals(test.log.timers.size, 0);
    });

    it('copes with events before the player exists', () => {
        const test = setup({
            readDuringCreate: true,
        });
        assert.deepEquals(test.log.saves, [true]);
        assert.isUndefined(test.watch());
    });

    it('samples only while playing and saves on pause', () => {
        const test = setup();
        test.emit('unstarted');
        test.emit('playing', 1);
        test.emit('buffering');
        test.emit('playing');
        assert.deepEquals(test.log.intervals, [sampleIntervalMs]);
        test.tick(20);
        assert.strictEquals(test.watch()?.positionSeconds, 20);
        test.emit('paused', 25);
        assert.strictEquals(test.watch()?.positionSeconds, 25);
        assert.strictEquals(test.log.timers.size, 0);
    });

    it('marks played at 95% and keeps the player', () => {
        const test = setup();
        test.emit('playing');
        test.tick(94);
        assert.isFalse(test.watch()?.played);
        test.tick(95);
        assert.isTrue(test.watch()?.played);
        assert.strictEquals(test.log.destroyed, 0);
        assert.strictEquals(test.log.ended, 0);
    });

    it('marks played at the end and reports it, with an unknown duration too', () => {
        const test = setup();
        test.fake.reading = {
            positionSeconds: 0,
            durationSeconds: 0,
        };
        test.emit('playing');
        test.emit('ended', 80);
        assert.deepEquals(test.watch(), {
            played: true,
            positionSeconds: 80,
        });
        assert.strictEquals(test.log.ended, 1);
        assert.strictEquals(test.log.timers.size, 0);
    });

    it('does not report the end when it could not be saved', () => {
        const test = setup({
            stored: JSON.stringify({
                version: 99,
            }),
        });
        assert.strictEquals(test.log.startSeconds, 0);
        test.emit('playing');
        test.emit('ended', 100);
        assert.strictEquals(test.log.ended, 0);
        assert.deepEquals(test.log.saves, [
            false,
            false,
        ]);
    });

    it('saves on request and on stop, then ignores the player', () => {
        const test = setup();
        test.emit('playing');
        test.fake.reading = {
            positionSeconds: 10,
            durationSeconds: 100,
        };
        test.session.persist();
        assert.strictEquals(test.watch()?.positionSeconds, 10);
        test.fake.reading = {
            positionSeconds: 12,
            durationSeconds: 100,
        };
        test.session.stop();
        test.session.stop();
        assert.strictEquals(test.watch()?.positionSeconds, 12);
        assert.strictEquals(test.log.destroyed, 1);
        assert.strictEquals(test.log.timers.size, 0);
        const saves = test.log.saves.length;
        test.emit('ended', 100);
        test.fake.events?.onReady();
        test.fake.events?.onProblem('blocked');
        test.session.persist();
        assert.strictEquals(test.log.saves.length, saves);
        assert.strictEquals(test.log.ended, 0);
        assert.deepEquals(test.log.problems, []);
    });

    it('reports a blocked embed without marking anything', () => {
        const test = setup();
        test.fake.events?.onProblem('blocked');
        assert.deepEquals(test.log.problems, ['blocked']);
        test.session.stop();
        assert.isUndefined(test.watch());
    });

    it('keeps saved progress when the player breaks', () => {
        const test = setup({
            watch: {
                played: false,
                positionSeconds: 30,
            },
        });
        test.emit('playing', 31);
        test.fake.broken = true;
        test.session.stop();
        assert.strictEquals(test.watch()?.positionSeconds, 31);
        assert.strictEquals(test.log.destroyed, 1);
    });
});
