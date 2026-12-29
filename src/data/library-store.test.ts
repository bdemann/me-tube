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

    it('never overwrites unreadable data', () => {
        for (const [
            text,
            reason,
        ] of [
            [
                'junk',
                'malformed',
            ],
            [
                '',
                'malformed',
            ],
            [
                '{"version":99}',
                'future-version',
            ],
        ] as const) {
            const backend = createMemoryBackend(text);
            const store = new LibraryStore(backend);
            assert.deepEquals(store.getState(), {
                status: 'unreadable',
                reason,
            });
            assert.deepEquals(store.update(hidePlayed), {
                ok: false,
                reason,
            });
            assert.strictEquals(backend.read(), text);
        }
    });

    it('lets a confirmed replacement overwrite unreadable data', () => {
        const backend = createMemoryBackend('junk');
        const store = new LibraryStore(backend);
        assert.deepEquals(store.replace(emptyLibrary()), {
            ok: true,
        });
        assert.strictEquals(backend.read(), serializeLibrary(emptyLibrary()));
        assert.strictEquals(store.getState().status, 'ready');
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
