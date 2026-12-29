import {parseFeedEpisodes, type RecentFeed} from '../data/channel-feed.js';
import {isChannelId} from '../data/youtube.js';
import {apiError, json} from './responses.js';
import {fetchChannelFeed, type Upstream} from './upstream.js';

/** `GET /api/feed?channelId=`: the recent videos of one channel. */
export async function handleFeed({
    url,
    upstream,
}: {
    url: Readonly<URL>;
    upstream: Readonly<Upstream>;
}): Promise<Response> {
    const channelId = url.searchParams.get('channelId') ?? '';
    if (!isChannelId(channelId)) {
        return apiError({
            status: 400,
            error: 'That is not a channel ID. Remove the channel and add it again.',
        });
    }
    const feed = await fetchChannelFeed({
        channelId,
        upstream,
    });
    if ('failure' in feed) {
        return apiError(
            feed.failure === 'not-found'
                ? {
                      status: 404,
                      error: 'No feed for this channel. It may have been removed from YouTube.',
                  }
                : {
                      status: 502,
                      error: 'YouTube did not answer as expected. Try again in a minute.',
                  },
        );
    }
    const recent: RecentFeed = {
        channelId,
        title: feed.channel.title,
        episodes: parseFeedEpisodes({
            xml: feed.xml,
            channelId,
        }),
    };
    return json(recent);
}
