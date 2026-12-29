/* eslint-disable sonarjs/no-clear-text-protocols -- plain http and ftp are inputs under test */
import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {buildFeedUrl, buildHandlePageUrl, isChannelId, isYoutubeUrl, toUrl} from './youtube.js';

describe('youtube', () => {
    it('recognizes channel ids', () => {
        assert.isTrue(isChannelId('UC0123456789_0123456789-'));
        assert.isFalse(isChannelId('UCshort'));
        assert.isFalse(isChannelId('PL0123456789_0123456789-'));
    });

    it('allows only plain YouTube URLs', () => {
        const allowed = [
            'https://www.youtube.com/x',
            'https://youtube.com/x',
            'http://m.youtube.com/x',
        ];
        const refused = [
            'ftp://www.youtube.com/x',
            'https://youtube.com.example.com/x',
            'https://youtu.be/x',
            'https://user@youtube.com/x',
            'https://:password@youtube.com/x',
            'https://youtube.com:8443/x',
        ];
        assert.isTrue(allowed.every((url) => isYoutubeUrl(new URL(url))));
        assert.isFalse(refused.some((url) => isYoutubeUrl(new URL(url))));
    });

    it('parses URLs without throwing', () => {
        assert.isUndefined(toUrl('not a url'));
        assert.isDefined(toUrl('https://youtube.com'));
    });

    it('builds upstream URLs', () => {
        assert.strictEquals(buildHandlePageUrl('a?b'), 'https://www.youtube.com/@a%3Fb');
        assert.strictEquals(
            buildFeedUrl('UC1'),
            'https://www.youtube.com/feeds/videos.xml?channel_id=UC1',
        );
    });
});
