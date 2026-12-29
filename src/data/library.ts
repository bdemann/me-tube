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

const channelIdPattern = /^UC[\w-]{22}$/;
const videoIdPattern = /^[\w-]{11}$/;
const httpsUrlPattern = /^https:\/\/[\w.-]+(:\d+)?\/\S*$/;
const isoDateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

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
    return checkShape(value, channelShape) && channelIdPattern.test(value.id);
}

function isEpisode(value: unknown): value is Episode {
    return (
        checkShape(value, episodeShape) &&
        videoIdPattern.test(value.id) &&
        channelIdPattern.test(value.channelId) &&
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

/** The JSON for storage and backups. Throws rather than write something `parseLibrary` rejects. */
export function serializeLibrary(library: Readonly<Library>): string {
    const text = JSON.stringify(library);
    const result = parseLibrary(text);
    if (!result.ok) {
        throw new Error(`Invalid library: ${result.problem}`);
    }
    return text;
}

/** One channel's recent episodes, as `/api/feed` returns them. */
export type ChannelFeed = {
    channelId: string;
    title: string;
    episodes: ReadonlyArray<Readonly<Episode>>;
};

/**
 * Adds a fetched feed. New metadata wins, but a known duration survives a feed without one, and
 * episodes that left the feed stay. A new channel starts subscribed; an existing one keeps
 * `isSubscribed`. Watch state, queue and settings are untouched. Invalid episodes and episodes of
 * other channels are skipped, and an invalid channel ID changes nothing.
 */
export function mergeFeed({
    library,
    feed,
}: Readonly<{library: Readonly<Library>; feed: Readonly<ChannelFeed>}>): Library {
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
