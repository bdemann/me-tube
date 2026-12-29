import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {parseChannelFeed} from './channel-feed.js';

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
