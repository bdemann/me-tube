import {AboutPage, BottomNav, SlideDrawer} from '@bdemann/app-kit/ui';
import {css, defineElement, html, listen, repeat, type HtmlInterpolation} from 'element-vir';
import {apiPaths, appName, repoUrl} from '../../data/app-info.js';
import {goTo, router, screenForRoute, type AppRoute, type Screen} from '../../router.js';
import {buildInfo} from '../build-info.js';
import {getLibraryStore} from '../storage.js';
import {getSubscriptions} from '../subscriptions.js';
import {FeedScreen} from './feed-screen.element.js';
import {PlayerScreen} from './player-screen.element.js';
import {QueueScreen} from './queue-screen.element.js';
import {SettingsScreen} from './settings-screen.element.js';
import {SubscriptionsScreen} from './subscriptions-screen.element.js';

/** Add a tab here (id, label, href, icon path, route) and it shows up in the bottom nav. */
const navTabs = [
    {
        id: 'feed',
        label: 'Feed',
        href: '/',
        paths: [] as const,
        /** Material "view_agenda". */
        iconPath:
            'M20 13H3c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h17c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zm0-10H3c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h17c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1z',
    },
    {
        id: 'subscriptions',
        label: 'Subscriptions',
        href: '/subscriptions',
        paths: ['subscriptions'] as const,
        /** Material "subscriptions". */
        iconPath:
            'M20 8H4V6h16v2zm-2-6H6v2h12V2zm4 10v8c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2v-8c0-1.1.9-2 2-2h16c1.1 0 2 .9 2 2zm-6 4-6-3.27v6.53L16 16z',
    },
    {
        id: 'queue',
        label: 'Queue',
        href: '/queue',
        paths: ['queue'] as const,
        /** Material "playlist_play". */
        iconPath: 'M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z',
    },
];

async function fetchLatestCommit(): Promise<string | undefined> {
    try {
        const response = await fetch(apiPaths.health, {
            cache: 'no-store',
        });
        const body = (await response.json()) as {commit?: unknown};
        return typeof body.commit === 'string' ? body.commit : undefined;
    } catch {
        return undefined;
    }
}

function renderScreen({
    screen,
    videoId,
}: Readonly<{screen: Screen; videoId: string}>): HtmlInterpolation {
    if (screen === 'watch') {
        /** Keyed, so another video gets a fresh player. */
        return repeat(
            [videoId],
            (id) => id,
            (id) => {
                return html`
                    <${PlayerScreen.assign({
                        videoId: id,
                    })}></${PlayerScreen}>
                `;
            },
        );
    } else if (screen === 'subscriptions') {
        return html`
            <${SubscriptionsScreen}></${SubscriptionsScreen}>
        `;
    } else if (screen === 'queue') {
        return html`
            <${QueueScreen}></${QueueScreen}>
        `;
    } else if (screen === 'settings') {
        return html`
            <${SettingsScreen}></${SettingsScreen}>
        `;
    } else if (screen === 'about') {
        return html`
            <${AboutPage.assign({
                appName,
                logoUrl: '/icon-192.png',
                repoUrl,
                buildInfo,
                fetchLatestCommit,
                links: [],
            })}></${AboutPage}>
        `;
    } else {
        return html`
            <${FeedScreen}></${FeedScreen}>
        `;
    }
}

const storageProblems = {
    salvaged:
        'Some saved data could not be read and was set aside; the rest of your library is intact.',
    'future-version':
        'Your library was saved by a newer version of MeTube. Reload to update; nothing was changed.',
    'read-failed': 'This browser is blocking storage, so MeTube cannot save your library.',
} as const;

export const MeTubeApp = defineElement()({
    tagName: 'me-tube-app',
    styles: css`
        :host {
            display: block;
            box-sizing: border-box;
            max-width: 560px;
            margin: 0 auto;
            padding: 8px 16px 32px;
            padding-left: max(16px, env(safe-area-inset-left));
            padding-right: max(16px, env(safe-area-inset-right));
            /* Room for the fixed bottom nav (56px bar plus the home indicator). */
            padding-bottom: calc(80px + env(safe-area-inset-bottom));
            color: var(--me-text);
        }

        header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            min-height: 52px;
            padding-top: env(safe-area-inset-top);
        }

        h1 {
            margin: 0;
            font-size: 22px;
        }

        .storage-problem {
            margin: 8px 0;
            padding: 12px 16px;
            border: 2px solid var(--me-focus);
            border-radius: 14px;
            background: var(--me-surface);
        }

        .menu-button {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 44px;
            min-height: 44px;
            padding: 0;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            cursor: pointer;
        }

        .menu-button svg {
            width: 24px;
            height: 24px;
            fill: currentColor;
        }

        .drawer-content {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .drawer-content button {
            min-height: 44px;
            padding: 0 14px;
            border: 1px solid var(--me-border);
            border-radius: 8px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
            text-align: left;
            cursor: pointer;
        }

        :is(button, a):focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }
    `,
    state() {
        return {
            route: router.readCurrentRoute() as AppRoute,
            menuOpen: false,
            runtime: {
                removeRouteListener: undefined as (() => void) | undefined,
                removeLibraryListener: undefined as (() => void) | undefined,
            },
            /** Bumped on library changes, to re-render the storage notice. */
            libraryRevision: 0,
        };
    },
    init({state, updateState}) {
        /** Cached data renders right away; each channel merges in as it answers. */
        void getSubscriptions().refreshOnLaunch();
        state.runtime.removeLibraryListener = getLibraryStore().subscribe(() => {
            updateState({
                libraryRevision: state.libraryRevision + 1,
            });
        });
        state.runtime.removeRouteListener = router.listen(false, (route) => {
            updateState({
                route,
                menuOpen: false,
            });
            globalThis.scrollTo(0, 0);
        });
    },
    cleanup({state}) {
        state.runtime.removeRouteListener?.();
        state.runtime.removeLibraryListener?.();
    },
    render({state, updateState}) {
        const screen = screenForRoute(state.route);
        const library = getLibraryStore().getState();
        const storageProblem =
            library.status === 'unreadable'
                ? storageProblems[library.reason]
                : library.salvaged
                  ? storageProblems.salvaged
                  : undefined;
        return html`
            <header>
                <h1>${appName}</h1>
                <button
                    type="button"
                    class="menu-button"
                    aria-label="Menu"
                    aria-expanded=${state.menuOpen ? 'true' : 'false'}
                    aria-haspopup="dialog"
                    ${listen('click', () => {
                        updateState({
                            menuOpen: true,
                        });
                    })}
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
                    </svg>
                </button>
            </header>
            ${storageProblem
                ? html`
                      <p class="storage-problem" role="alert">${storageProblem}</p>
                  `
                : ''}
            <main>
                ${renderScreen({
                    screen,
                    videoId: state.route.paths[1] || '',
                })}
            </main>
            <${BottomNav.assign({
                tabs: navTabs,
                currentId: screen,
            })}
                ${listen(BottomNav.events.tabSelected, (event) => {
                    const tab = navTabs.find((candidate) => candidate.id === event.detail);
                    if (tab) {
                        goTo([...tab.paths]);
                    }
                })}
            ></${BottomNav}>
            <${SlideDrawer.assign({
                open: state.menuOpen,
                label: 'Menu',
            })}
                ${listen(SlideDrawer.events.closeRequested, () => {
                    updateState({
                        menuOpen: false,
                    });
                })}
            >
                <div class="drawer-content">
                    <button data-drawer-close ${listen('click', () => goTo(['settings']))}>
                        Settings
                    </button>
                    <button data-drawer-close ${listen('click', () => goTo(['about']))}>
                        About
                    </button>
                </div>
            </${SlideDrawer}>
        `;
    },
});
