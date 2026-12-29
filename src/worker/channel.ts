import {parseChannelInput} from '../data/channel-input.js';
import {findFeedChannelId} from '../data/channel-page.js';
import {buildHandlePageUrl} from '../data/youtube.js';
import {apiError, json} from './responses.js';
import {fetchChannelFeed, fetchYoutubeText, type Upstream} from './upstream.js';

const invalidInput = {
    status: 400,
    error: 'Enter a channel @handle, a youtube.com/@handle link or a youtube.com/channel/UC… link. Video and playlist links do not work.',
};
const notFound = {
    status: 404,
    error: 'No such channel on YouTube. Check the spelling, or it may have been removed.',
};
const unavailable = {
    status: 502,
    error: 'YouTube did not answer as expected. Try again in a minute.',
};

/** `GET /api/channel?q=`: the id and title of the channel someone typed. */
export async function handleChannel({
    url,
    upstream,
}: {
    url: Readonly<URL>;
    upstream: Readonly<Upstream>;
}): Promise<Response> {
    const input = parseChannelInput(url.searchParams.get('q') ?? '');
    if (!input) {
        return apiError(invalidInput);
    }

    let channelId: string;
    if ('channelId' in input) {
        channelId = input.channelId;
    } else {
        const page = await fetchYoutubeText({
            url: buildHandlePageUrl(input.handle),
            upstream,
        });
        if ('failure' in page) {
            return apiError(page.failure === 'not-found' ? notFound : unavailable);
        }
        const discovered = findFeedChannelId(page.text);
        if (!discovered) {
            return apiError(unavailable);
        }
        channelId = discovered;
    }

    const feed = await fetchChannelFeed({
        channelId,
        upstream,
    });
    if ('failure' in feed) {
        /** After a handle page named this channel, a missing feed is YouTube's fault. */
        return apiError(
            feed.failure === 'not-found' && 'channelId' in input ? notFound : unavailable,
        );
    }
    return json(feed.channel);
}
