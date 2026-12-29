import {expect} from '@playwright/test';
import {test} from './fixtures.ts';

const key = 'me-tube-library';

const emptyV1 = JSON.stringify({
    version: 1,
    channels: {},
    episodes: {},
    watch: {},
    queue: [],
    settings: {
        hidePlayed: false,
        hideShorts: false,
        minimumMinutes: 0,
    },
});

for (const [
    name,
    stored,
    message,
] of [
    [
        'a valid library loads quietly',
        emptyV1,
        undefined,
    ],
    [
        'damaged data is reported and not rewritten by loading',
        '{broken',
        'set aside',
    ],
    [
        'a newer library is reported and left alone',
        '{"version":99}',
        'newer version',
    ],
] as const) {
    test(name, async ({page}) => {
        await page.goto('/');
        await page.evaluate(
            ([
                storageKey,
                value,
            ]) => {
                globalThis.localStorage.setItem(storageKey, value);
            },
            [
                key,
                stored,
            ] as const,
        );
        await page.reload();
        await expect(
            page.getByRole('heading', {
                level: 2,
                name: 'Feed',
            }),
        ).toBeVisible();
        if (message) {
            await expect(page.getByRole('alert')).toContainText(message);
        } else {
            await expect(page.getByRole('alert')).toHaveCount(0);
        }
        expect(
            await page.evaluate((storageKey) => {
                return globalThis.localStorage.getItem(storageKey);
            }, key),
        ).toBe(stored);
    });
}
