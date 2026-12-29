import {parseChannelFeed, type ResolvedChannel} from '../data/channel-feed.js';
import {buildFeedUrl, isYoutubeUrl, toUrl} from '../data/youtube.js';

/** How the Worker reaches YouTube. Tests replace it, so they never touch the network. */
export type Upstream = {
    fetch: (url: string, init: RequestInit) => Promise<Response>;
    timeoutMs: number;
};

export const defaultUpstream: Upstream = {
    /** Wrapped because Workers reject a `fetch` called as a method of another object. */
    fetch(url, init) {
        return fetch(url, init);
    },
    timeoutMs: 8000,
};

/** `not-found` is YouTube's own 404. Everything else that goes wrong is `unavailable`. */
export type UpstreamFailure = 'not-found' | 'unavailable';

export type UpstreamText = {text: string} | {failure: UpstreamFailure};

const maxRedirects = 3;
/** Channel pages run to a couple of megabytes. */
const maxBodyBytes = 5_000_000;

async function readLimitedText(response: Response): Promise<string | undefined> {
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for await (const chunk of response.body ?? []) {
        size += chunk.byteLength;
        if (size > maxBodyBytes) {
            return undefined;
        }
        text += decoder.decode(chunk, {
            stream: true,
        });
    }
    return text + decoder.decode();
}

/** The https URL a redirect points at, only if it stays on YouTube. */
function redirectTarget({response, from}: {response: Response; from: string}): string | undefined {
    const location = response.headers.get('location');
    const target = location ? toUrl(new URL(location, from).href) : undefined;
    return target?.protocol === 'https:' && isYoutubeUrl(target) ? target.href : undefined;
}

/**
 * GETs a YouTube URL as text, following only redirects that stay on YouTube, within one timeout.
 * Build `url` from validated parts, never from a string someone typed.
 */
export async function fetchYoutubeText({
    url,
    upstream,
}: {
    url: string;
    upstream: Readonly<Upstream>;
}): Promise<UpstreamText> {
    const signal = AbortSignal.timeout(upstream.timeoutMs);
    let currentUrl = url;
    try {
        for (let redirects = 0; redirects <= maxRedirects; redirects++) {
            const response = await upstream.fetch(currentUrl, {
                redirect: 'manual',
                signal,
                headers: {
                    'accept-language': 'en-US,en',
                },
            });
            if (response.ok) {
                const text = await readLimitedText(response);
                return text == undefined
                    ? {
                          failure: 'unavailable',
                      }
                    : {
                          text,
                      };
            }
            await response.body?.cancel();
            if (response.status === 404) {
                return {
                    failure: 'not-found',
                };
            }
            const next =
                response.status >= 300 && response.status < 400
                    ? redirectTarget({
                          response,
                          from: currentUrl,
                      })
                    : undefined;
            if (!next) {
                break;
            }
            currentUrl = next;
        }
    } catch {
        /** Timeouts and network errors. Not logged: the URL says what someone watches. */
    }
    return {
        failure: 'unavailable',
    };
}

/** A channel's RSS document, checked to belong to that channel. */
export async function fetchChannelFeed({
    channelId,
    upstream,
}: {
    channelId: string;
    upstream: Readonly<Upstream>;
}): Promise<{xml: string; channel: ResolvedChannel} | {failure: UpstreamFailure}> {
    const result = await fetchYoutubeText({
        url: buildFeedUrl(channelId),
        upstream,
    });
    if ('failure' in result) {
        return result;
    }
    const channel = parseChannelFeed({
        xml: result.text,
        channelId,
    });
    return channel
        ? {
              xml: result.text,
              channel,
          }
        : {
              failure: 'unavailable',
          };
}
