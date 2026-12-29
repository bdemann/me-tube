/** The only hosts the Worker may fetch from, or accept links to. */
const youtubeHostnames = new Set([
    'www.youtube.com',
    'youtube.com',
    'm.youtube.com',
]);

const channelIdPattern = /^UC[\w-]{22}$/;
const videoIdPattern = /^[\w-]{11}$/;

export function isChannelId(value: string): boolean {
    return channelIdPattern.test(value);
}

export function isVideoId(value: string): boolean {
    return videoIdPattern.test(value);
}

/** True for a parsed URL on a YouTube host with no credentials or custom port. */
export function isYoutubeUrl(url: Readonly<URL>): boolean {
    return (
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        youtubeHostnames.has(url.hostname) &&
        !url.username &&
        !url.password &&
        !url.port
    );
}

/** `new URL` that answers `undefined` instead of throwing. */
export function toUrl(value: string): URL | undefined {
    return URL.canParse(value) ? new URL(value) : undefined;
}

export function buildHandlePageUrl(handle: string): string {
    return `https://www.youtube.com/@${encodeURIComponent(handle)}`;
}

export function buildFeedUrl(channelId: string): string {
    return `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
}
