import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {type Library} from './library-shapes.js';
import {createMemoryBackend, LibraryStore, type LibraryBackend} from './library-store.js';
import {emptyLibrary, serializeLibrary} from './library.js';

function hidePlayed(library: Readonly<Library>): Library {
    return {
        ...library,
        settings: {
            ...library.settings,
            hidePlayed: true,
        },
    };
}

function readyLibrary(store: Readonly<LibraryStore>): Library {
    const state = store.getState();
    assert.strictEquals(state.status, 'ready');
    return (state as {library: Library}).library;
}

describe(LibraryStore.name, () => {
    it('starts empty, saves changes and reloads them', () => {
        const backend = createMemoryBackend();
        const store = new LibraryStore(backend);
        assert.deepEquals(readyLibrary(store), emptyLibrary());
        let calls = 0;
        const unsubscribe = store.subscribe(() => calls++);
        assert.deepEquals(store.update(hidePlayed), {
            ok: true,
        });
        assert.isAbove(calls, 0);
        unsubscribe();
        const before = calls;
        store.update((library) => library);
        assert.strictEquals(calls, before);
        assert.isTrue(readyLibrary(new LibraryStore(backend)).settings.hidePlayed);
    });

    it('does not write when nothing changes', () => {
        const backend = createMemoryBackend();
        new LibraryStore(backend).update((library) => library);
        assert.isUndefined(backend.read());
    });

    it('builds on what another tab saved', () => {
        const backend = createMemoryBackend();
        const first = new LibraryStore(backend);
        const second = new LibraryStore(backend);
        first.update(hidePlayed);
        second.update((library) => {
            return {
                ...library,
                settings: {
                    ...library.settings,
                    hideShorts: true,
                },
            };
        });
        assert.isTrue(readyLibrary(second).settings.hidePlayed);
        assert.isTrue(readyLibrary(second).settings.hideShorts);
    });

    function createBackupBackend(initial: string) {
        const backups: string[] = [];
        return {
            ...createMemoryBackend(initial),
            backups,
            backup(text: string) {
                backups.push(text);
            },
        };
    }

    function isSalvaged(store: Readonly<LibraryStore>): boolean {
        const state = store.getState();
        return state.status === 'ready' && state.salvaged;
    }

    it('never overwrites data from a newer version', () => {
        const text = '{"version":99}';
        const backend = createBackupBackend(text);
        const store = new LibraryStore(backend);
        assert.deepEquals(store.getState(), {
            status: 'unreadable',
            reason: 'future-version',
        });
        assert.deepEquals(store.update(hidePlayed), {
            ok: false,
            reason: 'future-version',
        });
        assert.strictEquals(backend.read(), text);
        assert.deepEquals(backend.backups, []);
    });

    it('salvages damaged data and backs it up before the first write', () => {
        const backend = createBackupBackend('junk');
        const store = new LibraryStore(backend);
        assert.deepEquals(store.getState(), {
            status: 'ready',
            library: emptyLibrary(),
            salvaged: true,
        });
        store.update((library) => library);
        assert.strictEquals(backend.read(), 'junk');
        assert.deepEquals(backend.backups, []);

        store.update(hidePlayed);
        store.update((library) => {
            return {
                ...library,
                settings: {
                    ...library.settings,
                    hideShorts: true,
                },
            };
        });
        assert.deepEquals(backend.backups, ['junk']);
        assert.isTrue(readyLibrary(store).settings.hidePlayed);
        assert.isTrue(isSalvaged(store));
        assert.isFalse(isSalvaged(new LibraryStore(backend)));
    });

    it('does not write when the backup fails', () => {
        const backend = {
            ...createMemoryBackend('junk'),
            backup() {
                throw new Error('full');
            },
        };
        assert.deepEquals(new LibraryStore(backend).update(hidePlayed), {
            ok: false,
            reason: 'write-failed',
        });
        assert.strictEquals(backend.read(), 'junk');
    });

    it('backs up damaged data before a confirmed replacement', () => {
        const backend = createBackupBackend('junk');
        const store = new LibraryStore(backend);
        assert.deepEquals(store.replace(emptyLibrary()), {
            ok: true,
        });
        assert.deepEquals(backend.backups, ['junk']);
        assert.strictEquals(backend.read(), serializeLibrary(emptyLibrary()));
        assert.isFalse(isSalvaged(store));
    });

    it('keeps the old library when the write fails', () => {
        const backend: LibraryBackend = {
            read() {
                return undefined;
            },
            write() {
                throw new Error('full');
            },
        };
        const store = new LibraryStore(backend);
        assert.deepEquals(store.update(hidePlayed), {
            ok: false,
            reason: 'write-failed',
        });
        assert.deepEquals(readyLibrary(store), emptyLibrary());
    });

    it('rejects an invalid change without writing', () => {
        const backend = createMemoryBackend();
        const store = new LibraryStore(backend);
        assert.deepEquals(
            store.update((library) => {
                return {
                    ...library,
                    queue: ['video000009'],
                };
            }),
            {
                ok: false,
                reason: 'invalid',
            },
        );
        assert.isUndefined(backend.read());
        assert.deepEquals(readyLibrary(store).queue, []);
    });

    it('reports storage that cannot be read', () => {
        const store = new LibraryStore({
            read() {
                throw new Error('blocked');
            },
            write() {
                throw new Error('blocked');
            },
        });
        assert.deepEquals(store.update(hidePlayed), {
            ok: false,
            reason: 'read-failed',
        });
    });
});
