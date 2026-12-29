import {decodeXmlText} from './xml.js';

/** `GET /api/channel` answers with this. */
export type ResolvedChannel = {
    id: string;
    title: string;
};

/**
 * Reads a channel's public RSS document and checks that it belongs to `channelId`. `undefined`
 * means it is not that channel's feed.
 */
export function parseChannelFeed({
    xml,
    channelId,
}: {
    xml: string;
    channelId: string;
}): ResolvedChannel | undefined {
    /** Everything before the first video describes the channel itself. */
    const header = xml.split('<entry>')[0] || '';
    const feedChannelId = /<yt:channelId>([^<]*)<\/yt:channelId>/.exec(header)?.[1];
    const title = decodeXmlText(/<title>([^<]*)<\/title>/.exec(header)?.[1] ?? '').trim();
    /** YouTube writes this particular element both with and without the `UC` prefix. */
    const isSameChannel = feedChannelId === channelId || feedChannelId === channelId.slice(2);

    return header.includes('<feed') && isSameChannel && title
        ? {
              id: channelId,
              title,
          }
        : undefined;
}
