import {defineShape, optionalShape} from 'object-shape-tester';

/**
 * Bump on every breaking change to the stored data (unknown keys are rejected, so adding a field is
 * one) and migrate older versions in `parseLibrary`.
 */
export const currentLibraryVersion = 1;

export const channelShape = defineShape({
    /** `UC…` */
    id: '',
    title: '',
    /** `false` once removed: the channel and its history stay, but feeds and refresh skip it. */
    isSubscribed: false,
});

export type Channel = typeof channelShape.runtimeType;

export const episodeShape = defineShape({
    /** YouTube video ID. */
    id: '',
    channelId: '',
    title: '',
    /** ISO date-time. */
    publishedAt: '',
    thumbnailUrl: '',
    isShort: false,
    /** Absent when unknown. */
    durationSeconds: optionalShape(0),
});

export type Episode = typeof episodeShape.runtimeType;

/** What the viewer did with one video. Kept apart from `Episode` so feed merges never touch it. */
export const watchStateShape = defineShape({
    played: false,
    positionSeconds: 0,
});

export type WatchState = typeof watchStateShape.runtimeType;

export const settingsShape = defineShape({
    hidePlayed: false,
    hideShorts: false,
    /** Whole minutes; 0 turns the filter off. */
    minimumMinutes: 0,
});

export type Settings = typeof settingsShape.runtimeType;

export type Library = {
    version: typeof currentLibraryVersion;
    /** Keyed by channel ID. */
    channels: Record<string, Channel>;
    /** Keyed by video ID. */
    episodes: Record<string, Episode>;
    /** Keyed by video ID. A video without an entry is unplayed, at position 0. */
    watch: Record<string, WatchState>;
    /** Video IDs in play order, without duplicates. */
    queue: string[];
    settings: Settings;
};
