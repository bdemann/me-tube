const {baseConfig} = require('@virmator/spellcheck/configs/cspell.config.base.cjs');

module.exports = {
    ...baseConfig,
    ignorePaths: [
        ...(baseConfig.ignorePaths ?? []),
        '.claude/**',
        '.not-committed/**',
        '.wrangler/**',
        'test-results/**',
        'playwright-report/**',
        '.dev.vars',
    ],
    words: [
        ...baseConfig.words,
        'apos',
        'bdemann',
        'Cloudflare',
        'demann',
        'haspopup',
        'hqdefault',
        'maskable',
        'metube',
        'navigations',
        'nosniff',
        'notarget',
        'precached',
        'precaching',
        'runstorm',
        'virmator',
        'wrangler',
        'ytimg',
    ],
};
