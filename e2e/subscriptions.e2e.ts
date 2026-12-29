import {expect, type BrowserContext, type Page} from '@playwright/test';
import {parseUrl} from 'url-vir';
import {test} from './fixtures.ts';

test.use({
    allowFailedRequests: true,
});

const alpha = {
    id: `UC${'a'.repeat(22)}`,
    title: 'Alpha Channel',
};
const beta = {
    id: `UC${'b'.repeat(22)}`,
    title: 'Beta Channel With A Very Long Name That Has To Wrap On A Narrow Phone',
};

type Mock = {
    failing: Set<string>;
    /** Feed requests wait for this. */
    held: Promise<void>;
    feedRequests: string[];
};

/** Fake Worker routes: nothing reaches YouTube. */
async function mockApi(context: BrowserContext): Promise<Mock> {
    const mock: Mock = {
        failing: new Set(),
        held: Promise.resolve(),
        feedRequests: [],
    };
    await context.route('**/api/channel?*', async (route) => {
        const query = parseUrl(route.request().url()).searchParams.q?.[0] ?? '';
        await route.fulfill({
            json: query.includes('beta') ? beta : alpha,
        });
    });
    await context.route('**/api/feed?*', async (route) => {
        const id = parseUrl(route.request().url()).searchParams.channelId?.[0] ?? '';
        mock.feedRequests.push(id);
        await mock.held;
        if (mock.failing.has(id)) {
            await route.fulfill({
                status: 502,
                json: {
                    ok: false,
                    error: 'YouTube did not answer as expected.',
                },
            });
            return;
        }
        const videoId = `${id.slice(2, 3)}0000000001`;
        await route.fulfill({
            json: {
                channelId: id,
                title: id === alpha.id ? alpha.title : beta.title,
                episodes: [
                    {
                        id: videoId,
                        channelId: id,
                        title: 'An episode',
                        publishedAt: '2026-01-01T00:00:00Z',
                        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                        isShort: false,
                    },
                ],
            },
        });
    });
    return mock;
}

async function add(page: Page, query: string): Promise<void> {
    await page.getByLabel('Channel @handle or link').fill(query);
    await page
        .getByRole('button', {
            name: 'Add',
            exact: true,
        })
        .click();
}

async function remove(page: Page, title: string): Promise<void> {
    await page
        .getByRole('button', {
            name: `Remove ${title}`,
        })
        .click();
    await page
        .getByRole('button', {
            name: 'Confirm removal',
        })
        .click();
}

function row(page: Page, title: string) {
    return page.getByRole('listitem').filter({
        hasText: title,
    });
}

test('adds two channels, refuses a duplicate and survives a partial failure', async ({
    page,
    context,
}) => {
    const mock = await mockApi(context);
    await page.goto('/subscriptions');
    await add(page, '@alpha');
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
    await add(page, '@beta');
    await expect(row(page, beta.title)).toContainText('1 saved episode');
    await add(page, '@alpha');
    await expect(page.getByRole('alert')).toContainText('already subscribed');
    await expect(page.getByRole('listitem')).toHaveCount(2);
    expect(mock.feedRequests).toHaveLength(2);
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);

    mock.failing.add(alpha.id);
    await page.reload();
    await expect(row(page, alpha.title)).toContainText('Not refreshed.');
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
    await expect(row(page, beta.title)).toContainText('1 saved episode');
    await expect(row(page, beta.title)).not.toContainText('Not refreshed.');
    expect(mock.feedRequests).toHaveLength(4);
});

test('keeps history through removal during a refresh, and resubscribes', async ({
    page,
    context,
}) => {
    const mock = await mockApi(context);
    const {promise, resolve} = Promise.withResolvers<void>();
    mock.held = promise;
    await page.goto('/subscriptions');
    await add(page, '@alpha');
    await expect(row(page, alpha.title)).toContainText('Refreshing…');
    await remove(page, alpha.title);
    await expect(page.getByText('No subscriptions yet.')).toBeVisible();

    const answered = page.waitForResponse('**/api/feed?*');
    resolve();
    await answered;
    await expect(page.getByText('No subscriptions yet.')).toBeVisible();
    expect(
        await page.evaluate(() => {
            return globalThis.localStorage.getItem('me-tube-library');
        }),
    ).toContain('"episodes":{}');

    await page.reload();
    await add(page, '@alpha');
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
    await remove(page, alpha.title);
    await add(page, '@alpha');
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
});

test('reopens offline with the saved subscriptions', async ({page, context}) => {
    await mockApi(context);
    await page.goto('/subscriptions');
    await add(page, '@alpha');
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
    });
    /** The service worker keeps a page once it has served it, so visit once more while online. */
    await page.reload();
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
    await context.unrouteAll();
    await context.setOffline(true);
    await page.reload();
    await expect(row(page, alpha.title)).toContainText('1 saved episode');
    await expect(row(page, alpha.title)).toContainText('Could not reach MeTube.');
});
