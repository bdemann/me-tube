import {expect, type BrowserContext, type Page} from '@playwright/test';
import {test} from './fixtures.ts';

const alpha = `UC${'a'.repeat(22)}`;
const beta = `UC${'b'.repeat(22)}`;

/** A 1x1 PNG, so no request reaches YouTube. */
const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8z8BQDwAEhQGAhWpXKQAAAABJRU5ErkJggg==',
    'base64',
);

function episode({
    id,
    channelId,
    title,
    publishedAt,
    durationSeconds,
}: Readonly<{
    id: string;
    channelId: string;
    title: string;
    publishedAt: string;
    durationSeconds?: number;
}>) {
    return {
        id,
        channelId,
        title,
        publishedAt,
        thumbnailUrl: `https://i1.ytimg.com/vi/${id}/hqdefault.jpg`,
        isShort: false,
        ...(durationSeconds
            ? {
                  durationSeconds,
              }
            : {}),
    };
}

const episodes = [
    episode({
        id: 'aaaaaaaaaaa',
        channelId: alpha,
        title: 'Older alpha episode',
        publishedAt: '2025-03-01T12:00:00Z',
        durationSeconds: 600,
    }),
    episode({
        id: 'bbbbbbbbbbb',
        channelId: beta,
        title: 'A beta episode with a very long title that has to wrap on a narrow phone screen',
        publishedAt: '2025-03-04T12:00:00Z',
    }),
    episode({
        id: 'ccccccccccc',
        channelId: alpha,
        title: 'Newest alpha episode',
        publishedAt: '2025-03-05T12:00:00Z',
    }),
];

const library = {
    version: 1,
    channels: {
        [alpha]: {
            id: alpha,
            title: 'Alpha Channel',
            isSubscribed: true,
        },
        [beta]: {
            id: beta,
            title: 'Beta Channel',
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
        aaaaaaaaaaa: {
            played: false,
            positionSeconds: 150,
        },
    },
    queue: [],
    settings: {
        hidePlayed: false,
        hideShorts: false,
        minimumMinutes: 0,
    },
};

/** Stores the library once, and fails every refresh so the stored one is what shows. */
async function openFeed({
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
            contentType: 'image/png',
            body: pixel,
        });
    });
    await context.addInitScript((stored) => {
        if (globalThis.localStorage.getItem('me-tube-library') == undefined) {
            globalThis.localStorage.setItem('me-tube-library', stored);
        }
    }, JSON.stringify(library));
    await page.goto('/');
}

test.use({
    allowFailedRequests: true,
});

function rows(page: Page) {
    return page.locator('me-episode-row');
}

test('lists days newest first and filters by channel', async ({page, context}) => {
    await openFeed({
        page,
        context,
    });
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(0)).toContainText('Newest alpha episode');
    await expect(rows(page).nth(2)).toContainText('Older alpha episode');
    await expect(rows(page).nth(2)).toContainText('10:00');
    await expect(rows(page).nth(2)).toContainText('Watched 2:30');
    await expect(rows(page).nth(2).getByRole('progressbar')).toBeVisible();
    await expect(
        page.getByRole('heading', {
            level: 3,
        }),
    ).toHaveCount(3);
    await expect
        .poll(() => {
            return rows(page)
                .nth(0)
                .locator('img')
                .evaluate((image: HTMLImageElement) => image.naturalWidth);
        })
        .toBe(1);
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);

    await page.getByLabel('Channel').selectOption({
        label: 'Beta Channel',
    });
    await expect(rows(page)).toHaveCount(1);
});

test('marks one and all visible episodes, and keeps it after a reload', async ({page, context}) => {
    await openFeed({
        page,
        context,
    });
    const older = rows(page).filter({
        hasText: 'Older alpha episode',
    });
    await older
        .getByRole('button', {
            name: 'More for Older alpha episode',
        })
        .click();
    await older
        .getByRole('button', {
            name: 'Mark played',
        })
        .click();
    await expect(older).toContainText('Played');
    await expect(older).not.toContainText('Watched');

    await page.getByLabel('Channel').selectOption({
        label: 'Beta Channel',
    });
    await page
        .getByRole('button', {
            name: 'Mark all played',
        })
        .click();
    await expect(page.getByText('Mark 1 episode as played?')).toBeVisible();
    await page
        .getByRole('button', {
            name: 'Mark 1 played',
        })
        .click();
    await expect(page.getByText('All caught up.')).toBeVisible();

    await page.reload();
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByText('✓ Played')).toHaveCount(2);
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
    await expect(page.getByText('All caught up.')).toBeVisible();

    await older
        .getByRole('button', {
            name: 'More for Older alpha episode',
        })
        .click();
    await older
        .getByRole('button', {
            name: 'Mark unplayed',
        })
        .click();
    await expect(older).not.toContainText('Played');
    await expect(older).not.toContainText('Watched');
});

test('invites a first subscription', async ({page}) => {
    await page.goto('/');
    await page
        .getByRole('link', {
            name: 'Add a channel',
        })
        .click();
    await expect(page).toHaveURL('/subscriptions');
});
