import {type Library} from './library-shapes.js';

/** `me-tube-backup-2026-05-04.json` */
export function backupFileName({
    year,
    month,
    day,
}: Readonly<{year: number; month: number; day: number}>): string {
    const date = [
        year,
        month,
        day,
    ]
        .map((part) => String(part).padStart(2, '0'))
        .join('-');
    return `me-tube-backup-${date}.json`;
}

export type LibrarySummary = {
    subscriptions: number;
    episodes: number;
    played: number;
    /** Started but not finished. */
    inProgress: number;
    queued: number;
};

/** What a person is shown before they replace one library with another. */
export function summarizeLibrary(library: Readonly<Library>): LibrarySummary {
    const watched = Object.values(library.watch);
    return {
        subscriptions: Object.values(library.channels).filter((channel) => channel.isSubscribed)
            .length,
        episodes: Object.keys(library.episodes).length,
        played: watched.filter((state) => state.played).length,
        inProgress: watched.filter((state) => !state.played && state.positionSeconds > 0).length,
        queued: library.queue.length,
    };
}
