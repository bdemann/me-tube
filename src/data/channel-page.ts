import {decodeXmlText} from './xml.js';
import {isChannelId, isYoutubeUrl, toUrl} from './youtube.js';

function readAttribute({tag, name}: {tag: string; name: 'rel' | 'type' | 'href'}): string {
    const patterns = {
        rel: /\srel="([^"]*)"/i,
        type: /\stype="([^"]*)"/i,
        href: /\shref="([^"]*)"/i,
    };
    return decodeXmlText(patterns[name].exec(tag)?.[1] ?? '');
}

function channelIdFromFeedHref(href: string): string | undefined {
    const url = toUrl(href);
    if (!url || !isYoutubeUrl(url) || url.pathname !== '/feeds/videos.xml') {
        return undefined;
    }
    const channelId = url.searchParams.get('channel_id') ?? '';
    return isChannelId(channelId) ? channelId : undefined;
}

/** The channel id named by a channel page's RSS discovery `<link>`, if it has a usable one. */
export function findFeedChannelId(html: string): string | undefined {
    for (const [tag] of html.matchAll(/<link\s[^<>]*>/gi)) {
        if (
            readAttribute({
                tag,
                name: 'rel',
            }) === 'alternate' &&
            readAttribute({
                tag,
                name: 'type',
            }) === 'application/rss+xml'
        ) {
            const channelId = channelIdFromFeedHref(
                readAttribute({
                    tag,
                    name: 'href',
                }),
            );
            if (channelId) {
                return channelId;
            }
        }
    }
    return undefined;
}
