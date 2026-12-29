import {removeDuplicates} from '@augment-vir/common';
import {isoDateTimePattern, type RecentFeed} from './channel-feed.js';
import {
    channelShape,
    currentLibraryVersion,
    episodeShape,
    settingsShape,
    watchStateShape,
    type Channel,
    type Episode,
    type Library,
    type Settings,
    type WatchState,
} from './library-shapes.js';
import {checkShape} from './shape-check.js';
import {isChannelId, isVideoId} from './youtube.js';

const httpsUrlPattern = /^https:\/\/[\w.-]+(:\d+)?\/\S*$/;

export function emptyLibrary(): Library {
    return {
        version: currentLibraryVersion,
        channels: {},
        episodes: {},
        watch: {},
        queue: [],
        settings: {
            hidePlayed: false,
            hideShorts: false,
            minimumMinutes: 0,
        },
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** `JSON.parse` turns `1e999` into `Infinity`, so finiteness is checked apart from the shape. */
function isNonNegative(value: number): boolean {
    return Number.isFinite(value) && value >= 0;
}

function isChannel(value: unknown): value is Channel {
    return checkShape(value, channelShape) && isChannelId(value.id);
}

function isEpisode(value: unknown): value is Episode {
    return (
        checkShape(value, episodeShape) &&
        isVideoId(value.id) &&
        isChannelId(value.channelId) &&
        isoDateTimePattern.test(value.publishedAt) &&
        Number.isFinite(Date.parse(value.publishedAt)) &&
        httpsUrlPattern.test(value.thumbnailUrl) &&
        (value.durationSeconds == undefined ||
            (Number.isFinite(value.durationSeconds) && value.durationSeconds > 0))
    );
}

function isWatchState(value: unknown): value is WatchState {
    return checkShape(value, watchStateShape) && isNonNegative(value.positionSeconds);
}

function isSettings(value: unknown): value is Settings {
    return (
        checkShape(value, settingsShape) &&
        Number.isInteger(value.minimumMinutes) &&
        value.minimumMinutes >= 0
    );
}

/** Describes the first thing wrong with a v1 document, or `undefined` when it is valid. */
function findProblem(raw: Readonly<Record<string, unknown>>): string | undefined {
    const {channels, episodes, watch, queue, settings} = raw;
    const expectedKeys = Object.keys(emptyLibrary());
    if (Object.keys(raw).some((key) => !expectedKeys.includes(key))) {
        return 'unknown field';
    } else if (!isRecord(channels) || !isRecord(episodes) || !isRecord(watch)) {
        return 'missing section';
    } else if (
        !Object.entries(channels).every(
            ([
                id,
                channel,
            ]) => isChannel(channel) && channel.id === id,
        )
    ) {
        return 'bad channel';
    } else if (
        !Object.entries(episodes).every(
            ([
                id,
                episode,
            ]) => {
                return (
                    isEpisode(episode) &&
                    episode.id === id &&
                    Object.hasOwn(channels, episode.channelId)
                );
            },
        )
    ) {
        return 'bad episode';
    } else if (
        !Object.entries(watch).every(
            ([
                id,
                state,
            ]) => {
                return isWatchState(state) && Object.hasOwn(episodes, id);
            },
        )
    ) {
        return 'bad watch state';
    } else if (
        !Array.isArray(queue) ||
        new Set(queue).size !== queue.length ||
        !queue.every((id) => typeof id === 'string' && Object.hasOwn(episodes, id))
    ) {
        return 'bad queue';
    } else if (isSettings(settings)) {
        return undefined;
    } else {
        return 'bad settings';
    }
}

export type LibraryParseResult =
    | {ok: true; library: Library}
    /** `problem` names the broken section only: it never contains library data. */
    | {ok: false; reason: 'malformed' | 'future-version'; problem: string};

/**
 * Reads a stored or imported document. All or nothing: one bad record rejects the whole document,
 * so saving what was read can never silently drop data. Never throws.
 */
export function parseLibrary(text: string): LibraryParseResult {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return {
            ok: false,
            reason: 'malformed',
            problem: 'not JSON',
        };
    }
    if (!isRecord(raw) || typeof raw.version !== 'number') {
        return {
            ok: false,
            reason: 'malformed',
            problem: 'no version',
        };
    } else if (raw.version > currentLibraryVersion) {
        return {
            ok: false,
            reason: 'future-version',
            problem: 'saved by a newer version',
        };
    }
    const problem =
        raw.version === currentLibraryVersion ? findProblem(raw) : 'unsupported version';
    return problem
        ? {
              ok: false,
              reason: 'malformed',
              problem,
          }
        : {
              ok: true,
              library: raw as Library,
          };
}

/** Copies only `keys`, so unknown ones are stripped. */
function pick(value: unknown, keys: ReadonlyArray<string>): unknown {
    return isRecord(value)
        ? Object.fromEntries(Object.entries(value).filter(([key]) => keys.includes(key)))
        : value;
}

const channelKeys = [
    'id',
    'title',
    'isSubscribed',
];
const episodeKeys = [
    'id',
    'channelId',
    'title',
    'publishedAt',
    'thumbnailUrl',
    'isShort',
    'durationSeconds',
];
const watchKeys = [
    'played',
    'positionSeconds',
];

export type SalvagedLibrary = {
    library: Library;
    /** Entries, sections and settings that were left out. Stripped unknown fields don't count. */
    droppedCount: number;
};

/**
 * Keeps whatever is still valid in a current-version document that `parseLibrary` rejects, so one
 * bad record never locks the whole library. Anything else that is unreadable salvages to an empty
 * library. Returns `undefined` for a newer version, which must be left alone. Only for loading
 * storage: imports use the strict `parseLibrary`.
 */
export function salvageLibrary(text: string): SalvagedLibrary | undefined {
    const strict = parseLibrary(text);
    if (strict.ok) {
        return {
            library: strict.library,
            droppedCount: 0,
        };
    } else if (strict.reason === 'future-version') {
        return undefined;
    }
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        raw = undefined;
    }
    const library = emptyLibrary();
    if (!isRecord(raw) || raw.version !== currentLibraryVersion) {
        return {
            library,
            droppedCount: 1,
        };
    }
    let droppedCount = 0;

    function salvageSection<Item>({
        section,
        keys,
        isValid,
    }: Readonly<{
        section: unknown;
        keys: ReadonlyArray<string>;
        isValid: (item: unknown, id: string) => item is Item;
    }>): Record<string, Item> {
        const kept: Record<string, Item> = {};
        if (!isRecord(section)) {
            droppedCount += section === undefined ? 0 : 1;
            return kept;
        }
        for (const [
            id,
            value,
        ] of Object.entries(section)) {
            const item = pick(value, keys);
            if (isValid(item, id)) {
                kept[id] = item;
            } else {
                droppedCount++;
            }
        }
        return kept;
    }

    library.channels = salvageSection({
        section: raw.channels,
        keys: channelKeys,
        isValid(item, id): item is Channel {
            return isChannel(item) && item.id === id;
        },
    });
    library.episodes = salvageSection({
        section: raw.episodes,
        keys: episodeKeys,
        isValid(item, id): item is Episode {
            return (
                isEpisode(item) && item.id === id && Object.hasOwn(library.channels, item.channelId)
            );
        },
    });
    library.watch = salvageSection({
        section: raw.watch,
        keys: watchKeys,
        isValid(item, id): item is WatchState {
            return isWatchState(item) && Object.hasOwn(library.episodes, id);
        },
    });

    if (Array.isArray(raw.queue)) {
        const queue = raw.queue.filter((id): id is string => {
            return typeof id === 'string' && Object.hasOwn(library.episodes, id);
        });
        library.queue = removeDuplicates(queue);
        droppedCount += raw.queue.length - library.queue.length;
    } else if (raw.queue !== undefined) {
        droppedCount++;
    }

    if (isRecord(raw.settings)) {
        for (const key of Object.keys(library.settings)) {
            if (!(key in raw.settings)) {
                continue;
            }
            const candidate = {
                ...library.settings,
                [key]: raw.settings[key],
            };
            if (isSettings(candidate)) {
                library.settings = candidate;
            } else {
                droppedCount++;
            }
        }
    } else if (raw.settings !== undefined) {
        droppedCount++;
    }

    return {
        library,
        droppedCount,
    };
}

/** The JSON for storage and backups. Throws rather than write something `parseLibrary` rejects. */
export function serializeLibrary(library: Readonly<Library>): string {
    const text = JSON.stringify(library);
    const result = parseLibrary(text);
    if (!result.ok) {
        throw new Error(`Invalid library: ${result.problem}`);
    }
    return text;
}

/**
 * Adds a fetched feed. New metadata wins, but a known duration survives a feed without one, and
 * episodes that left the feed stay. A new channel starts subscribed; an existing one keeps
 * `isSubscribed`. Watch state, queue and settings are untouched. Invalid episodes and episodes of
 * other channels are skipped, and an invalid channel ID changes nothing.
 */
export function mergeFeed({
    library,
    feed,
}: Readonly<{library: Readonly<Library>; feed: Readonly<RecentFeed>}>): Library {
    const channel: Channel = {
        id: feed.channelId,
        title: feed.title,
        isSubscribed: library.channels[feed.channelId]?.isSubscribed ?? true,
    };
    if (!isChannel(channel)) {
        return library;
    }
    const episodes = {
        ...library.episodes,
    };
    for (const incoming of feed.episodes) {
        const {durationSeconds, ...metadata} = incoming;
        const duration =
            durationSeconds && durationSeconds > 0
                ? durationSeconds
                : episodes[incoming.id]?.durationSeconds;
        const episode: Episode = {
            ...metadata,
            ...(duration
                ? {
                      durationSeconds: duration,
                  }
                : {}),
        };
        if (episode.channelId === feed.channelId && isEpisode(episode)) {
            episodes[episode.id] = episode;
        }
    }
    return {
        ...library,
        channels: {
            ...library.channels,
            [channel.id]: channel,
        },
        episodes,
    };
}
