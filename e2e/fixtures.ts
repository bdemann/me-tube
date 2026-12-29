import {test as base, expect} from '@playwright/test';

/**
 * Every test gets a fresh browser context (so empty storage) and fails on any page error or console
 * error (a CSP violation shows up as one).
 */
export const test = base.extend<{noPageErrors: void}>({
    noPageErrors: [
        async ({page}, use) => {
            const problems: string[] = [];
            page.on('pageerror', (error) => {
                problems.push(`pageerror: ${error.message}`);
            });
            page.on('console', (message) => {
                if (message.type() === 'error') {
                    problems.push(`console error: ${message.text()}`);
                }
            });
            await use();
            expect(problems).toEqual([]);
        },
        {
            auto: true,
        },
    ],
});
