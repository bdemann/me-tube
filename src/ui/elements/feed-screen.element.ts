import {
    calculateRelativeDate,
    createFullDate,
    getNowInUserTimezone,
    toLocaleString,
    toSimpleDatePartString,
    userTimezone,
} from 'date-vir';
import {css, defineElement, html, listen} from 'element-vir';
import {createFeedFilter} from '../../data/feed-filters.js';
import {
    groupByDay,
    isPlayed,
    markPlayed,
    markUnplayed,
    readProgress,
    selectFeedEpisodes,
    unplayedIds,
} from '../../data/feed.js';
import {type Episode, type Library} from '../../data/library-shapes.js';
import {addToQueue, isQueued, removeFromQueue} from '../../data/queue.js';
import {subscribedChannels} from '../../data/subscriptions.js';
import {goTo} from '../../router.js';
import {openEpisode} from '../open-episode.js';
import {getLibraryStore} from '../storage.js';
import {screenStyles} from '../styles.js';
import {getSubscriptions} from '../subscriptions.js';
import {EpisodeRow, type RowAction} from './episode-row.element.js';

/** Kept while the app is open, so leaving the feed and coming back shows the same channel. */
let lastChannelId = '';

function toDayKey(isoDateTime: string): string {
    return toSimpleDatePartString(createFullDate(isoDateTime, userTimezone));
}

export function formatDate(isoDateTime: string): string {
    const date = createFullDate(isoDateTime, userTimezone);
    return toLocaleString(date, {
        month: 'short',
        day: 'numeric',
        ...(date.year === getNowInUserTimezone().year
            ? {}
            : {
                  year: 'numeric',
              }),
    });
}

/** `Today`, `Yesterday` or the weekday and date. */
function formatDay(isoDateTime: string): string {
    const today = getNowInUserTimezone();
    const dayKey = toDayKey(isoDateTime);
    if (dayKey === toSimpleDatePartString(today)) {
        return 'Today';
    } else if (
        dayKey ===
        toSimpleDatePartString(
            calculateRelativeDate(today, {
                days: -1,
            }),
        )
    ) {
        return 'Yesterday';
    }
    const date = createFullDate(isoDateTime, userTimezone);
    return toLocaleString(date, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        ...(date.year === today.year
            ? {}
            : {
                  year: 'numeric',
              }),
    });
}

const saveFailed = 'Could not save to this browser. Nothing was changed.';

export const FeedScreen = defineElement()({
    tagName: 'me-feed-screen',
    styles: css`
        ${screenStyles}

        select,
        button {
            box-sizing: border-box;
            min-height: 44px;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
        }

        button {
            padding: 0 14px;
            cursor: pointer;
        }

        button:disabled {
            cursor: default;
            opacity: 0.6;
        }

        :is(button, select, a):focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }

        .toolbar {
            display: flex;
            gap: 8px;
        }

        select {
            flex: 1;
            min-width: 0;
            padding: 0 8px;
        }

        .primary {
            border-color: var(--me-accent);
            background: var(--me-accent);
            color: var(--me-on-accent);
        }

        .confirm {
            display: flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 12px;
        }

        .confirm p {
            flex-basis: 100%;
            color: var(--me-text);
        }

        .caught-up {
            margin-top: 12px;
            color: var(--me-muted);
        }

        .error {
            color: var(--me-danger);
        }

        h3 {
            margin: 16px 0 8px;
            color: var(--me-muted);
            font-size: 15px;
        }

        ul {
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin: 0;
            padding: 0;
            list-style: none;
        }

        a {
            color: var(--me-accent);
        }
    `,
    state() {
        return {
            /** Empty for all subscriptions. */
            channelId: lastChannelId,
            /** The row whose menu is open. */
            menuId: '',
            /** The videos a pending "mark all played" would change; empty when not asking. */
            confirmingIds: [] as string[],
            error: '',
            /** Bumped on library and status changes, to re-render. */
            revision: 0,
            runtime: {
                removeListeners: [] as (() => void)[],
            },
        };
    },
    init({state, updateState}) {
        function rerender() {
            updateState({
                revision: state.revision + 1,
            });
        }
        state.runtime.removeListeners = [
            getLibraryStore().subscribe(rerender),
            getSubscriptions().subscribe(rerender),
        ];
    },
    cleanup({state}) {
        state.runtime.removeListeners.forEach((remove) => remove());
    },
    render({state, updateState}) {
        const stored = getLibraryStore().getState();
        if (stored.status !== 'ready') {
            return html`
                <h2>Feed</h2>
                <p class="card">Your feed is not available.</p>
            `;
        }
        const {library} = stored;
        const channels = subscribedChannels(library);
        /** A removed channel falls back to all subscriptions. */
        const channelId = channels.some((channel) => channel.id === state.channelId)
            ? state.channelId
            : '';
        const episodes = selectFeedEpisodes({
            library,
            channelId,
            include: createFeedFilter(library),
        });
        const unplayed = unplayedIds({
            library,
            episodes,
        });
        const isRefreshing = channels.some((channel) => {
            return getSubscriptions().getStatus(channel.id).refreshing;
        });

        function save(change: (current: Readonly<Library>) => Library): void {
            const result = getLibraryStore().update(change);
            updateState({
                menuId: '',
                confirmingIds: [],
                error: result.ok ? '' : saveFailed,
            });
        }

        function renderRow(episode: Episode) {
            const played = isPlayed({
                library,
                videoId: episode.id,
            });
            const actions: RowAction[] = [
                played
                    ? {
                          id: 'unplayed',
                          label: 'Mark unplayed',
                      }
                    : {
                          id: 'played',
                          label: 'Mark played',
                      },
            ];
            /** A partly watched episode can be reset without marking it played first. */
            const progress = readProgress({
                library,
                episode,
            });
            if (progress) {
                actions.push({
                    id: 'unplayed',
                    label: 'Reset progress',
                });
            }
            actions.push(
                isQueued({
                    library,
                    videoId: episode.id,
                })
                    ? {
                          id: 'dequeue',
                          label: 'Remove from queue',
                      }
                    : {
                          id: 'queue',
                          label: 'Add to queue',
                      },
            );
            return html`
                <li data-video-id=${episode.id}>
                    <${EpisodeRow.assign({
                        details: {
                            title: episode.title,
                            channelTitle: library.channels[episode.channelId]?.title || '',
                            dateText: formatDate(episode.publishedAt),
                            thumbnailUrl: episode.thumbnailUrl,
                            durationSeconds: episode.durationSeconds,
                            played,
                            progress,
                        },
                        actions,
                        menuOpen: state.menuId === episode.id,
                    })}
                        ${listen(EpisodeRow.events.openRequested, () => {
                            openEpisode(episode.id);
                        })}
                        ${listen(EpisodeRow.events.menuToggled, (event) => {
                            updateState({
                                menuId: event.detail ? episode.id : '',
                            });
                        })}
                        ${listen(EpisodeRow.events.actionSelected, (event) => {
                            if (event.detail === 'played') {
                                save((current) => {
                                    return markPlayed({
                                        library: current,
                                        videoIds: [episode.id],
                                    });
                                });
                            } else if (event.detail === 'unplayed') {
                                save((current) => {
                                    return markUnplayed({
                                        library: current,
                                        videoId: episode.id,
                                    });
                                });
                            } else if (event.detail === 'queue' || event.detail === 'dequeue') {
                                const change =
                                    event.detail === 'queue' ? addToQueue : removeFromQueue;
                                save((current) => {
                                    return change({
                                        library: current,
                                        videoId: episode.id,
                                    });
                                });
                            }
                        })}
                    ></${EpisodeRow}>
                </li>
            `;
        }

        function renderEmpty() {
            if (!channels.length) {
                return html`
                    <p class="card">
                        No subscriptions yet.
                        <a
                            href="/subscriptions"
                            ${listen('click', (event) => {
                                event.preventDefault();
                                goTo(['subscriptions']);
                            })}
                        >
                            Add a channel
                        </a>
                    </p>
                `;
            }
            const isAllFiltered = !!selectFeedEpisodes({
                library,
                channelId,
            }).length;
            return html`
                <p class="card">
                    ${isAllFiltered
                        ? 'Your filters in Settings hide every episode here.'
                        : isRefreshing
                          ? 'Refreshing…'
                          : 'No episodes yet.'}
                </p>
            `;
        }

        const confirmCount = state.confirmingIds.length;

        return html`
            <h2>Feed</h2>
            ${channels.length
                ? html`
                      <div class="toolbar">
                          <select
                              aria-label="Channel"
                              ${listen('change', (event) => {
                                  lastChannelId = (event.target as HTMLSelectElement).value;
                                  updateState({
                                      channelId: lastChannelId,
                                      menuId: '',
                                      confirmingIds: [],
                                  });
                              })}
                          >
                              <option value="" ?selected=${!channelId}>All subscriptions</option>
                              ${channels.map((channel) => {
                                  return html`
                                      <option
                                          value=${channel.id}
                                          ?selected=${channel.id === channelId}
                                      >
                                          ${channel.title}
                                      </option>
                                  `;
                              })}
                          </select>
                          <button
                              type="button"
                              ?disabled=${!unplayed.length}
                              ${listen('click', () => {
                                  updateState({
                                      confirmingIds: unplayed,
                                      menuId: '',
                                  });
                              })}
                          >
                              Mark all played
                          </button>
                      </div>
                  `
                : ''}
            ${confirmCount
                ? html`
                      <div class="confirm card" role="group" aria-label="Confirm mark all played">
                          <p>
                              Mark ${confirmCount} ${confirmCount === 1 ? 'episode' : 'episodes'} as
                              played?
                          </p>
                          <button
                              type="button"
                              ${listen('click', () => {
                                  updateState({
                                      confirmingIds: [],
                                  });
                              })}
                          >
                              Cancel
                          </button>
                          <button
                              type="button"
                              class="primary"
                              ${listen('click', () => {
                                  const videoIds = state.confirmingIds;
                                  save((current) => {
                                      return markPlayed({
                                          library: current,
                                          videoIds,
                                      });
                                  });
                              })}
                          >
                              Mark ${confirmCount} played
                          </button>
                      </div>
                  `
                : ''}
            ${state.error
                ? html`
                      <p class="error" role="alert">${state.error}</p>
                  `
                : ''}
            ${episodes.length && !unplayed.length
                ? html`
                      <p class="caught-up" role="status">All caught up.</p>
                  `
                : ''}
            ${episodes.length
                ? groupByDay({
                      episodes,
                      toDayKey,
                  }).map((group) => {
                      return html`
                          <section>
                              <h3>${formatDay(group.episodes[0]?.publishedAt || '')}</h3>
                              <ul>
                                  ${group.episodes.map(renderRow)}
                              </ul>
                          </section>
                      `;
                  })
                : renderEmpty()}
        `;
    },
});
