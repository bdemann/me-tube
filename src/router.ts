import {type FullSpaRoute, PathTree, SpaRouter} from 'spa-router-vir';
import {isVideoId} from './data/youtube.js';

/**
 * Pages: `/` (Feed), `/subscriptions`, `/queue` (the three tabs), `/settings` and `/about` (from
 * the drawer) and `/watch/<videoId>` (the player). Unknown paths are sanitized back to `/`.
 */
const pathTree = new PathTree({
    allowBare: true,
    children: {
        subscriptions: {},
        queue: {},
        settings: {},
        about: {},
        watch: {
            allowBare: true,
            children: {
                ':videoId': {},
            },
        },
    },
});

export type AppPaths = typeof pathTree.PathsType;

export type AppRoute = FullSpaRoute<AppPaths, undefined, undefined>;

export const router = new SpaRouter<AppPaths, undefined, undefined>({
    /** PRIVACY: its "route sanitized" warning would log video IDs. */
    disableWarnings: true,
    sanitizeRoute(rawRoute) {
        const paths = pathTree.sanitizePaths(rawRoute.paths);
        return {
            paths: paths[0] === 'watch' && !isVideoId(paths[1] || '') ? [] : paths,
            search: undefined,
            hash: undefined,
        };
    },
});

export type Screen = 'feed' | 'subscriptions' | 'queue' | 'settings' | 'about' | 'watch';

/** Which screen a route shows. */
export function screenForRoute(route: Readonly<Pick<AppRoute, 'paths'>>): Screen {
    return route.paths[0] || 'feed';
}

/** Goes to a page by its path parts, e.g. `goTo(['queue'])`. */
export function goTo(paths: AppPaths): void {
    router.setRoute({
        paths,
    });
}
