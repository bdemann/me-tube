import {goTo, router} from '../router.js';

/** Marks the history entry of a player opened from inside the app, so "back" is safe. */
type PlayerHistoryState = {fromApp?: boolean} | null | undefined;

/** The one way into the player. It only opens it: playing is always the viewer's tap. */
export function openEpisode(videoId: string): void {
    goTo([
        'watch',
        videoId,
    ]);
    globalThis.history.replaceState(
        {
            fromApp: true,
        },
        '',
    );
}

/** Returns to where the episode was opened from, or to the feed for a player opened by its URL. */
export function closePlayer(): void {
    if ((globalThis.history.state as PlayerHistoryState)?.fromApp) {
        globalThis.history.back();
    } else {
        router.setRoute(
            {
                paths: [],
            },
            {
                replace: true,
            },
        );
    }
}
