import {type ChannelApi} from './channel-api.js';
import {type Channel, type Library} from './library-shapes.js';
import {type LibraryStore, type UpdateResult} from './library-store.js';
import {mergeFeed} from './library.js';

/** What this visit knows about one channel's refresh. Never stored. */
export type ChannelStatus = {
    refreshing: boolean;
    /** Why the latest refresh failed. The saved episodes are still there. */
    error?: string;
};

export type AddResult =
    /** `refreshed` settles when the new channel's first fetch is done. */
    {ok: true; refreshed: Promise<void>} | {ok: false; error: string};

const idleStatus: Readonly<ChannelStatus> = {
    refreshing: false,
};

const saveFailed = 'Could not save to this browser. Nothing was changed.';

/** The channels that are in feeds and get refreshed, by title. */
export function subscribedChannels(library: Readonly<Library>): Channel[] {
    return Object.values(library.channels)
        .filter((channel) => channel.isSubscribed)
        .sort((first, second) => first.title.localeCompare(second.title));
}

/** Adds, removes and refreshes channels. One per app launch. */
export class Subscriptions {
    protected readonly statuses = new Map<string, ChannelStatus>();
    /** The one request per channel whose answer still counts. */
    protected readonly requests = new Map<string, {done: Promise<void>}>();
    protected readonly listeners = new Set<() => void>();
    protected launch: Promise<void> | undefined;

    constructor(
        protected readonly dependencies: Readonly<{store: LibraryStore; api: ChannelApi}>,
    ) {}

    public getStatus(channelId: string): Readonly<ChannelStatus> {
        return this.statuses.get(channelId) || idleStatus;
    }

    /** Called when a status changes. Library changes come from the store. */
    public subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    /** Subscribes to a `@handle` or channel link, then fetches its feed. */
    public async add(query: string): Promise<AddResult> {
        const resolved = await this.dependencies.api.resolveChannel(query);
        if (!resolved.ok) {
            return resolved;
        }
        const {id, title} = resolved.value;
        let isDuplicate = false as boolean;
        const saved = this.dependencies.store.update((library) => {
            isDuplicate = !!library.channels[id]?.isSubscribed;
            return isDuplicate
                ? library
                : {
                      ...library,
                      channels: {
                          ...library.channels,
                          [id]: {
                              id,
                              title,
                              isSubscribed: true,
                          },
                      },
                  };
        });
        if (!saved.ok) {
            return {
                ok: false,
                error: saveFailed,
            };
        } else if (isDuplicate) {
            return {
                ok: false,
                error: `You are already subscribed to ${title}.`,
            };
        } else {
            return {
                ok: true,
                refreshed: this.refresh(id),
            };
        }
    }

    /** Unsubscribes. Saved episodes, watch history and queued videos stay. */
    public remove(channelId: string): UpdateResult {
        const result = this.dependencies.store.update((library) => {
            const channel = library.channels[channelId];
            return channel?.isSubscribed
                ? {
                      ...library,
                      channels: {
                          ...library.channels,
                          [channelId]: {
                              ...channel,
                              isSubscribed: false,
                          },
                      },
                  }
                : library;
        });
        if (result.ok) {
            this.requests.delete(channelId);
            this.setStatus({
                channelId,
                status: undefined,
            });
        }
        return result;
    }

    /** Fetches one subscribed channel's feed, or joins the fetch already running. Never rejects. */
    public refresh(channelId: string): Promise<void> {
        const running = this.requests.get(channelId);
        if (running) {
            return running.done;
        } else if (!this.isSubscribed(channelId)) {
            return Promise.resolve();
        }
        const request = {
            done: Promise.resolve(),
        };
        this.requests.set(channelId, request);
        this.setStatus({
            channelId,
            status: {
                refreshing: true,
            },
        });
        request.done = this.fetchAndMerge({
            channelId,
            request,
        });
        return request.done;
    }

    /** Refreshes every subscribed channel, only the first time it is called. */
    public refreshOnLaunch(): Promise<void> {
        this.launch ??= this.refreshAll();
        return this.launch;
    }

    protected async refreshAll(): Promise<void> {
        const state = this.dependencies.store.getState();
        const channels = state.status === 'ready' ? subscribedChannels(state.library) : [];
        await Promise.all(channels.map((channel) => this.refresh(channel.id)));
    }

    protected async fetchAndMerge({
        channelId,
        request,
    }: Readonly<{channelId: string; request: object}>): Promise<void> {
        const result = await this.dependencies.api.fetchFeed(channelId);
        if (this.requests.get(channelId) !== request) {
            /** Removed (and perhaps added again) since this was asked for. */
            return;
        }
        this.requests.delete(channelId);

        let error: string | undefined;
        if (!result.ok) {
            error = result.error;
        } else if (result.value.channelId === channelId) {
            const saved = this.dependencies.store.update((library) => {
                /** Another tab may have removed it. */
                return library.channels[channelId]?.isSubscribed
                    ? mergeFeed({
                          library,
                          feed: result.value,
                      })
                    : library;
            });
            error = saved.ok ? undefined : saveFailed;
        } else {
            error = 'MeTube answered for a different channel. Try again in a minute.';
        }
        this.setStatus({
            channelId,
            status: error
                ? {
                      refreshing: false,
                      error,
                  }
                : undefined,
        });
    }

    protected isSubscribed(channelId: string): boolean {
        const state = this.dependencies.store.getState();
        return state.status === 'ready' && !!state.library.channels[channelId]?.isSubscribed;
    }

    protected setStatus({
        channelId,
        status,
    }: Readonly<{channelId: string; status: ChannelStatus | undefined}>): void {
        if (status) {
            this.statuses.set(channelId, status);
        } else {
            this.statuses.delete(channelId);
        }
        for (const listener of this.listeners) {
            listener();
        }
    }
}
