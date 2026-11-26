/**
 * Resolve (x, y) for a floating widget so it stays within [minX..maxX, minY..maxY]
 * and never overlaps a sibling floating element when they share horizontal space.
 */
export function resolveFloatingPosition({
    rawX,
    rawY,
    width,
    height,
    minX,
    maxX,
    minY,
    maxY,
    otherSelector,
    gap = 10,
}) {
    const x = Math.min(Math.max(rawX, minX), maxX);
    let y = Math.min(Math.max(rawY, minY), maxY);

    if (typeof document === 'undefined' || !otherSelector) {
        return { x, y };
    }

    const otherEl = document.querySelector(otherSelector);
    if (!otherEl) {
        return { x, y };
    }

    const otherRect = otherEl.getBoundingClientRect();
    if (otherRect.width <= 0 || otherRect.height <= 0) {
        return { x, y };
    }

    const overlapsX = x < otherRect.right + gap && x + width > otherRect.left - gap;
    const overlapsY = y < otherRect.bottom + gap && y + height > otherRect.top - gap;

    if (!overlapsX || !overlapsY) {
        return { x, y };
    }

    const rawCenterY = rawY + height / 2;
    const otherCenterY = otherRect.top + otherRect.height / 2;
    const aboveY = Math.floor(otherRect.top) - gap - height;
    const belowY = Math.ceil(otherRect.bottom) + gap;

    if (rawCenterY <= otherCenterY) {
        if (aboveY >= minY) {
            y = aboveY;
        } else if (belowY <= maxY) {
            y = belowY;
        }
    } else {
        if (belowY <= maxY) {
            y = belowY;
        } else if (aboveY >= minY) {
            y = aboveY;
        }
    }

    y = Math.min(Math.max(y, minY), maxY);
    return { x, y };
}

/**
 * Check if a dragged widget has crossed past 50% of a sibling widget's vertical center
 * while overlapping horizontally, and return the side ('above' | 'below') the sibling
 * should jump to, or null if no swap should occur.
 */
export function getSwapDirectionForSibling({
    draggedRect,
    otherEl,
    currentDragSide, // 'above' | 'below' | null
    gap = 10,
}) {
    if (!otherEl) return null;
    const otherRect = otherEl.getBoundingClientRect();
    if (otherRect.width <= 0 || otherRect.height <= 0) return null;

    const overlapsX =
        draggedRect.left < otherRect.right + gap &&
        draggedRect.right > otherRect.left - gap;
    const overlapsY =
        draggedRect.top < otherRect.bottom + gap &&
        draggedRect.bottom > otherRect.top - gap;

    if (!overlapsX || !overlapsY) return null;

    const draggedCenterY = draggedRect.top + draggedRect.height / 2;
    const otherCenterY = otherRect.top + otherRect.height / 2;

    if (currentDragSide === 'above' && draggedCenterY >= otherCenterY) {
        // Dragged widget came from above and crossed 50% of sibling -> sibling jumps ABOVE dragged widget
        return 'above';
    }
    if (currentDragSide === 'below' && draggedCenterY <= otherCenterY) {
        // Dragged widget came from below and crossed 50% of sibling -> sibling jumps BELOW dragged widget
        return 'below';
    }
    return null;
}
