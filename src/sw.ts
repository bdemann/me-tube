import {clientsClaim} from 'workbox-core';
import {cleanupOutdatedCaches, precacheAndRoute} from 'workbox-precaching';
import {registerRoute} from 'workbox-routing';
import {NetworkFirst} from 'workbox-strategies';

/**
 * The service worker (vite-plugin-pwa `injectManifest`). Static assets are precached and page loads
 * go network first, so the app opens offline but new deploys win when online. index.html is not in
 * the precache (that serves it cache first, old headers and all). The DOM library does not describe
 * a service worker scope, so only the parts used here are typed.
 */
type WorkerScope = {
    skipWaiting: () => Promise<void>;
    addEventListener: (
        type: 'install',
        listener: (event: {waitUntil: (work: Promise<unknown>) => void}) => void,
    ) => void;
};

declare const self: {__WB_MANIFEST: Parameters<typeof precacheAndRoute>[0]};

const worker = self as unknown as WorkerScope;

worker.skipWaiting().catch(() => {});
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

/** Every route is the same single-page shell, so one cache entry serves all of them offline. */
const shellCacheName = 'pages';
const shellPath = '/';

/**
 * The first visit loads before this worker controls the page, so fetch the shell during install.
 * Without it the app would only open offline after a second online visit.
 */
worker.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(shellCacheName).then((cache) => {
            return cache.add(
                new Request(shellPath, {
                    cache: 'reload',
                }),
            );
        }),
    );
});

/**
 * Page loads: network first so new headers and HTML always win; the cached shell only opens when
 * the network is slow or offline. The API and other sites (YouTube) are never cached.
 */
registerRoute(
    ({request, url}) => {
        return (
            request.mode === 'navigate' &&
            url.origin === globalThis.location.origin &&
            !/^\/api(\/|$)/.test(url.pathname)
        );
    },
    new NetworkFirst({
        cacheName: shellCacheName,
        networkTimeoutSeconds: 3,
        plugins: [
            {
                cacheKeyWillBeUsed() {
                    return Promise.resolve(shellPath);
                },
                /** Only HTML may replace the shell, not a file opened directly. */
                cacheWillUpdate({response}) {
                    const isShell =
                        response.ok &&
                        response.headers.get('Content-Type')?.startsWith('text/html');
                    return Promise.resolve(isShell ? response : undefined);
                },
            },
        ],
    }),
);
