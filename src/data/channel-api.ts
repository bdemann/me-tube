import {apiPaths} from './app-info.js';
import {type RecentFeed, type ResolvedChannel} from './channel-feed.js';
import {isChannelId} from './youtube.js';

/** `error` is shown to people. */
export type ApiResult<Value> = {ok: true; value: Value} | {ok: false; error: string};

/** The Worker's channel routes, as the browser sees them. Neither call ever rejects. */
export type ChannelApi = {
    resolveChannel: (query: string) => Promise<ApiResult<ResolvedChannel>>;
    fetchFeed: (channelId: string) => Promise<ApiResult<RecentFeed>>;
};

const unreachable = 'Could not reach MeTube. Check your connection.';
const unexpected = 'MeTube sent an unexpected answer. Try again in a minute.';

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readChannel(body: Readonly<Record<string, unknown>>): ResolvedChannel | undefined {
    const {id, title} = body;
    return typeof id === 'string' && isChannelId(id) && typeof title === 'string' && title
        ? {
              id,
              title,
          }
        : undefined;
}

/** Each episode is only checked to be an object here: `mergeFeed` validates the rest. */
function readFeed(body: Readonly<Record<string, unknown>>): RecentFeed | undefined {
    const {channelId, title, episodes} = body;
    return typeof channelId === 'string' &&
        typeof title === 'string' &&
        title &&
        Array.isArray(episodes) &&
        episodes.every(isRecord)
        ? {
              channelId,
              title,
              episodes: episodes as RecentFeed['episodes'],
          }
        : undefined;
}

export function createChannelApi(fetchUrl: (url: string) => Promise<Response>): ChannelApi {
    async function get<Value>({
        url,
        read,
    }: Readonly<{
        url: string;
        read: (body: Readonly<Record<string, unknown>>) => Value | undefined;
    }>): Promise<ApiResult<Value>> {
        let response: Response;
        try {
            response = await fetchUrl(url);
        } catch {
            return {
                ok: false,
                error: unreachable,
            };
        }
        let body: unknown;
        try {
            body = await response.json();
        } catch {
            body = undefined;
        }
        const value = response.ok && isRecord(body) ? read(body) : undefined;
        if (value != undefined) {
            return {
                ok: true,
                value,
            };
        }
        return {
            ok: false,
            error: isRecord(body) && typeof body.error === 'string' ? body.error : unexpected,
        };
    }

    return {
        resolveChannel(query) {
            return get({
                url: `${apiPaths.channel}?q=${encodeURIComponent(query)}`,
                read: readChannel,
            });
        },
        fetchFeed(channelId) {
            return get({
                url: `${apiPaths.feed}?channelId=${encodeURIComponent(channelId)}`,
                read: readFeed,
            });
        },
    };
}
