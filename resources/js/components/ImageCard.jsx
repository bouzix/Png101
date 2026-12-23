import React, { useState, useEffect, useRef } from 'react';
import { Image as ImageIcon } from 'lucide-react';

function getCardTitle(image, span = 'square') {
    const custom = typeof image?.shortTitle === 'string' ? image.shortTitle.trim() : '';
    if (custom) return custom;

    const raw = typeof image?.name === 'string' ? image.name.trim() : '';
    if (!raw) return 'Transparent PNG';

    const maxChars = span === 'wide' ? 50 : 24;
    if (raw.length <= maxChars) return raw;

    // Smart word-boundary truncation ending with "..."
    const slice = raw.slice(0, Math.max(10, maxChars - 3)).trimEnd();
    const lastSpace = slice.lastIndexOf(' ');
    const base = lastSpace > 8 ? slice.slice(0, lastSpace).trimEnd() : slice;
    return `${base.replace(/[,;:\-–—]+$/, '')}...`;
}

const ImageCard = ({
    src,
    image,
    luminance,
    contrastBgDark,
    contrastBgLight,
    span = 'square',
    needsAspect = false,
}) => {
    const resolvedSrc = src ?? image?.thumbPath ?? image?.path;
    const resolvedAlt = image?.altText || image?.name || 'PNG Image';
    const cardTitle = getCardTitle(image, span);
    const resolvedLuminance = luminance ?? image?.luminance;
    const resolvedContrastBgDark = contrastBgDark ?? image?.contrastBgDark;
    const resolvedContrastBgLight = contrastBgLight ?? image?.contrastBgLight;

    const sizeClass =
        span === 'wide'
            ? needsAspect
                ? 'w-full h-full aspect-[2.1/1]'
                : 'w-full h-full min-h-0'
            : span === 'tall'
            ? needsAspect
                ? 'w-full h-full aspect-[1/2.1]'
                : 'w-full h-full min-h-0'
            : 'aspect-square w-full h-full';

    const imgRef = useRef(null);
    const [imgLoaded, setImgLoaded] = useState(false);
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        setImgError(false);
        const el = imgRef.current;
        if (resolvedSrc && el && el.complete && el.naturalWidth > 0) {
            setImgLoaded(true);
        } else {
            setImgLoaded(false);
        }
    }, [resolvedSrc]);

    if (!resolvedSrc) {
        return (
            <div
                aria-hidden="true"
                className="skeleton-shimmer relative aspect-square rounded-xl bg-card-bg border border-card-border overflow-hidden pointer-events-none select-none"
            />
        );
    }

    const showDarkStage = resolvedLuminance === 'dark' && resolvedContrastBgDark !== 'none';
    const showLightStage = resolvedLuminance === 'light' && resolvedContrastBgLight !== 'none';
    const showShimmer = !imgLoaded && !imgError;

    return (
        <div className={`image-card-glow group relative flex flex-col ${sizeClass} rounded-xl bg-card-bg transition-all duration-300 cursor-pointer overflow-hidden`}>
            {/* Top Image Stage */}
            <div className="relative flex-1 min-h-0 w-full overflow-hidden">
                {/* Contrast Background Stage for Theme-Clashing PNGs (Zero shadow on image) */}
                {showDarkStage && (
                    <div
                        className="contrast-stage-dark absolute inset-0 z-0 pointer-events-none transition-colors"
                        style={resolvedContrastBgDark ? { backgroundColor: resolvedContrastBgDark } : undefined}
                    />
                )}
                {showLightStage && (
                    <div
                        className="contrast-stage-light absolute inset-0 z-0 pointer-events-none transition-colors"
                        style={resolvedContrastBgLight ? { backgroundColor: resolvedContrastBgLight } : undefined}
                    />
                )}

                {/* Shimmer Overlay While Image Downloads */}
                {showShimmer && (
                    <div
                        aria-hidden="true"
                        className="skeleton-shimmer absolute inset-0 z-30 bg-card-bg pointer-events-none"
                    />
                )}

                {/* Transparency Pattern Background (Fade in on hover) */}
                <div
                    className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10 pointer-events-none"
                    style={{
                        backgroundImage: 'url(/needed/transparency_pattern.jpg)',
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                    }}
                />

                {/* Glow Effect (Overlay on top of pattern) */}
                <div className="absolute inset-0 bg-blue-500/5 opacity-0 group-hover:opacity-20 transition-opacity duration-300 z-10 pointer-events-none" />

                <div className="absolute inset-0 flex items-center justify-center p-2.5 sm:p-3 z-20">
                    {imgError ? (
                        <div className="w-14 h-14 rounded-2xl bg-foreground/[0.04] border border-card-border flex items-center justify-center text-foreground/25">
                            <ImageIcon className="w-6 h-6" />
                        </div>
                    ) : (
                        <img
                            ref={imgRef}
                            src={resolvedSrc}
                            alt={resolvedAlt}
                            width={image?.width || undefined}
                            height={image?.height || undefined}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            onDragStart={(e) => e.preventDefault()}
                            onContextMenu={(e) => e.preventDefault()}
                            onLoad={() => setImgLoaded(true)}
                            onError={() => setImgError(true)}
                            className={`max-w-full max-h-full w-auto h-auto object-contain pointer-events-none select-none transform group-hover:scale-105 transition-all duration-300 ${
                                imgLoaded ? 'opacity-100' : 'opacity-0'
                            }`}
                        />
                    )}
                </div>
            </div>

            {/* Attached Single-Line Title Strip */}
            <div className="relative z-20 shrink-0 px-2.5 py-1.5 border-t border-card-border/60 bg-card-bg/95">
                <p
                    title={image?.shortTitle || image?.name || cardTitle}
                    className="text-[11px] sm:text-xs font-medium text-foreground/80 group-hover:text-primary-glow transition-colors truncate text-center"
                >
                    {cardTitle}
                </p>
            </div>
        </div>
    );
};

export default ImageCard;
