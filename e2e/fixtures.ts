import {test as base, expect} from '@playwright/test';

/**
 * Every test gets a fresh browser context (so empty storage) and fails on any page error or console
 * error (a CSP violation shows up as one).
 */
export const test = base.extend<{noPageErrors: void; allowFailedRequests: boolean}>({
    /** For tests that mock failing API calls, which the browser itself reports in the console. */
    allowFailedRequests: false,
    noPageErrors: [
        async ({page, allowFailedRequests}, use) => {
            const problems: string[] = [];
            page.on('pageerror', (error) => {
                problems.push(`pageerror: ${error.message}`);
            });
            page.on('console', (message) => {
                const isExpected =
                    allowFailedRequests && message.text().startsWith('Failed to load resource');
                if (message.type() === 'error' && !isExpected) {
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
