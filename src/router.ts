import {type FullSpaRoute, PathTree, SpaRouter} from 'spa-router-vir';

/**
 * Pages: `/` (Feed), `/subscriptions`, `/queue` (the three tabs), `/settings` and `/about` (from
 * the drawer). Unknown paths are sanitized back to `/`.
 */
const pathTree = new PathTree({
    allowBare: true,
    children: {
        subscriptions: {},
        queue: {},
        settings: {},
        about: {},
    },
});

export type AppPaths = typeof pathTree.PathsType;

export type AppRoute = FullSpaRoute<AppPaths, undefined, undefined>;

export const router = new SpaRouter<AppPaths, undefined, undefined>({
    sanitizeRoute(rawRoute) {
        return {
            paths: pathTree.sanitizePaths(rawRoute.paths),
            search: undefined,
            hash: undefined,
        };
    },
});

export type Screen = 'feed' | 'subscriptions' | 'queue' | 'settings' | 'about';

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
