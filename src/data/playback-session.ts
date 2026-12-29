import {type LibraryStore} from './library-store.js';
import {readStartSeconds, recordPlayback, type Reading} from './playback.js';

/** How often progress is saved while playing. */
export const sampleIntervalMs = 5000;

export type PlayerState = 'unstarted' | 'cued' | 'buffering' | 'playing' | 'paused' | 'ended';

export type PlayerProblem =
    /** The owner does not allow this video to play outside YouTube. */
    | 'blocked'
    /** Removed, private or otherwise not playable. */
    | 'unavailable'
    /** The YouTube player itself could not be loaded. */
    | 'load-failed';

export type PlayerEvents = {
    onReady: () => void;
    onStateChange: (state: PlayerState) => void;
    onProblem: (problem: PlayerProblem) => void;
};

/** A player that never plays by itself. */
export type Player = {
    read: () => Reading;
    destroy: () => void;
};

export type CreatePlayer = (params: {
    videoId: string;
    startSeconds: number;
    events: PlayerEvents;
}) => Player;

export type PlaybackSession = {
    /** Saves the current progress, for leaving or hiding the page. */
    persist: () => void;
    /** Saves, then removes the player and its timer. Later player events are ignored. */
    stop: () => void;
};

/** Connects one player to the library: resume, sampling, saving and the end of the video. */
export function startPlayback({
    videoId,
    store,
    createPlayer,
    every,
    onEnded,
    onProblem,
    onSaveResult,
}: Readonly<{
    videoId: string;
    store: Pick<LibraryStore, 'getState' | 'update'>;
    createPlayer: CreatePlayer;
    /** Repeats `callback` until the returned function is called. */
    every: (params: {callback: () => void; milliseconds: number}) => () => void;
    /** The video finished and that was saved. */
    onEnded: () => void;
    onProblem: (problem: PlayerProblem) => void;
    onSaveResult: (saved: boolean) => void;
}>): PlaybackSession {
    let started = false;
    let ended = false;
    let stopped = false;
    let stopSampling: (() => void) | undefined;
    let player: Player | undefined;

    function read(): Reading {
        try {
            return (
                player?.read() ?? {
                    positionSeconds: 0,
                    durationSeconds: 0,
                }
            );
        } catch {
            return {
                positionSeconds: 0,
                durationSeconds: 0,
            };
        }
    }

    function persist(): boolean {
        if (stopped) {
            return false;
        }
        const reading = read();
        const result = store.update((library) => {
            return recordPlayback({
                library,
                videoId,
                reading,
                started,
                ended,
            });
        });
        onSaveResult(result.ok);
        return result.ok;
    }

    function pauseSampling(): void {
        stopSampling?.();
        stopSampling = undefined;
    }

    const events: PlayerEvents = {
        onReady() {
            persist();
        },
        onStateChange(state) {
            if (stopped) {
                return;
            } else if (state === 'playing') {
                started = true;
                /** Replaying after the end is a fresh run. */
                ended = false;
                stopSampling ??= every({
                    callback: persist,
                    milliseconds: sampleIntervalMs,
                });
                persist();
            } else if (state === 'ended') {
                pauseSampling();
                ended = true;
                if (persist()) {
                    onEnded();
                }
            } else if (state === 'paused') {
                pauseSampling();
                persist();
            } else if (state !== 'buffering') {
                persist();
            }
        },
        onProblem(problem) {
            if (!stopped) {
                pauseSampling();
                onProblem(problem);
            }
        },
    };

    const loaded = store.getState();
    player = createPlayer({
        videoId,
        startSeconds:
            loaded.status === 'ready'
                ? readStartSeconds({
                      library: loaded.library,
                      videoId,
                  })
                : 0,
        events,
    });

    return {
        persist() {
            persist();
        },
        stop() {
            if (stopped) {
                return;
            }
            pauseSampling();
            persist();
            stopped = true;
            try {
                player.destroy();
            } catch {
                /** A half-loaded player may fail to remove itself; the page drops it anyway. */
            }
        },
    };
}
