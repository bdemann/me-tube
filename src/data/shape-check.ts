import {Value} from '@sinclair/typebox/value';
import {defineShape, type Shape} from 'object-shape-tester';

/**
 * Type guard that checks a value against a shape (extra keys rejected) using TypeBox's interpreted
 * `Value.Check`. Unlike object-shape-tester's `checkValidShape`, this never uses `new Function`, so
 * it is safe in the Worker and under a strict CSP.
 */
export function checkShape<const Init>(
    value: unknown,
    shape: Init,
): value is Shape<Init>['runtimeType'] {
    /** `$_schemaNoExtraKeys` is an object-shape-tester internal; the tests guard against changes. */
    return Value.Check(defineShape(shape as any).$_schemaNoExtraKeys, value);
}
