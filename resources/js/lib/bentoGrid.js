import { useEffect, useState } from 'react';

const WIDE_RATIO_THRESHOLD = 1.55;
const TALL_RATIO_THRESHOLD = 0.645; // 1 / 1.55
const MIN_MULTI_SPAN_PX = 380;

export function getCardShape(item) {
    const w = Number(item?.width);
    const h = Number(item?.height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
        return 'square';
    }
    const ratio = w / h;
    if (ratio >= WIDE_RATIO_THRESHOLD && w >= MIN_MULTI_SPAN_PX) return 'wide';
    if (ratio <= TALL_RATIO_THRESHOLD && h >= MIN_MULTI_SPAN_PX) return 'tall';
    return 'square';
}

export function getGridColumnCount(viewportWidth) {
    if (viewportWidth >= 1280) return 7;
    if (viewportWidth >= 1024) return 6;
    if (viewportWidth >= 768) return 4;
    if (viewportWidth >= 640) return 3;
    return 2;
}

export function useGridColumns() {
    const [cols, setCols] = useState(() => {
        if (typeof window === 'undefined') return 7;
        return getGridColumnCount(window.innerWidth);
    });

    useEffect(() => {
        const handleResize = () => {
            setCols(getGridColumnCount(window.innerWidth));
        };
        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    return cols;
}

/**
 * Pack items into a 2D CSS Grid of `cols` columns with zero orphan gaps.
 * Wide items span 2x1, tall items span 1x2, and square items span 1x1.
 * When `maxRows` is provided, stops cleanly at `maxRows` full rows.
 */
export function packBentoItems(items = [], { cols = 7, maxRows = null } = {}) {
    if (!Array.isArray(items) || items.length === 0) {
        return { placed: [], totalRows: 0 };
    }

    const safeCols = Math.max(1, Number(cols) || 2);
    const grid = [];
    const ensureRow = (r) => {
        while (grid.length <= r) {
            grid.push(new Array(safeCols).fill(false));
        }
    };

    const remaining = items.map((item) => ({
        item,
        naturalShape: getCardShape(item),
    }));

    const placed = [];
    let r = 0;

    while (remaining.length > 0 && (maxRows === null || r < maxRows)) {
        ensureRow(r);
        for (let c = 0; c < safeCols && remaining.length > 0; c++) {
            if (grid[r][c]) continue;

            const canFitWide = c + 1 < safeCols && !grid[r][c + 1];
            const canFitTall = maxRows === null || r + 1 < maxRows;
            if (canFitTall) ensureRow(r + 1);
            const tallCellFree = canFitTall && !grid[r + 1][c];

            let chosenIdx = remaining.findIndex(({ naturalShape }) => {
                if (naturalShape === 'wide') return canFitWide;
                if (naturalShape === 'tall') return tallCellFree;
                return true;
            });

            let shape;
            if (chosenIdx === -1) {
                // No remaining item fits its natural multi-cell span at (r, c);
                // place the next item as a 1x1 square so the row stays complete.
                chosenIdx = 0;
                shape = 'square';
            } else {
                shape = remaining[chosenIdx].naturalShape;
            }

            const { item } = remaining.splice(chosenIdx, 1)[0];
            const colSpan = shape === 'wide' ? 2 : 1;
            const rowSpan = shape === 'tall' ? 2 : 1;

            for (let dr = 0; dr < rowSpan; dr++) {
                ensureRow(r + dr);
                for (let dc = 0; dc < colSpan; dc++) {
                    grid[r + dr][c + dc] = true;
                }
            }

            placed.push({
                item,
                shape,
                colStart: c + 1,
                rowStart: r + 1,
                colSpan,
                rowSpan,
                needsAspect: false,
            });
        }
        r++;
    }

    const totalRows = grid.length;
    const rowHasSquare = new Array(totalRows).fill(false);
    for (const entry of placed) {
        if (entry.shape === 'square') {
            rowHasSquare[entry.rowStart - 1] = true;
        }
    }
    for (const entry of placed) {
        if (entry.shape === 'wide') {
            entry.needsAspect = !rowHasSquare[entry.rowStart - 1];
        } else if (entry.shape === 'tall') {
            entry.needsAspect =
                !rowHasSquare[entry.rowStart - 1] && !rowHasSquare[entry.rowStart];
        }
    }

    return { placed, totalRows };
}

export function getBentoGridStyle(entry) {
    if (!entry) return undefined;
    return {
        gridColumn: `${entry.colStart} / span ${entry.colSpan}`,
        gridRow: `${entry.rowStart} / span ${entry.rowSpan}`,
    };
}
