import {getNowInUserTimezone} from 'date-vir';
import {css, defineElement, html, listen} from 'element-vir';
import {backupFileName, summarizeLibrary, type LibrarySummary} from '../../data/backup.js';
import {type Library} from '../../data/library-shapes.js';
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
        };
    },
    render({state, updateState}) {
        return html`
            <h2>Settings</h2>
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
