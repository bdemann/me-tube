import {decodeXmlText} from './xml.js';
import {isVideoId} from './youtube.js';

/** `GET /api/channel` answers with this. */
export type ResolvedChannel = {
    id: string;
    title: string;
};

/** One video in a channel's RSS feed. */
export type FeedEpisode = {
    /** YouTube video ID. */
    id: string;
    channelId: string;
    title: string;
    /** ISO date-time. */
    publishedAt: string;
    thumbnailUrl: string;
    isShort: boolean;
    /** Absent when unknown, which is always the case for YouTube's feeds today. */
    durationSeconds?: number;
};

/** `GET /api/feed` answers with this. */
export type RecentFeed = {
    channelId: string;
    title: string;
    episodes: FeedEpisode[];
};

export const isoDateTimePattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const thumbnailUrlPattern = /^https:\/\/i\d*\.ytimg\.com\/\S+$/;

/** The text of the first `<name>` element that has no attributes. */
function readElement({xml, name}: {xml: string; name: string}): string {
    const open = `<${name}>`;
    const start = xml.indexOf(open);
    const end = xml.indexOf(`</${name}>`, start);
    return start < 0 || end < 0 ? '' : decodeXmlText(xml.slice(start + open.length, end)).trim();
}

/** Every `<name …>` tag, as written. */
function findTags({xml, name}: {xml: string; name: string}): string[] {
    return xml
        .split(`<${name} `)
        .slice(1)
        .map((rest) => ` ${rest.slice(0, rest.indexOf('>'))}`);
}

function readAttribute({tag, name}: {tag: string; name: string}): string | undefined {
    const marker = ` ${name}="`;
    const start = tag.indexOf(marker);
    const end = tag.indexOf('"', start + marker.length);
    return start < 0 || end < 0 ? undefined : decodeXmlText(tag.slice(start + marker.length, end));
}

function readThumbnailUrl({entry, videoId}: {entry: string; videoId: string}): string {
    const url = findTags({
        xml: entry,
        name: 'media:thumbnail',
    })
        .map((tag) => {
            return readAttribute({
                tag,
                name: 'url',
            });
        })
        .find((candidate) => candidate && thumbnailUrlPattern.test(candidate));
    return url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/** Media RSS allows `duration` on `media:content`. */
function readDuration(entry: string): number | undefined {
    return findTags({
        xml: entry,
        name: 'media:content',
    })
        .map((tag) => {
            return Number(
                readAttribute({
                    tag,
                    name: 'duration',
                }),
            );
        })
        .find((seconds) => Number.isFinite(seconds) && seconds > 0);
}

function isShortLink(entry: string): boolean {
    return findTags({
        xml: entry,
        name: 'link',
    }).some((tag) => {
        return (
            readAttribute({
                tag,
                name: 'rel',
            }) === 'alternate' &&
            !!readAttribute({
                tag,
                name: 'href',
            })?.includes('/shorts/')
        );
    });
}

/** `undefined` for an entry that is incomplete or belongs to another channel. */
function parseEntry({
    entry,
    channelId,
}: {
    entry: string;
    channelId: string;
}): FeedEpisode | undefined {
    const id = readElement({
        xml: entry,
        name: 'yt:videoId',
    });
    const title = readElement({
        xml: entry,
        name: 'title',
    });
    const publishedAt = readElement({
        xml: entry,
        name: 'published',
    });
    const isValid =
        isVideoId(id) &&
        !!title &&
        isoDateTimePattern.test(publishedAt) &&
        Number.isFinite(Date.parse(publishedAt)) &&
        readElement({
            xml: entry,
            name: 'yt:channelId',
        }) === channelId;
    if (!isValid) {
        return undefined;
    }
    const durationSeconds = readDuration(entry);
    return {
        id,
        channelId,
        title,
        publishedAt,
        thumbnailUrl: readThumbnailUrl({
            entry,
            videoId: id,
        }),
        isShort: isShortLink(entry),
        ...(durationSeconds
            ? {
                  durationSeconds,
              }
            : {}),
    };
}

/**
 * The videos in a feed already checked by {@link parseChannelFeed}, in feed order. Incomplete, cut
 * off, repeated and other channels' entries are dropped.
 */
export function parseFeedEpisodes({
    xml,
    channelId,
}: {
    xml: string;
    channelId: string;
}): FeedEpisode[] {
    const episodes = new Map<string, FeedEpisode>();
    for (const chunk of xml.split('<entry>').slice(1)) {
        const end = chunk.indexOf('</entry>');
        const episode =
            end < 0
                ? undefined
                : parseEntry({
                      entry: chunk.slice(0, end),
                      channelId,
                  });
        if (episode && !episodes.has(episode.id)) {
            episodes.set(episode.id, episode);
        }
    }
    return [...episodes.values()];
}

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
