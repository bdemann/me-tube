import {defineEslintConfig} from '@virmator/lint/configs/eslint.config.base.js';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default [
    ...defineEslintConfig(__dirname),
    {
        ignores: [
            /** Add file globs that should be ignored. */
            '.claude/**',
            '.not-committed/**',
            '.wrangler/**',
            'test-results/**',
            'playwright-report/**',
        ],
    },
    {
        files: [
            'src/worker/**/*.ts',
            /** Shared with the Worker. */
            'src/data/youtube.ts',
        ],
        rules: {
            /** Url-vir's parseUrl compiles shapes with new Function, which Workers requests forbid. */
            '@virmator/prefer-parse-url': 'off',
        },
    },
];
