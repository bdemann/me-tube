import {expect, type BrowserContext, type Page} from '@playwright/test';
import {e2eOrigin} from './e2e-settings.ts';
import {test} from './fixtures.ts';

const channelId = `UC${'a'.repeat(22)}`;
const videoId = 'aB3_cD4-eF5';

const episode = {
    id: videoId,
    channelId,
    title: 'An alpha episode with a fairly long title that wraps on a narrow phone',
    publishedAt: '2025-03-05T12:00:00Z',
    thumbnailUrl: `https://i1.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    isShort: false,
};

/**
 * Stands in for the IFrame API: it frames a (also faked) embed page, so the CSP applies, and lets
 * the test drive the player through `window.fakePlayer`.
 */
const fakeApi = `
    window.YT = {
        Player: class {
            constructor(target, options) {
                const fake = {options, time: 0, duration: 600, destroyed: false, playCalls: 0};
                window.fakePlayer = fake;
                const frame = document.createElement('iframe');
                frame.title = 'Fake player';
                frame.src = 'https://www.youtube.com/embed/' + options.videoId;
                target.replaceWith(frame);
                this.getCurrentTime = () => fake.time;
                this.getDuration = () => fake.duration;
                this.playVideo = () => fake.playCalls++;
                this.destroy = () => {
                    fake.destroyed = true;
                    frame.remove();
                };
                setTimeout(() => options.events.onReady(), 0);
            }
        },
    };
    window.onYouTubeIframeAPIReady();
`;

type FakePlayer = {
    options: {
        videoId: string;
        playerVars: Record<string, string | number>;
        events: {
            onStateChange: (event: {data: number}) => void;
            onError: (event: {data: number}) => void;
        };
    };
    time: number;
    destroyed: boolean;
    playCalls: number;
};

type FakeWindow = typeof globalThis & {fakePlayer?: FakePlayer};

const states = {
    ended: 0,
    playing: 1,
    paused: 2,
};

test.use({
    allowFailedRequests: true,
    /** So every request, YouTube's included, is one these routes answer. */
    serviceWorkers: 'block',
});

async function openFeed({
    page,
    context,
    watch = {},
    path = '/',
}: Readonly<{
    page: Page;
    context: BrowserContext;
    watch?: Record<string, {played: boolean; positionSeconds: number}>;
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
                    isSubscribed: true,
                },
            },
            episodes: {
                [videoId]: episode,
            },
            watch,
            queue: [],
            settings: {
                hidePlayed: false,
                hideShorts: false,
                minimumMinutes: 0,
            },
        }),
    );
    await page.goto(path);
}

async function openPlayer(page: Page): Promise<void> {
    await page
        .locator('me-episode-row')
        .getByRole('button', {
            name: episode.title,
        })
        .first()
        .click();
    await waitForPlayer(page);
}

async function waitForPlayer(page: Page): Promise<void> {
    await expect(page.locator('iframe[title="Fake player"]')).toBeVisible();
    /** The duration is saved once the player is ready. */
    await expect.poll(async () => (await readLibrary(page)).duration).toBe(600);
}

async function emit({
    page,
    state,
    time,
}: Readonly<{page: Page; state: number; time: number}>): Promise<void> {
    await page.evaluate(
        ({state: data, time: position}) => {
            const fake = (globalThis as FakeWindow).fakePlayer;
            if (fake) {
                fake.time = position;
                fake.options.events.onStateChange({
                    data,
                });
            }
        },
        {
            state,
            time,
        },
    );
}

async function readLibrary(page: Page) {
    return await page.evaluate((id) => {
        const library = JSON.parse(globalThis.localStorage.getItem('me-tube-library') || '{}') as {
            episodes: Record<string, {durationSeconds?: number}>;
            watch: Record<string, {played: boolean; positionSeconds: number}>;
        };
        return {
            duration: library.episodes[id]?.durationSeconds,
            watch: library.watch[id],
        };
    }, videoId);
}

test('resumes, saves on pause and on leaving, and never plays by itself', async ({
    page,
    context,
}) => {
    await openFeed({
        page,
        context,
        watch: {
            [videoId]: {
                played: false,
                positionSeconds: 150,
            },
        },
    });
    await openPlayer(page);
    await expect(page).toHaveURL(`/watch/${videoId}`);
    /** What makes "Back" go back in history rather than push another feed. */
    expect(await page.evaluate(() => globalThis.history.state as unknown)).toEqual({
        fromApp: true,
    });
    const vars = await page.evaluate(() => {
        return (globalThis as FakeWindow).fakePlayer?.options.playerVars;
    });
    expect(vars).toEqual({
        rel: 0,
        autoplay: 0,
        playsinline: 1,
        origin: e2eOrigin,
        start: 150,
    });
    const box = await page.locator('iframe[title="Fake player"]').boundingBox();
    expect(box?.width).toBe(360);
    expect(box?.height).toBeGreaterThanOrEqual(200);
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);

    await emit({
        page,
        state: states.playing,
        time: 151,
    });
    await emit({
        page,
        state: states.paused,
        time: 200,
    });
    expect((await readLibrary(page)).watch).toEqual({
        played: false,
        positionSeconds: 200,
    });

    await page.evaluate(() => {
        const fake = (globalThis as FakeWindow).fakePlayer;
        if (fake) {
            fake.time = 230;
        }
        globalThis.dispatchEvent(new Event('pagehide'));
    });
    expect((await readLibrary(page)).watch?.positionSeconds).toBe(230);

    await page.evaluate(() => {
        const fake = (globalThis as FakeWindow).fakePlayer;
        if (fake) {
            fake.time = 240;
        }
    });
    await page
        .getByRole('button', {
            name: 'Back',
        })
        .click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('me-episode-row')).toContainText('Watched 4:00');
    expect(
        await page.evaluate(() => {
            const fake = (globalThis as FakeWindow).fakePlayer;
            return {
                destroyed: fake?.destroyed,
                playCalls: fake?.playCalls,
            };
        }),
    ).toEqual({
        destroyed: true,
        playCalls: 0,
    });
});

test('marks played at 95%, stays until the end, then returns and replays from 0', async ({
    page,
    context,
}) => {
    await openFeed({
        page,
        context,
    });
    await openPlayer(page);
    await emit({
        page,
        state: states.playing,
        time: 0,
    });
    await emit({
        page,
        state: states.paused,
        time: 564,
    });
    expect((await readLibrary(page)).watch?.played).toBe(false);
    await emit({
        page,
        state: states.playing,
        time: 570,
    });
    expect((await readLibrary(page)).watch?.played).toBe(true);
    await expect(page).toHaveURL(`/watch/${videoId}`);

    await emit({
        page,
        state: states.ended,
        time: 600,
    });
    await expect(page).toHaveURL('/');
    await expect(page.getByText('✓ Played')).toBeVisible();

    await openPlayer(page);
    expect(
        await page.evaluate(() => {
            return (globalThis as FakeWindow).fakePlayer?.options.playerVars['start'];
        }),
    ).toBe(0);
});

test('explains a blocked embed and survives a reload of the player', async ({page, context}) => {
    await openFeed({
        page,
        context,
        path: `/watch/${videoId}`,
    });
    await waitForPlayer(page);
    await page.evaluate(() => {
        (globalThis as FakeWindow).fakePlayer?.options.events.onError({
            data: 150,
        });
    });
    await expect(page.getByRole('alert')).toContainText('does not allow this video');
    expect((await readLibrary(page)).watch).toBeUndefined();
    await page
        .getByRole('button', {
            name: 'Back',
        })
        .click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('me-episode-row')).toHaveCount(1);
});
