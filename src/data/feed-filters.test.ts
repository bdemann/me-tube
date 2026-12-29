import {assert} from '@augment-vir/assert';
import {itCases} from '@augment-vir/test';
import {describe, it} from 'node:test';
import {createFeedFilter, parseMinimumMinutes} from './feed-filters.js';
import {selectFeedEpisodes} from './feed.js';
import {type Episode, type Library, type Settings} from './library-shapes.js';
import {emptyLibrary} from './library.js';
import {saveDuration} from './playback.js';

const channelId = `UC${'a'.repeat(22)}`;

function episode(id: string, overrides: Readonly<Partial<Episode>> = {}): Episode {
    return {
        id,
        channelId,
        title: id,
        publishedAt: '2025-03-01T12:00:00Z',
        thumbnailUrl: `https://i1.ytimg.com/vi/${id}/hqdefault.jpg`,
        isShort: false,
        ...overrides,
    };
}

function createLibrary(settings: Readonly<Partial<Settings>>): Library {
    const episodes = [
        episode('unknown0000'),
        episode('short000000', {
            isShort: true,
        }),
        episode('below000000', {
            durationSeconds: 599,
        }),
        episode('equal000000', {
            durationSeconds: 600,
        }),
        episode('played00000', {
            durationSeconds: 900,
        }),
    ];
    return {
        ...emptyLibrary(),
        channels: {
            [channelId]: {
                id: channelId,
                title: 'Alpha',
                isSubscribed: true,
            },
        },
        episodes: Object.fromEntries(
            episodes.map((entry) => {
                return [
                    entry.id,
                    entry,
                ];
            }),
        ),
        watch: {
            played00000: {
                played: true,
                positionSeconds: 0,
            },
        },
        queue: ['below000000'],
        settings: {
            ...emptyLibrary().settings,
            ...settings,
        },
    };
}

function visibleIds(library: Readonly<Library>): string[] {
    return selectFeedEpisodes({
        library,
        include: createFeedFilter(library),
    }).map((entry) => entry.id);
}

describe(createFeedFilter.name, () => {
    itCases(
        (settings: Partial<Settings>) => visibleIds(createLibrary(settings)),
        [
            {
                it: 'shows everything by default',
                input: {},
                expect: [
                    'below000000',
                    'equal000000',
                    'played00000',
                    'short000000',
                    'unknown0000',
                ],
            },
            {
                it: 'hides played episodes',
                input: {
                    hidePlayed: true,
                },
                expect: [
                    'below000000',
                    'equal000000',
                    'short000000',
                    'unknown0000',
                ],
            },
            {
                it: 'hides Shorts',
                input: {
                    hideShorts: true,
                },
                expect: [
                    'below000000',
                    'equal000000',
                    'played00000',
                    'unknown0000',
                ],
            },
            {
                it: 'keeps the threshold and unknown lengths',
                input: {
                    minimumMinutes: 10,
                },
                expect: [
                    'equal000000',
                    'played00000',
                    'short000000',
                    'unknown0000',
                ],
            },
            {
                it: 'combines filters',
                input: {
                    hidePlayed: true,
                    hideShorts: true,
                    minimumMinutes: 10,
                },
                expect: [
                    'equal000000',
                    'unknown0000',
                ],
            },
        ],
    );

    it('applies a length learned during playback without touching the queue', () => {
        const library = createLibrary({
            minimumMinutes: 10,
        });
        const learned = saveDuration({
            library,
            videoId: 'unknown0000',
            durationSeconds: 30,
        });
        assert.isFalse(visibleIds(learned).includes('unknown0000'));
        assert.deepEquals(learned.queue, library.queue);
        assert.deepEquals(learned.watch, library.watch);
    });
});

describe(parseMinimumMinutes.name, () => {
    itCases(parseMinimumMinutes, [
        {
            it: 'reads whole minutes',
            input: '15',
            expect: 15,
        },
        {
            it: 'trims',
            input: ' 007 ',
            expect: 7,
        },
        {
            it: 'reads zero',
            input: '0',
            expect: 0,
        },
        {
            it: 'treats blank as off',
            input: '',
            expect: 0,
        },
        {
            it: 'rejects negatives',
            input: '-1',
            expect: undefined,
        },
        {
            it: 'rejects fractions',
            input: '1.5',
            expect: undefined,
        },
        {
            it: 'rejects exponents',
            input: '1e3',
            expect: undefined,
        },
        {
            it: 'rejects words',
            input: 'ten',
            expect: undefined,
        },
        {
            it: 'rejects huge numbers',
            input: '9'.repeat(30),
            expect: undefined,
        },
    ]);
});
