/* eslint-disable sonarjs/no-clear-text-protocols -- plain http and ftp are inputs under test */
import {itCases} from '@augment-vir/test';
import {describe} from 'node:test';
import {parseChannelInput} from './channel-input.js';

const channelId = 'UC0123456789_0123456789-';
const handle = {
    handle: 'some.handle',
};

describe(parseChannelInput.name, () => {
    itCases(parseChannelInput, [
        {
            it: 'reads a bare handle',
            input: '  @some.handle ',
            expect: handle,
        },
        {
            it: 'reads a handle link without a scheme',
            input: 'youtube.com/@some.handle',
            expect: handle,
        },
        {
            it: 'normalizes mobile links, tabs and share parameters',
            input: 'http://m.youtube.com/@some.handle/videos?si=abc',
            expect: handle,
        },
        {
            it: 'normalizes www links with a trailing slash',
            input: 'https://WWW.YouTube.com/@some.handle/',
            expect: handle,
        },
        {
            it: 'decodes handles in other scripts',
            input: 'https://www.youtube.com/@%E3%81%82%E3%81%84',
            expect: {
                handle: 'あい',
            },
        },
        {
            it: 'reads a channel link',
            input: `https://www.youtube.com/channel/${channelId}`,
            expect: {
                channelId,
            },
        },
        {
            it: 'reads a channel tab link',
            input: `m.youtube.com/channel/${channelId}/featured`,
            expect: {
                channelId,
            },
        },
        {
            it: 'refuses empty input',
            input: '',
            expect: undefined,
        },
        {
            it: 'refuses overlong input',
            input: `youtube.com/@a?x=${'y'.repeat(200)}`,
            expect: undefined,
        },
        {
            it: 'refuses a handle with path characters',
            input: '@a/b',
            expect: undefined,
        },
        {
            it: 'refuses a dot segment',
            input: '@..',
            expect: undefined,
        },
        {
            it: 'refuses a broken escape',
            input: 'youtube.com/@a%E3',
            expect: undefined,
        },
        {
            it: 'refuses other hosts',
            input: 'https://example.com/@some.handle',
            expect: undefined,
        },
        {
            it: 'refuses video links',
            input: 'https://www.youtube.com/watch?v=abc',
            expect: undefined,
        },
        {
            it: 'refuses short video links',
            input: 'https://youtu.be/abc',
            expect: undefined,
        },
        {
            it: 'refuses playlist links',
            input: 'https://www.youtube.com/playlist?list=abc',
            expect: undefined,
        },
        {
            it: "refuses a channel's playlists tab",
            input: 'youtube.com/@some.handle/playlists',
            expect: undefined,
        },
        {
            it: 'refuses a malformed channel id',
            input: 'youtube.com/channel/UC123',
            expect: undefined,
        },
        {
            it: 'refuses a channel link without an id',
            input: 'youtube.com/channel',
            expect: undefined,
        },
        {
            it: 'refuses extra path segments',
            input: `youtube.com/channel/${channelId}/videos/more`,
            expect: undefined,
        },
        {
            it: 'refuses the home page',
            input: 'youtube.com',
            expect: undefined,
        },
        {
            it: 'refuses plain words',
            input: 'some channel',
            expect: undefined,
        },
    ]);
});
