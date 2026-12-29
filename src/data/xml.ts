const namedEntities: Readonly<Record<string, string>> = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    quot: '"',
};

const highestCodePoint = 0x10_ff_ff;

function decodeEntity(entity: string): string | undefined {
    if (!entity.startsWith('#')) {
        return namedEntities[entity];
    }
    const codePoint = entity.startsWith('#x')
        ? Number.parseInt(entity.slice(2), 16)
        : Number(entity.slice(1));
    return codePoint >= 0 && codePoint <= highestCodePoint
        ? String.fromCodePoint(codePoint)
        : undefined;
}

/** Decodes the XML entities found in feed text and HTML attributes. Unknown ones stay as written. */
export function decodeXmlText(text: string): string {
    return text.replaceAll(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
        return decodeEntity(entity) ?? match;
    });
}
