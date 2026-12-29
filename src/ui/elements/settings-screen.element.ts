import {getNowInUserTimezone} from 'date-vir';
import {css, defineElement, html, listen} from 'element-vir';
import {backupFileName, summarizeLibrary, type LibrarySummary} from '../../data/backup.js';
import {parseMinimumMinutes} from '../../data/feed-filters.js';
import {type Library, type Settings} from '../../data/library-shapes.js';
import {parseLibrary, serializeLibrary} from '../../data/library.js';
import {getLibraryStore} from '../storage.js';
import {screenStyles} from '../styles.js';

type Notice = {isError: boolean; text: string};

const exportFailed = 'The saved library cannot be read on this device, so it cannot be exported.';

/** Saves the current library (re-read, in case another tab changed it) as a local file. */
function downloadBackup(): Notice {
    const store = getLibraryStore();
    const reloaded = store.update((library) => library);
    const state = store.getState();
    if (!reloaded.ok || state.status !== 'ready') {
        return {
            isError: true,
            text: exportFailed,
        };
    }
    const url = URL.createObjectURL(
        new Blob([serializeLibrary(state.library)], {
            type: 'application/json',
        }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFileName(getNowInUserTimezone());
    link.click();
    /** Some phone browsers read the URL after `click` returns. */
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return {
        isError: false,
        text: `Saved ${link.download} to your downloads.`,
    };
}

async function readBackup(file: File): Promise<{library: Library} | {problem: string}> {
    let text: string;
    try {
        text = await file.text();
    } catch {
        return {
            problem: 'That file could not be opened. Nothing was changed.',
        };
    }
    const result = parseLibrary(text);
    if (result.ok) {
        return {
            library: result.library,
        };
    }
    return {
        problem:
            result.reason === 'future-version'
                ? 'That backup was made by a newer version of MeTube. Reload to update, then try again. Nothing was changed.'
                : `That file is not a valid MeTube backup (${result.problem}). Nothing was changed.`,
    };
}

function restore(library: Readonly<Library>): Notice {
    return getLibraryStore().replace(library).ok
        ? {
              isError: false,
              text: 'Backup restored.',
          }
        : {
              isError: true,
              text: 'The backup could not be saved; this browser may be out of space or blocking storage. Nothing was changed.',
          };
}

const settingsSaveFailed = 'Could not save to this browser. Nothing was changed.';

/** Returns the settings now in effect, and whether the change was saved. */
function saveSettings(change: Readonly<Partial<Settings>>): {
    ok: boolean;
    settings: Settings | undefined;
} {
    const store = getLibraryStore();
    const {ok} = store.update((library) => {
        return {
            ...library,
            settings: {
                ...library.settings,
                ...change,
            },
        };
    });
    const state = store.getState();
    return {
        ok,
        settings: state.status === 'ready' ? state.library.settings : undefined,
    };
}

function describeSummary(summary: Readonly<LibrarySummary>): string {
    return [
        `Subscriptions: ${summary.subscriptions}`,
        `Episodes: ${summary.episodes}`,
        `Played: ${summary.played}`,
        `In progress: ${summary.inProgress}`,
        `Queued: ${summary.queued}`,
    ].join(' · ');
}

/** What restoring would overwrite. */
function describeCurrent(): string {
    const state = getLibraryStore().getState();
    if (state.status === 'ready') {
        return `On this device now: ${describeSummary(summarizeLibrary(state.library))}`;
    } else if (state.reason === 'future-version') {
        return 'The library on this device was saved by a newer version of MeTube. Restoring permanently replaces it.';
    } else {
        return 'The library on this device cannot be read.';
    }
}

export const SettingsScreen = defineElement()({
    tagName: 'me-settings-screen',
    styles: css`
        ${screenStyles}

        h3 {
            margin: 0 0 6px;
            font-size: 17px;
            color: var(--me-text);
        }

        .actions {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 12px;
        }

        button {
            flex: 1 1 auto;
            min-height: 44px;
            padding: 0 16px;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
            cursor: pointer;
        }

        button.primary {
            border-color: var(--me-accent);
            background: var(--me-accent);
            color: var(--me-on-accent);
        }

        button:focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }

        section + section {
            margin-top: 12px;
        }

        label {
            display: flex;
            align-items: center;
            gap: 12px;
            min-height: 44px;
            color: var(--me-text);
        }

        input[type='checkbox'] {
            flex: none;
            width: 22px;
            height: 22px;
            margin: 0;
            accent-color: var(--me-accent);
        }

        input[type='text'] {
            box-sizing: border-box;
            width: 88px;
            min-height: 44px;
            margin-left: auto;
            padding: 0 12px;
            border: 1px solid var(--me-border);
            border-radius: 10px;
            background: var(--me-surface);
            color: var(--me-text);
            font: inherit;
        }

        input:focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: 2px;
        }

        .error {
            color: var(--me-danger);
        }

        input[type='file'] {
            display: none;
        }

        .confirm {
            margin-top: 16px;
            padding-top: 12px;
            border-top: 1px solid var(--me-border);
            color: var(--me-text);
            overflow-wrap: anywhere;
        }

        .notice {
            margin-top: 12px;
            color: var(--me-text);
            overflow-wrap: anywhere;
        }

        .notice.error {
            color: var(--me-danger);
        }
    `,
    state() {
        return {
            /** A validated backup awaiting confirmation. */
            pending: undefined as Library | undefined,
            notice: undefined as Notice | undefined,
            /** Rejected minimum-length text, left in the box to be fixed. */
            invalidMinutes: undefined as string | undefined,
            filterSaveFailed: false,
        };
    },
    render({state, updateState}) {
        const stored = getLibraryStore().getState();
        const settings = stored.status === 'ready' ? stored.library.settings : undefined;

        function renderToggle({
            key,
            label,
        }: Readonly<{key: 'hidePlayed' | 'hideShorts'; label: string}>) {
            return html`
                <label>
                    <input
                        type="checkbox"
                        .checked=${!!settings?.[key]}
                        ${listen('change', (event) => {
                            const input = event.currentTarget as HTMLInputElement;
                            const result = saveSettings({
                                [key]: input.checked,
                            });
                            input.checked = !!result.settings?.[key];
                            updateState({
                                filterSaveFailed: !result.ok,
                            });
                        })}
                    />
                    ${label}
                </label>
            `;
        }

        function renderFilters(current: Readonly<Settings>) {
            return html`
                <section class="card" aria-labelledby="filters-heading">
                    <h3 id="filters-heading">Feed filters</h3>
                    <p>
                        These change what the Feed shows. Your Queue and history stay as they are.
                    </p>
                    ${renderToggle({
                        key: 'hidePlayed',
                        label: 'Hide played episodes',
                    })}
                    ${renderToggle({
                        key: 'hideShorts',
                        label: 'Hide Shorts',
                    })}
                    <label>
                        Minimum length in minutes
                        <input
                            type="text"
                            inputmode="numeric"
                            aria-describedby="minutes-help"
                            aria-invalid=${state.invalidMinutes == undefined ? 'false' : 'true'}
                            .value=${state.invalidMinutes ?? String(current.minimumMinutes)}
                            ${listen('change', (event) => {
                                const input = event.currentTarget as HTMLInputElement;
                                const minimumMinutes = parseMinimumMinutes(input.value);
                                if (minimumMinutes == undefined) {
                                    updateState({
                                        invalidMinutes: input.value,
                                    });
                                    return;
                                }
                                const result = saveSettings({
                                    minimumMinutes,
                                });
                                input.value = String(result.settings?.minimumMinutes ?? 0);
                                updateState({
                                    invalidMinutes: undefined,
                                    filterSaveFailed: !result.ok,
                                });
                            })}
                        />
                    </label>
                    <p id="minutes-help">
                        0 turns this off. Episodes of unknown length stay visible: MeTube only
                        learns a length once you play the episode.
                    </p>
                    <div aria-live="polite">
                        ${state.invalidMinutes == undefined
                            ? ''
                            : html`
                                  <p class="error">
                                      Enter a whole number of minutes, such as 5. The minimum is
                                      still ${current.minimumMinutes}.
                                  </p>
                              `}
                        ${state.filterSaveFailed
                            ? html`
                                  <p class="error">${settingsSaveFailed}</p>
                              `
                            : ''}
                    </div>
                </section>
            `;
        }

        return html`
            <h2>Settings</h2>
            ${settings ? renderFilters(settings) : ''}
            <section class="card" aria-labelledby="backup-heading">
                <h3 id="backup-heading">Backup</h3>
                <p>
                    Your library lives only in this browser. Save a copy as a file, or restore one.
                    Restoring replaces everything; nothing is merged.
                </p>
                <div class="actions">
                    <button
                        type="button"
                        ${listen('click', () => {
                            updateState({
                                pending: undefined,
                                notice: downloadBackup(),
                            });
                        })}
                    >
                        Export backup
                    </button>
                    <button
                        type="button"
                        ${listen('click', (event) => {
                            const picker = (event.currentTarget as HTMLElement).nextElementSibling;
                            (picker as HTMLInputElement).click();
                        })}
                    >
                        Restore from file
                    </button>
                    <input
                        type="file"
                        accept=".json,application/json"
                        aria-label="Backup file"
                        ${listen('change', async (event) => {
                            const input = event.currentTarget as HTMLInputElement;
                            const file = input.files?.[0];
                            /** So that picking the same file again still fires `change`. */
                            input.value = '';
                            if (!file) {
                                return;
                            }
                            updateState({
                                pending: undefined,
                                notice: undefined,
                            });
                            const result = await readBackup(file);
                            updateState(
                                'library' in result
                                    ? {
                                          pending: result.library,
                                      }
                                    : {
                                          notice: {
                                              isError: true,
                                              text: result.problem,
                                          },
                                      },
                            );
                        })}
                    />
                </div>
                ${state.pending
                    ? html`
                          <div class="confirm" role="group" aria-label="Confirm restore">
                              <p>
                                  <strong>Replace your library with this backup?</strong>
                              </p>
                              <p>
                                  In the backup: ${describeSummary(summarizeLibrary(state.pending))}
                              </p>
                              <p>${describeCurrent()}</p>
                              <div class="actions">
                                  <button
                                      type="button"
                                      class="primary"
                                      ${listen('click', () => {
                                          const library = state.pending;
                                          if (library) {
                                              updateState({
                                                  invalidMinutes: undefined,
                                                  filterSaveFailed: false,
                                                  pending: undefined,
                                                  notice: restore(library),
                                              });
                                          }
                                      })}
                                  >
                                      Replace library
                                  </button>
                                  <button
                                      type="button"
                                      ${listen('click', () => {
                                          updateState({
                                              pending: undefined,
                                          });
                                      })}
                                  >
                                      Cancel
                                  </button>
                              </div>
                          </div>
                      `
                    : ''}
                <div aria-live="polite">
                    ${state.notice
                        ? html`
                              <p class="notice ${state.notice.isError ? 'error' : ''}">
                                  ${state.notice.text}
                              </p>
                          `
                        : ''}
                </div>
            </section>
        `;
    },
});
