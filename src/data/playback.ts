import {type Library, type WatchState} from './library-shapes.js';

/** An episode counts as played once this much of it has been watched. */
export const playedFraction = 0.95;

/** What the player reports at one moment. 0 means it doesn't know yet. */
export type Reading = {
    positionSeconds: number;
    durationSeconds: number;
};

/** Where to start: the saved position of an unfinished episode, else 0 (a played one replays). */
export function readStartSeconds({
    library,
    videoId,
}: Readonly<{library: Readonly<Library>; videoId: string}>): number {
    const state = library.watch[videoId];
    return !state || state.played ? 0 : Math.floor(state.positionSeconds);
}

function toWholeSeconds(value: number): number | undefined {
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

/** Returns the same library when there is nothing to do. */
export function saveDuration({
    library,
    videoId,
    durationSeconds,
}: Readonly<{library: Readonly<Library>; videoId: string; durationSeconds: number}>): Library {
    const episode = library.episodes[videoId];
    const duration = Number.isFinite(durationSeconds) ? Math.round(durationSeconds) : 0;
    if (!episode || duration <= 0 || episode.durationSeconds === duration) {
        return library;
    }
    return {
        ...library,
        episodes: {
            ...library.episodes,
            [videoId]: {
                ...episode,
                durationSeconds: duration,
            },
        },
    };
}

function nextWatchState({
    previous,
    reading,
    durationSeconds,
    ended,
}: Readonly<{
    previous: Readonly<WatchState> | undefined;
    reading: Readonly<Reading>;
    durationSeconds: number | undefined;
    ended: boolean;
}>): WatchState | undefined {
    /** A player that knows neither is gone or not ready: its 0 must not overwrite progress. */
    const unavailable = !reading.positionSeconds && !reading.durationSeconds;
    const position = unavailable ? undefined : toWholeSeconds(reading.positionSeconds);
    if (position == undefined && !ended) {
        return undefined;
    }
    const reachedThreshold =
        !!durationSeconds && reading.positionSeconds >= durationSeconds * playedFraction;
    return {
        positionSeconds: position ?? previous?.positionSeconds ?? 0,
        /** Only "Mark unplayed" takes `played` away again. */
        played: ended || reachedThreshold || !!previous?.played,
    };
}

/**
 * Saves what the player knows: the duration whenever it has one, and the progress once the video
 * has actually played (opening an episode is not watching it). Returns the same library when there
 * is nothing to do.
 */
export function recordPlayback({
    library,
    videoId,
    reading,
    started,
    ended,
}: Readonly<{
    library: Readonly<Library>;
    videoId: string;
    reading: Readonly<Reading>;
    started: boolean;
    ended: boolean;
}>): Library {
    const withDuration = saveDuration({
        library,
        videoId,
        durationSeconds: reading.durationSeconds,
    });
    const episode = withDuration.episodes[videoId];
    if (!episode || (!started && !ended)) {
        return withDuration;
    }
    const previous = withDuration.watch[videoId];
    const next = nextWatchState({
        previous,
        reading,
        durationSeconds: reading.durationSeconds || episode.durationSeconds,
        ended,
    });
    if (
        !next ||
        (previous?.played === next.played && previous.positionSeconds === next.positionSeconds)
    ) {
        return withDuration;
    }
    return {
        ...withDuration,
        watch: {
            ...withDuration.watch,
            [videoId]: next,
        },
    };
}
