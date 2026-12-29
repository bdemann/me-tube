import {expect, type BrowserContext, type Page} from '@playwright/test';
import {test} from './fixtures.ts';

const channelId = `UC${'a'.repeat(22)}`;

function createEpisode({id, title, day}: Readonly<{id: string; title: string; day: number}>) {
    return {
        id,
        channelId,
        title,
        publishedAt: `2025-03-0${day}T12:00:00Z`,
        thumbnailUrl: `https://i1.ytimg.com/vi/${id}/hqdefault.jpg`,
        isShort: false,
    };
}

const alpha = createEpisode({
    id: 'alphaVideo1',
    title: 'Alpha episode',
    day: 3,
});
const beta = createEpisode({
    id: 'betaVideo_2',
    title: 'Beta episode',
    day: 2,
});
const gamma = createEpisode({
    id: 'gammaVideo3',
    title: 'Gamma episode with a fairly long title that wraps on a narrow phone',
    day: 1,
});

/** Stands in for the IFrame API; the test ends a video through `window.fakePlayer`. */
const fakeApi = `
    window.YT = {
        Player: class {
            constructor(target, options) {
                const fake = {options, playCalls: 0};
                window.fakePlayer = fake;
                const frame = document.createElement('iframe');
                frame.title = 'Fake player';
                frame.src = 'https://www.youtube.com/embed/' + options.videoId;
                target.replaceWith(frame);
                this.getCurrentTime = () => 600;
                this.getDuration = () => 600;
                this.playVideo = () => fake.playCalls++;
                this.destroy = () => frame.remove();
                setTimeout(() => options.events.onReady(), 0);
            }
        },
    };
    window.onYouTubeIframeAPIReady();
`;

type FakeWindow = typeof globalThis & {
    fakePlayer?: {
        options: {
            videoId: string;
            events: {onStateChange: (event: {data: number}) => void};
        };
        playCalls: number;
    };
};

test.use({
    allowFailedRequests: true,
    serviceWorkers: 'block',
});

async function openApp({
    page,
    context,
    queue = [],
    isSubscribed = true,
    path = '/',
}: Readonly<{
    page: Page;
    context: BrowserContext;
    queue?: string[];
    isSubscribed?: boolean;
    path?: string;
}>): Promise<void> {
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
    await context.route('https://www.youtube.com/**', async (route) => {
        const isApi = route.request().url().endsWith('/iframe_api');
        await route.fulfill(
            isApi
                ? {
                      contentType: 'text/javascript',
                      body: fakeApi,
                  }
                : {
                      contentType: 'text/html',
                      body: '<!doctype html><title>Fake embed</title>',
                  },
        );
    });
    await context.addInitScript(
        (stored) => {
            if (globalThis.localStorage.getItem('me-tube-library') == undefined) {
                globalThis.localStorage.setItem('me-tube-library', stored);
            }
        },
        JSON.stringify({
            version: 1,
            channels: {
                [channelId]: {
                    id: channelId,
                    title: 'Alpha Channel',
                    isSubscribed,
                },
            },
            episodes: {
                [alpha.id]: alpha,
                [beta.id]: beta,
                [gamma.id]: gamma,
            },
            watch: {},
            queue,
            settings: {
                hidePlayed: false,
                hideShorts: false,
                minimumMinutes: 0,
            },
        }),
    );
    await page.goto(path);
}

async function readQueue(page: Page): Promise<string[]> {
    return await page.evaluate(() => {
        const library = JSON.parse(globalThis.localStorage.getItem('me-tube-library') || '{}') as {
            queue: string[];
        };
        return library.queue;
    });
}

async function chooseRowAction({
    page,
    title,
    action,
}: Readonly<{page: Page; title: string; action: string}>): Promise<void> {
    await page
        .getByRole('button', {
            name: `More for ${title}`,
        })
        .click();
    await page
        .getByRole('button', {
            name: action,
        })
        .click();
}

function button(page: Page, name: string) {
    return page.getByRole('button', {
        name,
        exact: true,
    });
}

test('adds once from the feed, reorders, removes and survives a reload', async ({
    page,
    context,
}) => {
    await openApp({
        page,
        context,
    });
    for (const episode of [
        alpha,
        beta,
        gamma,
    ]) {
        await chooseRowAction({
            page,
            title: episode.title,
            action: 'Add to queue',
        });
    }
    /** A queued row offers removal instead, so it can't be added twice. */
    await page
        .getByRole('button', {
            name: `More for ${alpha.title}`,
        })
        .click();
    await expect(button(page, 'Add to queue')).toHaveCount(0);
    await expect(button(page, 'Remove from queue')).toBeVisible();
    await expect(page).toHaveURL('/');
    await expect(page.locator('iframe')).toHaveCount(0);

    await page.locator('kit-bottom-nav').getByText('Queue').click();
    const entries = page.locator('me-queue-screen li');
    await expect(entries).toContainText([
        alpha.title,
        beta.title,
        gamma.title,
    ]);
    await expect(button(page, `Move up ${alpha.title}`)).toBeDisabled();
    await expect(button(page, `Move down ${gamma.title}`)).toBeDisabled();
    /** At the top, "up" does nothing. */
    await button(page, `Move up ${alpha.title}`).click({
        force: true,
    });

    /** By keyboard, with focus following the moved entry. */
    await button(page, `Move down ${alpha.title}`).focus();
    await page.keyboard.press('Enter');
    await expect(entries).toContainText([
        beta.title,
        alpha.title,
        gamma.title,
    ]);
    await expect(button(page, `Move down ${alpha.title}`)).toBeFocused();
    await button(page, `Move up ${gamma.title}`).click();
    await expect(entries).toContainText([
        beta.title,
        gamma.title,
        alpha.title,
    ]);

    await page.reload();
    await expect(entries).toContainText([
        beta.title,
        gamma.title,
        alpha.title,
    ]);
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);

    await button(page, `Remove ${gamma.title} from queue`).click();
    await expect(button(page, `Remove ${alpha.title} from queue`)).toBeFocused();
    expect(await readQueue(page)).toEqual([
        beta.id,
        alpha.id,
    ]);
    await button(page, `Remove ${alpha.title} from queue`).click();
    await button(page, `Remove ${beta.title} from queue`).click();
    await expect(page.getByText('Your queue is empty.')).toBeVisible();
});

test('plays only when asked, never advances, keeps played entries and goes back', async ({
    page,
    context,
}) => {
    await openApp({
        page,
        context,
        path: '/queue',
        isSubscribed: false,
        queue: [
            alpha.id,
            beta.id,
        ],
    });
    await expect(page.locator('me-queue-screen li')).toHaveCount(2);
    await expect(page.locator('iframe')).toHaveCount(0);

    await button(page, `Play ${alpha.title}`).click();
    await expect(page.locator('iframe[title="Fake player"]')).toBeVisible();
    await page.evaluate(() => {
        (globalThis as FakeWindow).fakePlayer?.options.events.onStateChange({
            data: 0,
        });
    });

    /** Ending returns to the queue: the waiting entry is not opened or played. */
    await expect(page).toHaveURL('/queue');
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(
        await page.evaluate(() => {
            const fake = (globalThis as FakeWindow).fakePlayer;
            return {
                videoId: fake?.options.videoId,
                playCalls: fake?.playCalls,
            };
        }),
    ).toEqual({
        videoId: alpha.id,
        playCalls: 0,
    });
    await expect(page.locator('me-queue-screen li').first()).toContainText('✓ Played');
    expect(await readQueue(page)).toEqual([
        alpha.id,
        beta.id,
    ]);

    await button(page, `Play ${beta.title}`).click();
    await button(page, '‹ Back').click();
    await expect(page).toHaveURL('/queue');
});
