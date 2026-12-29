import {css, defineElement, html, listen} from 'element-vir';
import {type Channel, type Library} from '../../data/library-shapes.js';
import {subscribedChannels} from '../../data/subscriptions.js';
import {getLibraryStore} from '../storage.js';
import {screenStyles} from '../styles.js';
import {getSubscriptions} from '../subscriptions.js';

function describeSaved({library, channel}: {library: Library; channel: Channel}): string {
    const count = Object.values(library.episodes).filter((episode) => {
        return episode.channelId === channel.id;
    }).length;
    return count === 1 ? '1 saved episode' : `${count} saved episodes`;
}

export const SubscriptionsScreen = defineElement()({
    tagName: 'me-subscriptions-screen',
    styles: css`
        ${screenStyles}

        form {
            display: flex;
            gap: 8px;
            margin-top: 4px;
        }

        label {
            display: block;
            color: var(--me-muted);
        }

        input,
        button {
            box-sizing: border-box;
            min-height: 44px;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
        }

        input {
            flex: 1;
            min-width: 0;
            padding: 0 12px;
        }

        button {
            padding: 0 14px;
            cursor: pointer;
        }

        button:disabled {
            cursor: default;
            opacity: 0.6;
        }

        .primary {
            border-color: var(--me-accent);
            background: var(--me-accent);
            color: var(--me-on-accent);
        }

        .danger {
            border-color: var(--me-danger);
            color: var(--me-danger);
        }

        :is(button, input):focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }

        .add-error,
        .error {
            color: var(--me-danger);
        }

        ul {
            margin: 16px 0 0;
            padding: 0;
            list-style: none;
        }

        li.card {
            color: var(--me-text);
        }

        .row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
        }

        .details {
            min-width: 0;
            overflow-wrap: anywhere;
        }

        .status {
            color: var(--me-muted);
            font-size: 14px;
        }

        .confirm {
            display: flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 8px;
        }

        .confirm p {
            flex-basis: 100%;
        }
    `,
    state() {
        return {
            query: '',
            adding: false,
            addError: '',
            /** The channel waiting for a removal to be confirmed. */
            confirmingId: '',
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
        const library = stored.status === 'ready' ? stored.library : undefined;
        const channels = library ? subscribedChannels(library) : [];

        async function add(): Promise<void> {
            const query = state.query.trim();
            if (!query || state.adding) {
                return;
            }
            updateState({
                adding: true,
                addError: '',
            });
            const result = await getSubscriptions().add(query);
            updateState(
                result.ok
                    ? {
                          adding: false,
                          query: '',
                      }
                    : {
                          adding: false,
                          addError: result.error,
                      },
            );
        }

        function renderConfirm(channel: Channel) {
            return html`
                <div class="confirm">
                    <p>Remove ${channel.title}? Watch history and queued videos are kept.</p>
                    <button
                        type="button"
                        ${listen('click', () => {
                            updateState({
                                confirmingId: '',
                            });
                        })}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        class="danger"
                        ${listen('click', () => {
                            const result = getSubscriptions().remove(channel.id);
                            updateState({
                                confirmingId: '',
                                addError: result.ok
                                    ? ''
                                    : 'Could not save to this browser. Nothing was changed.',
                            });
                        })}
                    >
                        Confirm removal
                    </button>
                </div>
            `;
        }

        function renderChannel(channel: Channel) {
            const status = getSubscriptions().getStatus(channel.id);
            const isConfirming = state.confirmingId === channel.id;
            return html`
                <li class="card">
                    <div class="row">
                        <div class="details">
                            <strong>${channel.title}</strong>
                            <p class="status" aria-live="polite">
                                ${status.refreshing
                                    ? 'Refreshing…'
                                    : library &&
                                      describeSaved({
                                          library,
                                          channel,
                                      })}
                            </p>
                        </div>
                        ${isConfirming
                            ? ''
                            : html`
                                  <button
                                      type="button"
                                      aria-label=${`Remove ${channel.title}`}
                                      ${listen('click', () => {
                                          updateState({
                                              confirmingId: channel.id,
                                          });
                                      })}
                                  >
                                      Remove
                                  </button>
                              `}
                    </div>
                    ${status.error
                        ? html`
                              <p class="error">Not refreshed. ${status.error}</p>
                          `
                        : ''}
                    ${isConfirming ? renderConfirm(channel) : ''}
                </li>
            `;
        }

        return html`
            <h2>Subscriptions</h2>
            <label for="channel">Channel @handle or link</label>
            <form
                ${listen('submit', async (event) => {
                    event.preventDefault();
                    await add();
                })}
            >
                <input
                    id="channel"
                    type="text"
                    autocomplete="off"
                    autocapitalize="none"
                    spellcheck="false"
                    enterkeyhint="done"
                    .value=${state.query}
                    ${listen('input', (event) => {
                        updateState({
                            query: (event.target as HTMLInputElement).value,
                        });
                    })}
                />
                <button type="submit" class="primary" ?disabled=${state.adding}>
                    ${state.adding ? 'Adding…' : 'Add'}
                </button>
            </form>
            ${state.addError
                ? html`
                      <p class="add-error" role="alert">${state.addError}</p>
                  `
                : ''}
            ${channels.length
                ? html`
                      <ul>
                          ${channels.map(renderChannel)}
                      </ul>
                  `
                : html`
                      <p class="card">No subscriptions yet.</p>
                  `}
        `;
    },
});
