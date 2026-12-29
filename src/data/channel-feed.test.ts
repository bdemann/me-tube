import {assert} from '@augment-vir/assert';
import {readFileSync} from 'node:fs';
import {describe, it} from 'node:test';
import {parseChannelFeed, parseFeedEpisodes} from './channel-feed.js';

const channelId = 'UC0123456789_0123456789-';

function parse(header: string) {
    return parseChannelFeed({
        xml: `<?xml version="1.0"?><feed>${header}<entry><title>Video</title></entry></feed>`,
        channelId,
    });
}

describe(parseChannelFeed.name, () => {
    it('reads the channel title, with or without the UC prefix', () => {
        for (const id of [
            channelId,
            channelId.slice(2),
        ]) {
            assert.deepEquals(
                parse(`<yt:channelId>${id}</yt:channelId><title> Tom &amp; Co </title>`),
                {
                    id: channelId,
                    title: 'Tom & Co',
                },
            );
        }
    });

    it('refuses another channel, a missing title or id, and non-feeds', () => {
        assert.isUndefined(parse('<yt:channelId>UCother</yt:channelId><title>A</title>'));
        assert.isUndefined(parse(`<yt:channelId>${channelId}</yt:channelId>`));
        assert.isUndefined(parse('<title>A</title>'));
        assert.isUndefined(
            parseChannelFeed({
                xml: `<html><yt:channelId>${channelId}</yt:channelId><title>A</title></html>`,
                channelId,
            }),
        );
        assert.isUndefined(
            parseChannelFeed({
                xml: '',
                channelId,
            }),
        );
    });
});

const fixture = readFileSync(new URL('fixtures/channel-feed.xml', import.meta.url), 'utf8');

function parseEntries(entries: string) {
    return parseFeedEpisodes({
        xml: `<feed>${entries}</feed>`,
        channelId,
    });
}

function makeEntry(extra: string) {
    return `<entry><yt:videoId>abcdefghijk</yt:videoId><yt:channelId>${channelId}</yt:channelId><title>A</title><published>2026-01-01T00:00:00Z</published>${extra}</entry>`;
}

const fallbackThumbnail = 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg';
const minimalEpisode = {
    id: 'abcdefghijk',
    channelId,
    title: 'A',
    publishedAt: '2026-01-01T00:00:00Z',
    thumbnailUrl: fallbackThumbnail,
    isShort: false,
};

describe(parseFeedEpisodes.name, () => {
    it('reads videos and Shorts, dropping repeated and invalid entries', () => {
        assert.deepEquals(
            parseFeedEpisodes({
                xml: fixture,
                channelId,
            }),
            [
                {
                    id: 'regular_001',
                    channelId,
                    title: `Tom & Jerry: "Part" <1> 'x'`,
                    publishedAt: '2026-01-05T12:00:00+00:00',
                    thumbnailUrl: 'https://i3.ytimg.com/vi/regular_001/hqdefault.jpg',
                    isShort: false,
                },
                {
                    id: 'short-vid-2',
                    channelId,
                    title: 'A short one',
                    publishedAt: '2026-01-04T08:30:00+00:00',
                    thumbnailUrl: 'https://i3.ytimg.com/vi/short-vid-2/hqdefault.jpg',
                    isShort: true,
                },
            ],
        );
    });

    it('answers an empty or cut off feed with no episodes', () => {
        assert.deepEquals(parseEntries(''), []);
        assert.deepEquals(parseEntries(makeEntry('').replace('</entry>', '')), []);
        assert.deepEquals(parseEntries('<entry></entry>'), []);
    });

    it('keeps a duration only when the feed has a positive one', () => {
        assert.deepEquals(parseEntries(makeEntry('<media:content duration="95"/>')), [
            {
                ...minimalEpisode,
                durationSeconds: 95,
            },
        ]);
        for (const duration of [
            '0',
            '-4',
            'long',
            'Infinity',
        ]) {
            assert.deepEquals(parseEntries(makeEntry(`<media:content duration="${duration}"/>`)), [
                minimalEpisode,
            ]);
        }
    });

    it('builds the thumbnail URL when the feed has no usable one', () => {
        for (const thumbnail of [
            '',
            '<media:thumbnail width="1"/>',
            '<media:thumbnail url="https://example.com/a.jpg"/>',
            '<media:thumbnail url="https://i.ytimg.com/unterminated/>',
        ]) {
            assert.deepEquals(parseEntries(makeEntry(thumbnail)), [minimalEpisode]);
        }
    });
});
