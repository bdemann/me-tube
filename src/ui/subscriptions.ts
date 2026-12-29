import {createChannelApi} from '../data/channel-api.js';
import {Subscriptions} from '../data/subscriptions.js';
import {getLibraryStore} from './storage.js';

/** Long enough for the Worker's own YouTube timeouts, so a request never hangs for good. */
const requestTimeoutMs = 30_000;

let shared: Subscriptions | undefined;

/** The app's one subscriptions manager. */
export function getSubscriptions(): Subscriptions {
    shared ??= new Subscriptions({
        store: getLibraryStore(),
        api: createChannelApi((url) => {
            return fetch(url, {
                cache: 'no-store',
                signal: AbortSignal.timeout(requestTimeoutMs),
            });
        }),
    });
    return shared;
}
