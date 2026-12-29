import {type Library} from './library-shapes.js';
import {emptyLibrary, parseLibrary, salvageLibrary, serializeLibrary} from './library.js';

/** Where the one library document lives. The browser uses localStorage (`src/ui/storage.ts`). */
export type LibraryBackend = {
    /** `undefined` when nothing is stored yet. May throw. */
    read: () => string | undefined;
    /** Must either store all of `text` or throw and keep the old value. */
    write: (text: string) => void;
    /** Sets aside a damaged document before it is overwritten. Keeps the first copy. May throw. */
    backup?: (text: string) => void;
};

export function createMemoryBackend(initial?: string): LibraryBackend {
    let stored = initial;
    return {
        read() {
            return stored;
        },
        write(text) {
            stored = text;
        },
    };
}

export type LoadProblem = 'future-version' | 'read-failed';

export type LibraryState =
    /** `salvaged`: parts of the stored document were unreadable and are not in `library`. */
    | {status: 'ready'; library: Library; salvaged: boolean}
    /** Something is stored but cannot be used. It is left as it is. */
    | {status: 'unreadable'; reason: LoadProblem};

export type UpdateResult =
    | {ok: true}
    | {ok: false; reason: LoadProblem | 'invalid' | 'write-failed'};

function load(backend: Readonly<LibraryBackend>): LibraryState {
    let text: string | undefined;
    try {
        text = backend.read();
    } catch {
        return {
            status: 'unreadable',
            reason: 'read-failed',
        };
    }
    if (text == undefined) {
        return {
            status: 'ready',
            library: emptyLibrary(),
            salvaged: false,
        };
    }
    const result = parseLibrary(text);
    if (result.ok) {
        return {
            status: 'ready',
            library: result.library,
            salvaged: false,
        };
    }
    const salvage = salvageLibrary(text);
    return salvage
        ? {
              status: 'ready',
              library: salvage.library,
              salvaged: true,
          }
        : {
              status: 'unreadable',
              reason: 'future-version',
          };
}

/** The only way the UI reads and changes the library. `subscribe` re-renders on changes. */
export class LibraryStore {
    protected state: LibraryState;
    protected readonly listeners = new Set<() => void>();

    constructor(protected readonly backend: LibraryBackend) {
        this.state = load(backend);
    }

    public getState(): Readonly<LibraryState> {
        return this.state;
    }

    public subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    /**
     * Applies one atomic change: re-reads storage (another tab may have written), runs `change` and
     * saves the result whole. On any failure neither storage nor the library changes. `change` must
     * return a new object rather than mutate, or the same one for "nothing to do".
     */
    public update(change: (library: Readonly<Library>) => Library): UpdateResult {
        /** The notice stays for this visit, even once the clean library has been saved. */
        const wasSalvaged = this.state.status === 'ready' && this.state.salvaged;
        const current = load(this.backend);
        const salvaged = wasSalvaged || (current.status === 'ready' && current.salvaged);
        this.setState(
            current.status === 'ready'
                ? {
                      ...current,
                      salvaged,
                  }
                : current,
        );
        if (current.status === 'unreadable') {
            return {
                ok: false,
                reason: current.reason,
            };
        }
        const next = change(current.library);
        return next === current.library
            ? {
                  ok: true,
              }
            : this.save({
                  library: next,
                  salvaged,
              });
    }

    /**
     * Overwrites whatever is stored, readable or not. Only for a replacement the person confirmed,
     * such as restoring a backup.
     */
    public replace(library: Readonly<Library>): UpdateResult {
        return this.save({
            library,
            salvaged: false,
        });
    }

    protected save({
        library,
        salvaged,
    }: Readonly<{library: Readonly<Library>; salvaged: boolean}>): UpdateResult {
        let text: string;
        try {
            text = serializeLibrary(library);
        } catch {
            return {
                ok: false,
                reason: 'invalid',
            };
        }
        try {
            /** No write unless a damaged original is safely set aside first. */
            const stored = this.backend.read();
            if (stored != undefined) {
                const result = parseLibrary(stored);
                if (!result.ok && result.reason === 'malformed') {
                    this.backend.backup?.(stored);
                }
            }
            this.backend.write(text);
        } catch {
            return {
                ok: false,
                reason: 'write-failed',
            };
        }
        /** Parsed back so later mutation of the caller's object cannot reach the store. */
        this.setState({
            status: 'ready',
            library: JSON.parse(text) as Library,
            salvaged,
        });
        return {
            ok: true,
        };
    }

    protected setState(state: LibraryState): void {
        this.state = state;
        for (const listener of this.listeners) {
            listener();
        }
    }
}
