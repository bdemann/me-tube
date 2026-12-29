import {itCases} from '@augment-vir/test';
import {describe} from 'node:test';
import {decodeXmlText} from './xml.js';

describe(decodeXmlText.name, () => {
    itCases(decodeXmlText, [
        {
            it: 'decodes named and numeric entities',
            input: 'A &amp; B &lt;&gt; &quot;&apos; &#39;&#x1F600;',
            expect: "A & B <> \"' '😀",
        },
        {
            it: 'keeps unknown and out of range entities',
            input: '&nope; &#99999999;',
            expect: '&nope; &#99999999;',
        },
        {
            it: 'decodes only once',
            input: '&amp;lt;',
            expect: '&lt;',
        },
    ]);
});
