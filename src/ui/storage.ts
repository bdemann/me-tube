import {LibraryStore, type LibraryBackend} from '../data/library-store.js';

/** PRIVACY: the library never leaves this device, and is never logged. */
export const libraryStorageKey = 'me-tube-library';

/** The first damaged document found, kept as it was. */
const backupStorageKey = 'me-tube-library-unreadable';

/**
 * Plain localStorage: `@electrovir/local-storage-client` reads corrupt JSON as an empty store,
 * which the next save would overwrite.
 */
const localStorageBackend: LibraryBackend = {
    read() {
        return globalThis.localStorage.getItem(libraryStorageKey) ?? undefined;
    },
    write(text) {
        globalThis.localStorage.setItem(libraryStorageKey, text);
    },
    backup(text) {
        if (globalThis.localStorage.getItem(backupStorageKey) == undefined) {
            globalThis.localStorage.setItem(backupStorageKey, text);
        }
    },
};

let sharedStore: LibraryStore | undefined;

/** The app's one store. */
export function getLibraryStore(): LibraryStore {
    sharedStore ??= new LibraryStore(localStorageBackend);
    return sharedStore;
}
