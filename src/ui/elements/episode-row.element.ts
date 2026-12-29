import {css, defineElement, defineElementEvent, html, listen} from 'element-vir';
import {formatSeconds, type Progress} from '../../data/feed.js';

/** One entry in a row's menu. A row without any has no menu button. */
export type RowAction = {
    id: string;
    label: string;
};

/** What a row shows. Everything is ready to print. */
export type RowDetails = {
    title: string;
    channelTitle: string;
    dateText: string;
    thumbnailUrl: string;
    durationSeconds: number | undefined;
    played: boolean;
    progress: Progress | undefined;
};

/** The only image hosts the CSP allows. */
const allowedThumbnailPattern = /^https:\/\/i[1-9]?\.ytimg\.com\//;

export const EpisodeRow = defineElement<{
    details: Readonly<RowDetails>;
    actions: ReadonlyArray<Readonly<RowAction>>;
    menuOpen: boolean;
}>()({
    tagName: 'me-episode-row',
    events: {
        openRequested: defineElementEvent<void>(),
        menuToggled: defineElementEvent<boolean>(),
        actionSelected: defineElementEvent<string>(),
    },
    styles: css`
        :host {
            display: block;
            border: 1px solid var(--me-border);
            border-radius: 14px;
            background: var(--me-surface);
            color: var(--me-text);
        }

        button {
            box-sizing: border-box;
            border: 0;
            background: none;
            color: inherit;
            font: inherit;
            cursor: pointer;
        }

        button:focus-visible {
            outline: 3px solid var(--me-focus);
            outline-offset: -3px;
        }

        .row {
            display: flex;
            align-items: flex-start;
        }

        .open {
            display: flex;
            flex: 1;
            align-items: flex-start;
            gap: 10px;
            min-width: 0;
            padding: 10px 0 10px 10px;
            border-radius: 14px;
            text-align: left;
        }

        .open:last-child {
            padding-right: 10px;
        }

        .picture {
            display: block;
            flex: none;
            width: 112px;
            aspect-ratio: 16 / 9;
            overflow: hidden;
            border-radius: 8px;
            background: var(--me-border);
        }

        img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
        }

        progress {
            display: block;
            width: 112px;
            height: 4px;
            margin-top: 4px;
            border: 0;
            background: var(--me-border);
            accent-color: var(--me-accent);
        }

        progress::-webkit-progress-bar {
            background: var(--me-border);
        }

        progress::-webkit-progress-value {
            background: var(--me-accent);
        }

        progress::-moz-progress-bar {
            background: var(--me-accent);
        }

        .text {
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
            overflow-wrap: anywhere;
        }

        .title {
            display: -webkit-box;
            overflow: hidden;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 3;
            font-size: 15px;
            font-weight: 600;
            line-height: 1.3;
        }

        .meta {
            color: var(--me-muted);
            font-size: 13px;
        }

        .badge {
            align-self: flex-start;
            padding: 0 6px;
            border: 1px solid var(--me-border);
            border-radius: 6px;
            color: var(--me-muted);
            font-size: 13px;
        }

        .played .title {
            color: var(--me-muted);
            font-weight: 400;
        }

        .played img {
            filter: grayscale(1);
            opacity: 0.6;
        }

        .menu-button {
            flex: none;
            width: 44px;
            height: 44px;
            border-radius: 14px;
            font-size: 22px;
        }

        .menu {
            display: flex;
            flex-direction: column;
            border-top: 1px solid var(--me-border);
        }

        .menu button {
            min-height: 44px;
            padding: 0 14px;
            text-align: left;
        }
    `,
    render({inputs, dispatch, events}) {
        const {details} = inputs;
        const {progress} = details;
        const meta = [
            details.dateText,
            details.durationSeconds ? formatSeconds(details.durationSeconds) : '',
            progress ? `Watched ${formatSeconds(progress.positionSeconds)}` : '',
        ]
            .filter(Boolean)
            .join(' · ');

        function toggleMenu(open: boolean): void {
            dispatch(
                new events.menuToggled({
                    detail: open,
                }),
            );
        }

        return html`
            <div
                class=${details.played ? 'played' : ''}
                ${listen('keydown', (event) => {
                    if (inputs.menuOpen && event.key === 'Escape') {
                        toggleMenu(false);
                        (event.currentTarget as HTMLElement)
                            .querySelector<HTMLElement>('.menu-button')
                            ?.focus();
                    }
                })}
            >
                <div class="row">
                    <button
                        type="button"
                        class="open"
                        ${listen('click', () => {
                            dispatch(
                                new events.openRequested({
                                    detail: undefined,
                                }),
                            );
                        })}
                    >
                        <span>
                            <span class="picture">
                                ${allowedThumbnailPattern.test(details.thumbnailUrl)
                                    ? html`
                                          <img
                                              src=${details.thumbnailUrl}
                                              alt=""
                                              loading="lazy"
                                              referrerpolicy="no-referrer"
                                          />
                                      `
                                    : ''}
                            </span>
                            ${progress?.fraction == undefined
                                ? ''
                                : html`
                                      <progress
                                          max="1"
                                          .value=${progress.fraction}
                                          aria-label="Watch progress"
                                      ></progress>
                                  `}
                        </span>
                        <span class="text">
                            <span class="title">${details.title}</span>
                            <span class="meta">${details.channelTitle}</span>
                            <span class="meta">${meta}</span>
                            ${details.played
                                ? html`
                                      <span class="badge">✓ Played</span>
                                  `
                                : ''}
                        </span>
                    </button>
                    ${inputs.actions.length
                        ? html`
                              <button
                                  type="button"
                                  class="menu-button"
                                  aria-label=${`More for ${details.title}`}
                                  aria-expanded=${inputs.menuOpen ? 'true' : 'false'}
                                  ${listen('click', () => {
                                      toggleMenu(!inputs.menuOpen);
                                  })}
                              >
                                  ⋮
                              </button>
                          `
                        : ''}
                </div>
                ${inputs.menuOpen
                    ? html`
                          <div class="menu" role="group" aria-label="Episode actions">
                              ${inputs.actions.map((action) => {
                                  return html`
                                      <button
                                          type="button"
                                          ${listen('click', () => {
                                              dispatch(
                                                  new events.actionSelected({
                                                      detail: action.id,
                                                  }),
                                              );
                                          })}
                                      >
                                          ${action.label}
                                      </button>
                                  `;
                              })}
                          </div>
                      `
                    : ''}
            </div>
        `;
    },
});
