import {type CreatePlayer, type PlayerState} from '../data/playback-session.js';

/**
 * The official YouTube IFrame API. PRIVACY: it is loaded only when an episode is opened, and
 * nothing about the video is ever logged.
 */
const apiUrl = 'https://www.youtube.com/iframe_api';
const loadTimeoutMs = 20_000;

/** Only the parts of the API used here. */
type YouTubePlayer = {
    getCurrentTime: () => number;
    getDuration: () => number;
    destroy: () => void;
};

type YouTubeApi = {
    Player: new (
        target: HTMLElement,
        options: {
            videoId: string;
            width: string;
            height: string;
            playerVars: Record<string, string | number>;
            events: {
                onReady: () => void;
                onStateChange: (event: {data: number}) => void;
                onError: (event: {data: number}) => void;
            };
        },
    ) => YouTubePlayer;
};

type ApiWindow = typeof globalThis & {
    YT?: Partial<YouTubeApi>;
    onYouTubeIframeAPIReady?: () => void;
};

const playerStates = new Map<number, PlayerState>([
    [
        -1,
        'unstarted',
    ],
    [
        0,
        'ended',
    ],
    [
        1,
        'playing',
    ],
    [
        2,
        'paused',
    ],
    [
        3,
        'buffering',
    ],
    [
        5,
        'cued',
    ],
]);

/** YouTube's error codes for a video whose owner blocks embedding. */
const blockedCodes = new Set([
    101,
    150,
]);

let apiLoad: Promise<YouTubeApi> | undefined;

/** Loads the API script once. A failed load is forgotten, so the next episode tries again. */
function loadApi(): Promise<YouTubeApi> {
    apiLoad ??= new Promise<YouTubeApi>((resolve, reject) => {
        const apiWindow = globalThis as ApiWindow;
        const script = document.createElement('script');
        function fail() {
            globalThis.clearTimeout(timeout);
            script.remove();
            apiLoad = undefined;
            reject(new Error('The YouTube player could not load.'));
        }
        const timeout = globalThis.setTimeout(fail, loadTimeoutMs);
        apiWindow.onYouTubeIframeAPIReady = () => {
            globalThis.clearTimeout(timeout);
            resolve(apiWindow.YT as YouTubeApi);
        };
        script.src = apiUrl;
        script.addEventListener('error', fail);
        document.head.append(script);
    });
    return apiLoad;
}

/** Puts a real YouTube player inside `mount`. It never starts playing by itself. */
export function createYouTubePlayer(mount: HTMLElement): CreatePlayer {
    return ({videoId, startSeconds, events}) => {
        let player: YouTubePlayer | undefined;
        let destroyed = false;

        loadApi()
            .then((api) => {
                if (destroyed) {
                    return;
                }
                /** The API replaces this element with its iframe. */
                const target = document.createElement('div');
                mount.replaceChildren(target);
                player = new api.Player(target, {
                    videoId,
                    width: '100%',
                    height: '100%',
                    playerVars: {
                        rel: 0,
                        autoplay: 0,
                        playsinline: 1,
                        origin: globalThis.location.origin,
                        start: startSeconds,
                    },
                    events: {
                        onReady() {
                            events.onReady();
                        },
                        onStateChange({data}) {
                            const state = playerStates.get(data);
                            if (state) {
                                events.onStateChange(state);
                            }
                        },
                        onError({data}) {
                            events.onProblem(blockedCodes.has(data) ? 'blocked' : 'unavailable');
                        },
                    },
                });
            })
            .catch(() => {
                if (!destroyed) {
                    events.onProblem('load-failed');
                }
            });

        return {
            /** Before `onReady` the getters don't exist yet, which the caller treats as unknown. */
            read() {
                return {
                    positionSeconds: player?.getCurrentTime() || 0,
                    durationSeconds: player?.getDuration() || 0,
                };
            },
            destroy() {
                destroyed = true;
                player?.destroy();
                mount.replaceChildren();
            },
        };
    };
}
