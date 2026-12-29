import {type Episode, type Library} from './library-shapes.js';

/**
 * The episodes of one feed, newest first. Only subscribed channels are in any feed. Without
 * `channelId` it is the combined feed. `include` narrows it further, before any grouping.
 */
export function selectFeedEpisodes({
    library,
    channelId,
    include,
}: Readonly<{
    library: Readonly<Library>;
    channelId?: string | undefined;
    include?: ((episode: Readonly<Episode>) => boolean) | undefined;
}>): Episode[] {
    return (
        Object.values(library.episodes)
            .filter((episode) => {
                return (
                    !!library.channels[episode.channelId]?.isSubscribed &&
                    (!channelId || episode.channelId === channelId) &&
                    (!include || include(episode))
                );
            })
            /** Ties are broken by ID, so the order never changes between renders. */
            .sort((first, second) => {
                return (
                    Date.parse(second.publishedAt) - Date.parse(first.publishedAt) ||
                    first.id.localeCompare(second.id)
                );
            })
    );
}

export type DayGroup = {
    dayKey: string;
    episodes: Episode[];
};

/** Splits an already sorted feed into days. `toDayKey` decides the timezone. */
export function groupByDay({
    episodes,
    toDayKey,
}: Readonly<{
    episodes: ReadonlyArray<Episode>;
    toDayKey: (isoDateTime: string) => string;
}>): DayGroup[] {
    const groups: DayGroup[] = [];
    for (const episode of episodes) {
        const dayKey = toDayKey(episode.publishedAt);
        const last = groups.at(-1);
        if (last?.dayKey === dayKey) {
            last.episodes.push(episode);
        } else {
            groups.push({
                dayKey,
                episodes: [episode],
            });
        }
    }
    return groups;
}

export function isPlayed({
    library,
    videoId,
}: Readonly<{library: Readonly<Library>; videoId: string}>): boolean {
    return !!library.watch[videoId]?.played;
}

/** The videos a "mark all played" of these rows would change. */
export function unplayedIds({
    library,
    episodes,
}: Readonly<{library: Readonly<Library>; episodes: ReadonlyArray<Episode>}>): string[] {
    return episodes
        .map((episode) => episode.id)
        .filter((videoId) => {
            return !isPlayed({
                library,
                videoId,
            });
        });
}

/** Keeps each position. Returns the same library when there is nothing to do. */
export function markPlayed({
    library,
    videoIds,
}: Readonly<{library: Readonly<Library>; videoIds: ReadonlyArray<string>}>): Library {
    const changed = videoIds.filter((videoId) => {
        return (
            Object.hasOwn(library.episodes, videoId) &&
            !isPlayed({
                library,
                videoId,
            })
        );
    });
    if (!changed.length) {
        return library;
    }
    const watch = {
        ...library.watch,
    };
    for (const videoId of changed) {
        watch[videoId] = {
            positionSeconds: watch[videoId]?.positionSeconds ?? 0,
            played: true,
        };
    }
    return {
        ...library,
        watch,
    };
}

/** Also resets progress. Returns the same library when there is nothing to do. */
export function markUnplayed({
    library,
    videoId,
}: Readonly<{library: Readonly<Library>; videoId: string}>): Library {
    if (!Object.hasOwn(library.watch, videoId)) {
        return library;
    }
    const watch = {
        ...library.watch,
    };
    delete watch[videoId];
    return {
        ...library,
        watch,
    };
}

/** `1:02:03` or `4:05`. */
export function formatSeconds(totalSeconds: number): string {
    const whole = Math.floor(totalSeconds);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const seconds = String(whole % 60).padStart(2, '0');
    return hours
        ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
        : `${minutes}:${seconds}`;
}

/** How far into an episode the viewer is. */
export type Progress = {
    positionSeconds: number;
    /** 0 to 1. Absent when the length is unknown. */
    fraction?: number;
};

/** `undefined` for an episode that is played or not started. */
export function readProgress({
    library,
    episode,
}: Readonly<{library: Readonly<Library>; episode: Readonly<Episode>}>): Progress | undefined {
    const state = library.watch[episode.id];
    if (!state || state.played || state.positionSeconds < 1) {
        return undefined;
    }
    return {
        positionSeconds: state.positionSeconds,
        ...(episode.durationSeconds
            ? {
                  fraction: Math.min(state.positionSeconds / episode.durationSeconds, 1),
              }
            : {}),
    };
}
