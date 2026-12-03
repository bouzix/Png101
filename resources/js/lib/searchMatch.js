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

function containsAllTokens(haystack, tokens) {
    if (!haystack || tokens.length === 0) return false;
    return tokens.every((t) => haystack.includes(t));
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
    if (!containsAllTokens(combined, tokens)) return 0;

    let score = 20;

    let bestTagScore = 0;
    for (const nt of tagNorms) {
        if (nt === normQ) bestTagScore = Math.max(bestTagScore, 1000);
        else if (nt.includes(normQ)) bestTagScore = Math.max(bestTagScore, 500);
        else if (containsAllTokens(nt, tokens)) bestTagScore = Math.max(bestTagScore, 360);
    }
    if (bestTagScore === 0 && containsAllTokens(allTagsJoined, tokens)) {
        bestTagScore = 300;
    }
    score += bestTagScore;

    for (const tok of tokens) {
        if (hasWholeWord(allTagsJoined, tok)) score += 35;
        else if (allTagsJoined.includes(tok)) score += 20;
    }

    if (nameNorm) {
        if (nameNorm === normQ) score += 320;
        else if (nameNorm.includes(normQ)) score += 220;
        else if (containsAllTokens(nameNorm, tokens)) score += 150;
        for (const tok of tokens) {
            if (hasWholeWord(nameNorm, tok)) score += 20;
            else if (nameNorm.includes(tok)) score += 10;
        }
    }

    if (altNorm) {
        if (altNorm.includes(normQ)) score += 110;
        else if (containsAllTokens(altNorm, tokens)) score += 75;
        for (const tok of tokens) {
            if (altNorm.includes(tok)) score += 8;
        }
    }

    if (descNorm) {
        if (descNorm.includes(normQ)) score += 80;
        else if (containsAllTokens(descNorm, tokens)) score += 50;
        for (const tok of tokens) {
            if (descNorm.includes(tok)) score += 5;
        }
    }

    if (fileNorm) {
        if (fileNorm.includes(normQ)) score += 45;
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
