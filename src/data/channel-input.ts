import {isChannelId, isYoutubeUrl, toUrl} from './youtube.js';

/** What someone typed to name a channel, reduced to validated parts. */
export type ChannelInput = {handle: string} | {channelId: string};

const maxInputLength = 200;

/** YouTube handles allow letters and numbers of any script plus `_ - . ·`. */
const handlePattern = /^[\p{L}\p{M}\p{N}_.·-]{1,60}$/u;
const hasLetterOrNumber = /[\p{L}\p{N}]/u;

/** Channel tabs that people copy along with the channel link. */
const channelTabs = new Set([
    'about',
    'community',
    'featured',
    'posts',
    'shorts',
    'streams',
    'videos',
]);

function toHandle(value: string): ChannelInput | undefined {
    return handlePattern.test(value) && hasLetterOrNumber.test(value)
        ? {
              handle: value,
          }
        : undefined;
}

function decodePathSegment(segment: string): string {
    try {
        return decodeURIComponent(segment);
    } catch {
        /** A broken escape stays as is, and its `%` then fails validation. */
        return segment;
    }
}

function parseChannelPath(pathname: string): ChannelInput | undefined {
    const [
        first = '',
        ...rest
    ] = pathname.split('/').filter(Boolean).map(decodePathSegment);
    if (first === 'channel') {
        const [
            channelId = '',
            ...tabs
        ] = rest;
        return isChannelId(channelId) && isTabPath(tabs)
            ? {
                  channelId,
              }
            : undefined;
    }
    return first.startsWith('@') && isTabPath(rest) ? toHandle(first.slice(1)) : undefined;
}

function isTabPath(segments: ReadonlyArray<string>): boolean {
    return segments.length <= 1 && segments.every((segment) => channelTabs.has(segment));
}

/**
 * Accepts `@handle`, `youtube.com/@handle` and `youtube.com/channel/UC…` (with or without a scheme,
 * `www.` or `m.`). Everything else, including video and playlist links, is `undefined`.
 */
export function parseChannelInput(input: string): ChannelInput | undefined {
    const trimmed = input.trim();
    if (trimmed.length > maxInputLength) {
        return undefined;
    } else if (trimmed.startsWith('@')) {
        return toHandle(trimmed.slice(1));
    }
    const url = toUrl(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return url && isYoutubeUrl(url) ? parseChannelPath(url.pathname) : undefined;
}
