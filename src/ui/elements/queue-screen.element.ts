import {css, defineElement, html, listen, repeat} from 'element-vir';
import {isPlayed, readProgress} from '../../data/feed.js';
import {type Episode, type Library} from '../../data/library-shapes.js';
import {listQueue, moveInQueue, removeFromQueue, type QueueDirection} from '../../data/queue.js';
import {openEpisode} from '../open-episode.js';
import {getLibraryStore} from '../storage.js';
import {screenStyles} from '../styles.js';
import {EpisodeRow} from './episode-row.element.js';
import {formatDate} from './feed-screen.element.js';

/** The saved queue, in order. It ignores the feed filters and subscriptions. */
export const QueueScreen = defineElement()({
    tagName: 'me-queue-screen',
    styles: css`
        ${screenStyles}

        ol {
            display: flex;
            flex-direction: column;
            gap: 20px;
            margin: 0;
            padding: 0;
            list-style: none;
        }

        .controls {
            display: flex;
            gap: 8px;
            margin-top: 8px;
        }

        .controls button {
            box-sizing: border-box;
            min-width: 44px;
            min-height: 44px;
            padding: 0 14px;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
            cursor: pointer;
        }

        .controls button:focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }

        .controls button[aria-disabled='true'] {
            cursor: default;
            opacity: 0.4;
        }

        .controls .remove {
            margin-left: auto;
        }

        .error {
            color: var(--me-danger);
        }
    `,
    state() {
        return {
            error: '',
            /** Bumped on library changes, to re-render. */
            revision: 0,
            runtime: {
                removeListener: undefined as (() => void) | undefined,
            },
        };
    },
    init({state, updateState}) {
        state.runtime.removeListener = getLibraryStore().subscribe(() => {
            updateState({
                revision: state.revision + 1,
            });
        });
    },
    cleanup({state}) {
        state.runtime.removeListener?.();
    },
    render({state, updateState, host}) {
        const stored = getLibraryStore().getState();
        if (stored.status !== 'ready') {
            return html`
                <h2>Queue</h2>
                <p class="card">Your queue is not available.</p>
            `;
        }
        const {library} = stored;
        const episodes = listQueue(library);

        /** Re-rendering moves or drops rows, so keyboard focus is put back afterwards. */
        async function save({
            change,
            focus,
        }: Readonly<{
            change: (current: Readonly<Library>) => Library;
            focus: string | undefined;
        }>): Promise<void> {
            const result = getLibraryStore().update(change);
            updateState({
                error: result.ok ? '' : 'Could not save to this browser. Nothing was changed.',
            });
            await host.updateComplete;
            if (focus) {
                host.shadowRoot.querySelector<HTMLElement>(focus)?.focus();
            }
        }

        function move({videoId, direction}: {videoId: string; direction: QueueDirection}) {
            void save({
                change(current) {
                    return moveInQueue({
                        library: current,
                        videoId,
                        direction,
                    });
                },
                focus: `li[data-video-id="${videoId}"] .${direction < 0 ? 'up' : 'down'}`,
            });
        }

        function remove(videoId: string) {
            const index = episodes.findIndex((episode) => episode.id === videoId);
            const neighbor = episodes[index + 1] || episodes[index - 1];
            void save({
                change(current) {
                    return removeFromQueue({
                        library: current,
                        videoId,
                    });
                },
                focus: neighbor ? `li[data-video-id="${neighbor.id}"] .remove` : undefined,
            });
        }

        function renderEntry(episode: Episode, index: number) {
            return html`
                <li data-video-id=${episode.id}>
                    <${EpisodeRow.assign({
                        details: {
                            title: episode.title,
                            channelTitle: library.channels[episode.channelId]?.title || '',
                            dateText: formatDate(episode.publishedAt),
                            thumbnailUrl: episode.thumbnailUrl,
                            durationSeconds: episode.durationSeconds,
                            played: isPlayed({
                                library,
                                videoId: episode.id,
                            }),
                            progress: readProgress({
                                library,
                                episode,
                            }),
                        },
                        actions: [],
                        menuOpen: false,
                    })}
                        ${listen(EpisodeRow.events.openRequested, () => {
                            openEpisode(episode.id);
                        })}
                    ></${EpisodeRow}>
                    <div class="controls">
                        <button
                            type="button"
                            aria-label=${`Play ${episode.title}`}
                            ${listen('click', () => {
                                openEpisode(episode.id);
                            })}
                        >
                            ▶ Play
                        </button>
                        <button
                            type="button"
                            class="up"
                            aria-label=${`Move up ${episode.title}`}
                            aria-disabled=${index === 0 ? 'true' : 'false'}
                            ${listen('click', () => {
                                move({
                                    videoId: episode.id,
                                    direction: -1,
                                });
                            })}
                        >
                            ↑
                        </button>
                        <button
                            type="button"
                            class="down"
                            aria-label=${`Move down ${episode.title}`}
                            aria-disabled=${index === episodes.length - 1 ? 'true' : 'false'}
                            ${listen('click', () => {
                                move({
                                    videoId: episode.id,
                                    direction: 1,
                                });
                            })}
                        >
                            ↓
                        </button>
                        <button
                            type="button"
                            class="remove"
                            aria-label=${`Remove ${episode.title} from queue`}
                            ${listen('click', () => {
                                remove(episode.id);
                            })}
                        >
                            Remove
                        </button>
                    </div>
                </li>
            `;
        }

        return html`
            <h2>Queue</h2>
            ${state.error
                ? html`
                      <p class="error" role="alert">${state.error}</p>
                  `
                : ''}
            ${episodes.length
                ? html`
                      <ol>
                          ${repeat(episodes, (episode) => episode.id, renderEntry)}
                      </ol>
                  `
                : html`
                      <p class="card">Your queue is empty.</p>
                  `}
        `;
    },
});
