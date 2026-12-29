import {expect, type Page} from '@playwright/test';
import {test} from './fixtures.ts';

async function expectScreen(page: Page, heading: string): Promise<void> {
    await expect(
        page.getByRole('heading', {
            level: 2,
            name: heading,
            exact: true,
        }),
    ).toBeVisible();
    /** Nothing may scroll sideways on a narrow phone. */
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);
}

async function openTab(page: Page, label: string): Promise<void> {
    await page
        .locator('kit-bottom-nav')
        .getByRole('link', {
            name: label,
        })
        .click();
}

async function openFromMenu(page: Page, label: string): Promise<void> {
    await page
        .getByRole('button', {
            name: 'Menu',
        })
        .click();
    await page
        .getByRole('button', {
            name: label,
        })
        .click();
}

test('bottom tabs and the drawer reach every screen', async ({page}) => {
    await page.goto('/');
    await expectScreen(page, 'Feed');
    for (const [
        label,
        path,
    ] of [
        [
            'Subscriptions',
            '/subscriptions',
        ],
        [
            'Queue',
            '/queue',
        ],
        [
            'Feed',
            '/',
        ],
    ] as const) {
        await openTab(page, label);
        await expectScreen(page, label);
        await expect(page).toHaveURL(path);
        await expect(page.locator('kit-bottom-nav a[aria-current="page"]')).toHaveText(label);
    }
    await openFromMenu(page, 'Settings');
    await expectScreen(page, 'Settings');
    await expect(page).toHaveURL('/settings');
    await openFromMenu(page, 'About');
    await expect(page.locator('kit-about-page')).toContainText('MeTube');
    await expect(page).toHaveURL('/about');
});

test('a reload stays on the same screen', async ({page}) => {
    for (const [
        path,
        heading,
    ] of [
        [
            '/',
            'Feed',
        ],
        [
            '/subscriptions',
            'Subscriptions',
        ],
        [
            '/queue',
            'Queue',
        ],
        [
            '/settings',
            'Settings',
        ],
    ] as const) {
        await page.goto(path);
        await expectScreen(page, heading);
        await page.reload();
        await expectScreen(page, heading);
        await expect(page).toHaveURL(path);
    }
});

test('an unknown path falls back to the feed', async ({page}) => {
    await page.goto('/nonsense');
    await expectScreen(page, 'Feed');
    await expect(page).toHaveURL('/');
});

test('can be installed and registers its service worker', async ({page}) => {
    await page.goto('/');
    const manifestPath = await page.locator('link[rel="manifest"]').getAttribute('href');
    const manifest = (await (await page.request.get(manifestPath ?? '')).json()) as {
        name: string;
        display: string;
        start_url: string;
        icons: {src: string; sizes: string; purpose: string}[];
    };
    expect(manifest.name).toBe('MeTube');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
        '192x192 any',
        '512x512 any',
        '512x512 maskable',
    ]);
    for (const icon of manifest.icons) {
        const response = await page.request.get(icon.src);
        expect(response.headers()['content-type']).toBe('image/png');
    }
    const scriptUrl = await page.evaluate(async () => {
        return (await navigator.serviceWorker.ready).active?.scriptURL;
    });
    expect(scriptUrl).toContain('/sw.js');
});

test('a fresh install opens offline after one visit', async ({page, context}) => {
    await page.goto('/');
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
    });
    await context.setOffline(true);
    await page.reload();
    await expectScreen(page, 'Feed');
    /** A route never visited online uses the same shell. */
    await page.goto('/settings');
    await expectScreen(page, 'Settings');
});
