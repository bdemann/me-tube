import {expect, type BrowserContext, type Page} from '@playwright/test';
import {test} from './fixtures.ts';

const channelId = `UC${'a'.repeat(22)}`;

const episodes = [
    {
        id: 'aaaaaaaaaaa',
        title: 'Unknown length',
        isShort: false,
    },
    {
        id: 'bbbbbbbbbbb',
        title: 'A Short',
        isShort: true,
    },
    {
        id: 'ccccccccccc',
        title: 'Five minutes',
        isShort: false,
        durationSeconds: 300,
    },
    {
        id: 'ddddddddddd',
        title: 'Played hour',
        isShort: false,
        durationSeconds: 3600,
    },
].map((entry) => {
    return {
        ...entry,
        channelId,
        publishedAt: '2025-03-05T12:00:00Z',
        thumbnailUrl: `https://i1.ytimg.com/vi/${entry.id}/hqdefault.jpg`,
    };
});

const library = {
    version: 1,
    channels: {
        [channelId]: {
            id: channelId,
            title: 'Alpha Channel',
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
        ddddddddddd: {
            played: true,
            positionSeconds: 0,
        },
    },
    queue: ['ccccccccccc'],
    settings: {
        hidePlayed: false,
        hideShorts: false,
        minimumMinutes: 0,
    },
};

/** Stores the library once, and fails every refresh so the stored one is what shows. */
async function openSettings({
    page,
    context,
}: Readonly<{page: Page; context: BrowserContext}>): Promise<void> {
    await context.route('**/api/feed?*', async (route) => {
        await route.fulfill({
            status: 502,
            json: {
                ok: false,
                error: 'YouTube did not answer as expected.',
            },
        });
    });
    await context.route('https://*.ytimg.com/**', async (route) => {
        await route.fulfill({
            status: 404,
        });
    });
    await context.addInitScript((stored) => {
        if (globalThis.localStorage.getItem('me-tube-library') == undefined) {
            globalThis.localStorage.setItem('me-tube-library', stored);
        }
    }, JSON.stringify(library));
    await page.goto('/settings');
}

async function readStored(page: Page): Promise<typeof library> {
    return JSON.parse(
        await page.evaluate(() => globalThis.localStorage.getItem('me-tube-library') || ''),
    );
}

test.use({
    allowFailedRequests: true,
});

test('saves filters, applies them to the feed and marks only visible rows', async ({
    page,
    context,
}) => {
    await openSettings({
        page,
        context,
    });
    await expect(page.getByText('Episodes of unknown length stay visible')).toBeVisible();

    const minutes = page.getByLabel('Minimum length in minutes');
    await page.getByLabel('Hide played episodes').check();
    await page.getByLabel('Hide Shorts').check();
    await minutes.fill('10');
    await minutes.blur();
    for (const invalid of [
        '-1',
        '1.5',
        'ten',
    ]) {
        await minutes.fill(invalid);
        await minutes.blur();
        await expect(page.getByText('The minimum is still 10.')).toBeVisible();
        await expect(minutes).toHaveValue(invalid);
    }
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);

    await page.reload();
    await expect(page.getByLabel('Hide played episodes')).toBeChecked();
    await expect(page.getByLabel('Hide Shorts')).toBeChecked();
    await expect(minutes).toHaveValue('10');

    await page.goto('/');
    await expect(page.locator('me-episode-row')).toHaveCount(1);
    await expect(page.locator('me-episode-row')).toContainText('Unknown length');
    await page
        .getByRole('button', {
            name: 'Mark all played',
        })
        .click();
    await page
        .getByRole('button', {
            name: 'Mark 1 played',
        })
        .click();
    await expect(page.getByText('Your filters in Settings hide every episode')).toBeVisible();

    const stored = await readStored(page);
    expect(Object.keys(stored.watch).sort()).toEqual([
        'aaaaaaaaaaa',
        'ddddddddddd',
    ]);
    expect(stored.queue).toEqual(['ccccccccccc']);
});
