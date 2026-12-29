import {assert} from '@augment-vir/assert';
import {describe, it, itCases} from '@augment-vir/test';
import {backupFileName, summarizeLibrary} from './backup.js';
import {emptyLibrary, parseLibrary, serializeLibrary} from './library.js';

describe(backupFileName.name, () => {
    itCases(backupFileName, [
        {
            it: 'pads the month and day',
            input: {
                year: 2026,
                month: 3,
                day: 4,
            },
            expect: 'me-tube-backup-2026-03-04.json',
        },
        {
            it: 'keeps two digit parts',
            input: {
                year: 2026,
                month: 12,
                day: 28,
            },
            expect: 'me-tube-backup-2026-12-28.json',
        },
    ]);
});

const channelId = `UC${'a'.repeat(22)}`;

function episode(id: string) {
    return {
        id,
        channelId,
        title: 'Episode',
        publishedAt: '2026-01-02T03:04:05Z',
        thumbnailUrl: 'https://i.ytimg.com/vi/x/hqdefault.jpg',
        isShort: false,
    };
}

const fullLibrary = {
    ...emptyLibrary(),
    channels: {
        [channelId]: {
            id: channelId,
            title: 'Channel',
            isSubscribed: true,
        },
        [`UC${'b'.repeat(22)}`]: {
            id: `UC${'b'.repeat(22)}`,
            title: 'Removed',
            isSubscribed: false,
        },
    },
    episodes: {
        aaaaaaaaaaa: episode('aaaaaaaaaaa'),
        bbbbbbbbbbb: episode('bbbbbbbbbbb'),
        ccccccccccc: episode('ccccccccccc'),
    },
    watch: {
        aaaaaaaaaaa: {
            played: true,
            positionSeconds: 90,
        },
        bbbbbbbbbbb: {
            played: false,
            positionSeconds: 12.5,
        },
        ccccccccccc: {
            played: false,
            positionSeconds: 0,
        },
    },
    queue: [
        'ccccccccccc',
        'aaaaaaaaaaa',
    ],
    settings: {
        hidePlayed: true,
        hideShorts: true,
        minimumMinutes: 5,
    },
};

describe(summarizeLibrary.name, () => {
    it('counts an empty library', () => {
        assert.deepEquals(summarizeLibrary(emptyLibrary()), {
            subscriptions: 0,
            episodes: 0,
            played: 0,
            inProgress: 0,
            queued: 0,
        });
    });
    it('counts only current subscriptions and watched episodes', () => {
        assert.deepEquals(summarizeLibrary(fullLibrary), {
            subscriptions: 1,
            episodes: 3,
            played: 1,
            inProgress: 1,
            queued: 2,
        });
    });
    it('survives a backup round trip with progress, settings and queue order', () => {
        const result = parseLibrary(serializeLibrary(fullLibrary));
        assert.deepEquals(result, {
            ok: true,
            library: fullLibrary,
        });
    });
});
