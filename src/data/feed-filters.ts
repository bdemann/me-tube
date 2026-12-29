import {isPlayed} from './feed.js';
import {type Episode, type Library} from './library-shapes.js';

/**
 * The `include` predicate of `selectFeedEpisodes` for the saved filter settings. An unknown length
 * is never filtered out.
 */
export function createFeedFilter(
    library: Readonly<Library>,
): (episode: Readonly<Episode>) => boolean {
    const {hidePlayed, hideShorts, minimumMinutes} = library.settings;
    return (episode) => {
        const isHiddenPlayed =
            hidePlayed &&
            isPlayed({
                library,
                videoId: episode.id,
            });
        const isTooShort =
            episode.durationSeconds != undefined && episode.durationSeconds < minimumMinutes * 60;
        return !isHiddenPlayed && !(hideShorts && episode.isShort) && !isTooShort;
    };
}

/** The typed minimum length: whole minutes, 0 or blank for off. `undefined` for anything else. */
export function parseMinimumMinutes(text: string): number | undefined {
    const trimmed = text.trim();
    const minutes = Number(trimmed);
    return /^\d*$/.test(trimmed) && Number.isSafeInteger(minutes) ? minutes : undefined;
}
