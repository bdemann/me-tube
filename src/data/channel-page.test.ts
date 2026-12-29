import {itCases} from '@augment-vir/test';
import {describe} from 'node:test';
import {findFeedChannelId} from './channel-page.js';

const channelId = 'UC0123456789_0123456789-';
const feed = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

function link(href: string): string {
    return `<link rel="alternate" type="application/rss+xml" title="RSS" href="${href}">`;
}

describe(findFeedChannelId.name, () => {
    itCases(findFeedChannelId, [
        {
            it: 'reads the discovery link among others',
            input: `<head><link rel="canonical" href="x"><link rel="alternate" href="y">${link(feed)}</head>`,
            expect: channelId,
        },
        {
            it: 'finds nothing without a discovery tag',
            input: `<head><meta content="${channelId}"><a href="${feed}">RSS</a></head>`,
            expect: undefined,
        },
        {
            it: 'ignores a feed on another host',
            input: link(`https://example.com/feeds/videos.xml?channel_id=${channelId}`),
            expect: undefined,
        },
        {
            it: 'ignores another path',
            input: link(`https://www.youtube.com/other?channel_id=${channelId}`),
            expect: undefined,
        },
        {
            it: 'ignores a playlist feed',
            input: link('https://www.youtube.com/feeds/videos.xml?playlist_id=PL1'),
            expect: undefined,
        },
        {
            it: 'ignores a link without an address',
            input: '<link rel="alternate" type="application/rss+xml">',
            expect: undefined,
        },
    ]);
});
