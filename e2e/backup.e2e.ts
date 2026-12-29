import {expect, type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {test} from './fixtures.ts';

const key = 'me-tube-library';
const channelId = `UC${'a'.repeat(22)}`;

const backup = JSON.stringify({
    version: 1,
    channels: {
        [channelId]: {
            id: channelId,
            title: 'Example channel',
            isSubscribed: true,
        },
    },
    episodes: Object.fromEntries(
        [
            'aaaaaaaaaaa',
            'bbbbbbbbbbb',
        ].map((id) => {
            return [
                id,
                {
                    id,
                    channelId,
                    title: 'Example episode',
                    publishedAt: '2026-01-02T03:04:05Z',
                    thumbnailUrl: 'https://i.ytimg.com/vi/x/hqdefault.jpg',
                    isShort: false,
                },
            ];
        }),
    ),
    watch: {
        aaaaaaaaaaa: {
            played: false,
            positionSeconds: 42,
        },
    },
    queue: [
        'bbbbbbbbbbb',
        'aaaaaaaaaaa',
    ],
    settings: {
        hidePlayed: true,
        hideShorts: false,
        minimumMinutes: 3,
    },
});

async function stored(page: Page): Promise<string | null> {
    return await page.evaluate((storageKey) => globalThis.localStorage.getItem(storageKey), key);
}

async function pickFile(page: Page, content: string): Promise<void> {
    const chooser = page.waitForEvent('filechooser');
    await page
        .getByRole('button', {
            name: 'Restore from file',
        })
        .click();
    await (
        await chooser
    ).setFiles({
        name: 'backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(content),
    });
}

function button(page: Page, name: string) {
    return page.getByRole('button', {
        name,
    });
}

test('restores a backup after confirmation and exports it again', async ({page}) => {
    await page.goto('/settings');
    await pickFile(page, backup);
    await expect(page.getByText('In the backup: Subscriptions: 1 · Episodes: 2')).toBeVisible();
    expect(await stored(page)).toBeNull();
    expect(
        await page.evaluate(() => {
            return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        }),
    ).toBe(true);
    await button(page, 'Replace library').click();
    await expect(page.getByText('Backup restored.')).toBeVisible();
    expect(await stored(page)).toBe(backup);

    const download = page.waitForEvent('download');
    await button(page, 'Export backup').click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^me-tube-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(await readFile(await file.path(), 'utf8')).toBe(backup);
});

test('cancel and bad files leave the library alone', async ({page}) => {
    await page.goto('/settings');
    await pickFile(page, backup);
    await button(page, 'Replace library').click();

    await pickFile(page, backup.replace('"minimumMinutes":3', '"minimumMinutes":9'));
    await button(page, 'Cancel').click();
    await expect(button(page, 'Replace library')).toHaveCount(0);

    for (const [
        content,
        message,
    ] of [
        [
            '{broken',
            'not a valid MeTube backup',
        ],
        [
            '{"version":99}',
            'newer version',
        ],
        [
            backup.replace('https://', 'javascript://'),
            'not a valid MeTube backup',
        ],
    ] as const) {
        await pickFile(page, content);
        await expect(page.getByText(message)).toBeVisible();
        await expect(button(page, 'Replace library')).toHaveCount(0);
    }
    expect(await stored(page)).toBe(backup);
});

test('a storage failure keeps the prior library', async ({page}) => {
    await page.goto('/settings');
    await pickFile(page, backup);
    await button(page, 'Replace library').click();
    await page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });
    await pickFile(page, backup.replace('"minimumMinutes":3', '"minimumMinutes":9'));
    await button(page, 'Replace library').click();
    await expect(page.getByText('could not be saved')).toBeVisible();
    expect(await stored(page)).toBe(backup);
});
