import {assert} from '@augment-vir/assert';
import {describe, it, itCases} from '@augment-vir/test';
import {type Library} from './library-shapes.js';
import {emptyLibrary} from './library.js';
import {addToQueue, isQueued, listQueue, moveInQueue, removeFromQueue} from './queue.js';

function createLibrary(queue: string[]): Library {
    return {
        ...emptyLibrary(),
        episodes: Object.fromEntries(
            [
                'first',
                'second',
                'third',
            ].map((id) => {
                return [
                    id,
                    {
                        id,
                        channelId: 'channel',
                        title: id,
                        publishedAt: '2025-03-05T12:00:00Z',
                        thumbnailUrl: '',
                        isShort: false,
                    },
                ];
            }),
        ),
        queue,
    };
}

describe(isQueued.name, () => {
    it('finds only queued videos', () => {
        const library = createLibrary(['first']);
        assert.isTrue(
            isQueued({
                library,
                videoId: 'first',
            }),
        );
        assert.isFalse(
            isQueued({
                library,
                videoId: 'second',
            }),
        );
    });
});

describe(listQueue.name, () => {
    it('keeps the saved order and skips missing episodes', () => {
        const listed = listQueue(
            createLibrary([
                'third',
                'gone',
                'first',
            ]),
        );
        assert.deepEquals(
            listed.map((episode) => episode.id),
            [
                'third',
                'first',
            ],
        );
    });
});

describe(addToQueue.name, () => {
    it('appends a video once', () => {
        const added = addToQueue({
            library: createLibrary(['second']),
            videoId: 'first',
        });
        assert.deepEquals(added.queue, [
            'second',
            'first',
        ]);
        assert.strictEquals(
            addToQueue({
                library: added,
                videoId: 'first',
            }),
            added,
        );
    });
    it('ignores an unknown video', () => {
        const library = createLibrary([]);
        assert.strictEquals(
            addToQueue({
                library,
                videoId: 'gone',
            }),
            library,
        );
    });
});

describe(removeFromQueue.name, () => {
    it('removes only that video', () => {
        const library = createLibrary([
            'first',
            'second',
        ]);
        assert.deepEquals(
            removeFromQueue({
                library,
                videoId: 'first',
            }).queue,
            ['second'],
        );
        assert.strictEquals(
            removeFromQueue({
                library,
                videoId: 'third',
            }),
            library,
        );
    });
});

describe(moveInQueue.name, () => {
    function move({
        queue,
        videoId,
        direction,
    }: Readonly<{queue: string[]; videoId: string; direction: -1 | 1}>) {
        return moveInQueue({
            library: createLibrary(queue),
            videoId,
            direction,
        }).queue;
    }

    const queue = [
        'first',
        'second',
        'third',
    ];

    itCases(move, [
        {
            it: 'moves up',
            input: {
                queue,
                videoId: 'second',
                direction: -1,
            },
            expect: [
                'second',
                'first',
                'third',
            ],
        },
        {
            it: 'moves down',
            input: {
                queue,
                videoId: 'second',
                direction: 1,
            },
            expect: [
                'first',
                'third',
                'second',
            ],
        },
        {
            it: 'keeps the first entry at the top',
            input: {
                queue,
                videoId: 'first',
                direction: -1,
            },
            expect: queue,
        },
        {
            it: 'keeps the last entry at the bottom',
            input: {
                queue,
                videoId: 'third',
                direction: 1,
            },
            expect: queue,
        },
        {
            it: 'ignores a video that is not queued',
            input: {
                queue: ['first'],
                videoId: 'second',
                direction: -1,
            },
            expect: ['first'],
        },
        {
            it: 'moves past a missing episode',
            input: {
                queue: [
                    'first',
                    'gone',
                    'second',
                ],
                videoId: 'second',
                direction: -1,
            },
            expect: [
                'second',
                'gone',
                'first',
            ],
        },
    ]);
});
