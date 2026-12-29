import {type Episode, type Library} from './library-shapes.js';

/** `-1` is one place earlier (up), `1` one place later (down). */
export type QueueDirection = -1 | 1;

export function isQueued({
    library,
    videoId,
}: Readonly<{library: Readonly<Library>; videoId: string}>): boolean {
    return library.queue.includes(videoId);
}

/** The queued episodes in play order. No feed filter or subscription applies here. */
export function listQueue(library: Readonly<Library>): Episode[] {
    return library.queue.flatMap((videoId) => {
        const episode = library.episodes[videoId];
        return episode ? [episode] : [];
    });
}

/** Appends once. Returns the same library when there is nothing to do. */
export function addToQueue({
    library,
    videoId,
}: Readonly<{library: Readonly<Library>; videoId: string}>): Library {
    if (
        !Object.hasOwn(library.episodes, videoId) ||
        isQueued({
            library,
            videoId,
        })
    ) {
        return library;
    }
    return {
        ...library,
        queue: [
            ...library.queue,
            videoId,
        ],
    };
}

/** Returns the same library when there is nothing to do. */
export function removeFromQueue({
    library,
    videoId,
}: Readonly<{library: Readonly<Library>; videoId: string}>): Library {
    if (
        !isQueued({
            library,
            videoId,
        })
    ) {
        return library;
    }
    return {
        ...library,
        queue: library.queue.filter((id) => id !== videoId),
    };
}

/**
 * Swaps an entry with its neighbor among the listed entries. Returns the same library at either end
 * and for a video that isn't listed.
 */
export function moveInQueue({
    library,
    videoId,
    direction,
}: Readonly<{
    library: Readonly<Library>;
    videoId: string;
    direction: QueueDirection;
}>): Library {
    const listedIds = listQueue(library).map((episode) => episode.id);
    const index = listedIds.indexOf(videoId);
    const neighborId = index < 0 ? undefined : listedIds[index + direction];
    if (!neighborId) {
        return library;
    }
    return {
        ...library,
        queue: library.queue.map((id) => {
            if (id === videoId) {
                return neighborId;
            }
            return id === neighborId ? videoId : id;
        }),
    };
}
