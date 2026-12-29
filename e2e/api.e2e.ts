import {expect} from '@playwright/test';
import {test} from './fixtures.ts';

/** Only refusals, which the Worker answers without calling YouTube. */
test('the channel lookup refuses links that are not channels', async ({request}) => {
    const response = await request.get('/api/channel?q=example.com');
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({
        ok: false,
    });
});

test('the feed refuses a bad channel ID', async ({request}) => {
    const response = await request.get('/api/feed?channelId=nope');
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({
        ok: false,
    });
});
