import {assert} from '@augment-vir/assert';
import {describe, it} from 'node:test';
import {checkShape} from './shape-check.js';

describe(checkShape.name, () => {
    const shape = {
        a: '',
    };

    it('accepts a match and rejects wrong types and extra keys', () => {
        assert.isTrue(
            checkShape(
                {
                    a: 'x',
                },
                shape,
            ),
        );
        assert.isFalse(
            checkShape(
                {
                    a: 1,
                },
                shape,
            ),
        );
        assert.isFalse(
            checkShape(
                {
                    a: 'x',
                    b: 1,
                },
                shape,
            ),
        );
    });
});
