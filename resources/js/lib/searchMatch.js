export function normalizeSearchText(text) {
    if (!text) return '';
    return String(text)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function tokenizeSearchQuery(normalizedQuery) {
    if (!normalizedQuery) return [];
    const seen = new Set();
    const out = [];
    for (const part of normalizedQuery.split(' ')) {
        if (part && !seen.has(part)) {
            seen.add(part);
            out.push(part);
        }
    }
    return out;
}

function hasTokenMatch(haystack, token) {
    if (!haystack || !token) return false;
    return ` ${haystack}`.includes(` ${token}`);
}

function hasPhraseMatch(haystack, phrase) {
    if (!haystack || !phrase) return false;
    return ` ${haystack} `.includes(` ${phrase} `);
}

function containsAllTokens(haystack, tokens) {
    if (!haystack || tokens.length === 0) return false;
    return tokens.every((t) => hasTokenMatch(haystack, t));
}

function hasWholeWord(haystack, token) {
    if (!haystack || !token) return false;
    return ` ${haystack} `.includes(` ${token} `);
}

export function scoreImageMatch(img, rawQuery) {
    const normQ = normalizeSearchText(rawQuery);
    const tokens = tokenizeSearchQuery(normQ);
    if (tokens.length === 0) return 0;

    const nameNorm = normalizeSearchText(img?.name || '');
    const altNorm = normalizeSearchText(img?.altText || '');
    const descNorm = normalizeSearchText(img?.description || '');
    const fileNorm = normalizeSearchText(img?.filename || '');

    const tagNorms = Array.isArray(img?.tags)
        ? img.tags.map((t) => normalizeSearchText(t)).filter(Boolean)
        : [];
    const allTagsJoined = tagNorms.join(' ');

    const combined = `${allTagsJoined} ${nameNorm} ${altNorm} ${descNorm} ${fileNorm}`.trim();
    let matchedCount = 0;
    for (const tok of tokens) {
        if (hasTokenMatch(combined, tok)) matchedCount += 1;
    }
    if (matchedCount === 0) return 0;

    const allMatched = matchedCount === tokens.length;
    let score = allMatched ? 2000 : matchedCount * 200;

    let bestTagScore = 0;
    for (const nt of tagNorms) {
        if (nt === normQ) bestTagScore = Math.max(bestTagScore, 1000);
        else if (hasPhraseMatch(nt, normQ)) bestTagScore = Math.max(bestTagScore, 500);
        else if (allMatched && containsAllTokens(nt, tokens)) bestTagScore = Math.max(bestTagScore, 360);
        else {
            for (const tok of tokens) {
                if (nt === tok) bestTagScore = Math.max(bestTagScore, 120);
                else if (hasWholeWord(nt, tok)) bestTagScore = Math.max(bestTagScore, 80);
            }
        }
    }
    if (allMatched && bestTagScore < 300 && containsAllTokens(allTagsJoined, tokens)) {
        bestTagScore = 300;
    }
    score += bestTagScore;

    for (const tok of tokens) {
        if (hasWholeWord(allTagsJoined, tok)) score += 35;
        else if (hasTokenMatch(allTagsJoined, tok)) score += 20;
    }

    if (nameNorm) {
        if (nameNorm === normQ) score += 320;
        else if (hasPhraseMatch(nameNorm, normQ)) score += 220;
        else if (allMatched && containsAllTokens(nameNorm, tokens)) score += 150;
        for (const tok of tokens) {
            if (hasWholeWord(nameNorm, tok)) score += 20;
            else if (hasTokenMatch(nameNorm, tok)) score += 10;
        }
    }

    if (altNorm) {
        if (hasPhraseMatch(altNorm, normQ)) score += 110;
        else if (containsAllTokens(altNorm, tokens)) score += 75;
        for (const tok of tokens) {
            if (hasTokenMatch(altNorm, tok)) score += 8;
        }
    }

    if (descNorm) {
        if (hasPhraseMatch(descNorm, normQ)) score += 80;
        else if (containsAllTokens(descNorm, tokens)) score += 50;
        for (const tok of tokens) {
            if (hasTokenMatch(descNorm, tok)) score += 5;
        }
    }

    if (fileNorm) {
        if (hasPhraseMatch(fileNorm, normQ)) score += 45;
        else if (containsAllTokens(fileNorm, tokens)) score += 25;
    }

    return score;
}

export function filterAndRankImages(images, rawQuery) {
    if (!String(rawQuery || '').trim()) return images;
    return images
        .map((img, idx) => ({ img, score: scoreImageMatch(img, rawQuery), idx }))
        .filter((item) => item.score > 0)
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
        .map((item) => item.img);
}
