import {css, defineElement, html, listen, onDomCreated} from 'element-vir';
import {
    startPlayback,
    type PlaybackSession,
    type PlayerProblem,
} from '../../data/playback-session.js';
import {closePlayer} from '../open-episode.js';
import {getLibraryStore} from '../storage.js';
import {screenStyles} from '../styles.js';
import {createYouTubePlayer} from '../youtube-player.js';

const problemMessages: Readonly<Record<PlayerProblem, string>> = {
    blocked: 'The owner does not allow this video to play outside YouTube.',
    unavailable: 'This video is not available.',
    'load-failed': 'The YouTube player could not load. Check your connection and open it again.',
};

/**
 * One episode in the YouTube player. It saves progress while playing, on pause and when the page is
 * hidden or left, and goes back when the video ends. Render it keyed by `videoId`.
 */
export const PlayerScreen = defineElement<{videoId: string}>()({
    tagName: 'me-player-screen',
    styles: css`
        ${screenStyles}

        .back {
            box-sizing: border-box;
            min-height: 44px;
            margin: 8px 0;
            padding: 0 14px;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
            cursor: pointer;
        }

        .back:focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }

        /* Edge to edge on a phone: YouTube wants a player at least 200px tall. */
        .player {
            aspect-ratio: 16 / 9;
            margin: 0 -16px;
            background: var(--me-border);
        }

        .player iframe {
            display: block;
            width: 100%;
            height: 100%;
            border: 0;
        }

        h2 {
            overflow-wrap: anywhere;
            font-size: 18px;
            line-height: 1.3;
        }

        .channel {
            color: var(--me-muted);
        }

        .error {
            color: var(--me-danger);
        }
    `,
    state() {
        return {
            problem: undefined as PlayerProblem | undefined,
            saveFailed: false,
            runtime: {
                session: undefined as PlaybackSession | undefined,
                removeListeners: undefined as (() => void) | undefined,
            },
        };
    },
    init({state}) {
        function persistWhenHidden() {
            if (document.visibilityState === 'hidden') {
                state.runtime.session?.persist();
            }
        }
        function persist() {
            state.runtime.session?.persist();
        }
        document.addEventListener('visibilitychange', persistWhenHidden);
        globalThis.addEventListener('pagehide', persist);
        state.runtime.removeListeners = () => {
            document.removeEventListener('visibilitychange', persistWhenHidden);
            globalThis.removeEventListener('pagehide', persist);
        };
    },
    cleanup({state}) {
        state.runtime.session?.stop();
        state.runtime.session = undefined;
        state.runtime.removeListeners?.();
    },
    render({inputs, state, updateState}) {
        const stored = getLibraryStore().getState();
        const library = stored.status === 'ready' ? stored.library : undefined;
        const episode = library?.episodes[inputs.videoId];
        const back = html`
            <button type="button" class="back" ${listen('click', () => closePlayer())}>
                ‹ Back
            </button>
        `;
        if (!library || !episode) {
            return html`
                ${back}
                <p class="card">This episode is not in your library.</p>
            `;
        }

        function start(mount: Element) {
            state.runtime.session?.stop();
            state.runtime.session = startPlayback({
                videoId: inputs.videoId,
                store: getLibraryStore(),
                createPlayer: createYouTubePlayer(mount as HTMLElement),
                every({callback, milliseconds}) {
                    const interval = globalThis.setInterval(callback, milliseconds);
                    return () => globalThis.clearInterval(interval);
                },
                onEnded: closePlayer,
                onProblem(problem) {
                    updateState({
                        problem,
                    });
                },
                onSaveResult(saved) {
                    updateState({
                        saveFailed: !saved,
                    });
                },
            });
        }

        return html`
            ${back}
            <div class="player" ${onDomCreated(start)}></div>
            ${state.problem
                ? html`
                      <p class="error" role="alert">${problemMessages[state.problem]}</p>
                  `
                : ''}
            ${state.saveFailed
                ? html`
                      <p class="error" role="alert">Could not save your progress.</p>
                  `
                : ''}
            <h2>${episode.title}</h2>
            <p class="channel">${library.channels[episode.channelId]?.title || ''}</p>
        `;
    },
});
