import React, { useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import Header from '@/components/Header';
import ImageCard from '@/components/ImageCard';
import CollectionCarouselSlider from '@/components/collections/CollectionCarouselSlider';
import ShareModal from '@/components/ShareModal';
import { slugify } from '@/lib/utils';
import { useGridColumns, packBentoItems, getBentoGridStyle } from '@/lib/bentoGrid';
import {
    Layers,
    Share2,
    ChevronRight,
} from 'lucide-react';

export default function CollectionShow({
    collection,
    initialImages = [],
    total = 0,
    relatedCollections = [],
    sliderConfig = {},
    websiteInfo = {},
}) {
    const siteName = websiteInfo?.websiteName || 'Png101';
    const cols = useGridColumns();
    const [images] = useState(initialImages);
    const [shareOpen, setShareOpen] = useState(false);

    return (
        <div className="min-h-screen bg-background text-foreground flex flex-col font-sans">
            <Head title={`${collection?.name || 'Collection'} PNG Collection - ${siteName}`} />
            <Header siteName={siteName} />

            <main className="flex-1 w-full px-6 sm:px-10 md:px-16 py-8">
                <div className="space-y-10 pb-16">
                    {/* Breadcrumb Navigation */}
                    <nav className="flex items-center gap-2 text-xs text-foreground/50">
                        <Link href="/" className="hover:text-foreground transition-colors">
                            Home
                        </Link>
                        <ChevronRight className="w-3.5 h-3.5" />
                        <Link href="/collections" className="hover:text-foreground transition-colors">
                            Collections
                        </Link>
                        <ChevronRight className="w-3.5 h-3.5" />
                        <span className="text-foreground/90 font-semibold truncate max-w-xs">
                            {collection.name}
                        </span>
                    </nav>

                    {/* Collection Hero Banner Card */}
                    <div
                        data-testid="collection-hero-card"
                        style={
                            collection?.heroBgColor
                                ? { backgroundColor: collection.heroBgColor }
                                : undefined
                        }
                        className="relative h-[96px] sm:h-[150px] flex items-center rounded-2xl border border-card-border bg-card-bg px-4 sm:px-10 shadow-xl overflow-hidden"
                    >
                        {!collection?.heroBgColor && (
                            <>
                                <div className="absolute -top-24 -right-24 w-80 h-80 bg-primary-glow/10 rounded-full blur-3xl pointer-events-none" />
                                <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
                            </>
                        )}

                        {/* Optional Right-Side Hero Cover Photo (always pinned to right at fixed height/size across all screens) */}
                        {collection?.heroImagePath && (
                            <div className="absolute inset-y-0 right-0 pointer-events-none select-none flex items-center justify-end">
                                <img
                                    src={collection.heroImagePath}
                                    alt=""
                                    className="h-full w-auto max-w-none object-contain object-right shrink-0"
                                />
                            </div>
                        )}

                        <div className="relative z-10 w-full flex items-center justify-between gap-3 sm:gap-4">
                            <h1
                                style={
                                    collection?.heroTextColor
                                        ? { color: collection.heroTextColor }
                                        : undefined
                                }
                                className="text-2xl sm:text-5xl md:text-6xl font-black uppercase text-foreground tracking-tight truncate"
                            >
                                {collection.name}
                            </h1>

                            <button
                                type="button"
                                onClick={() => setShareOpen(true)}
                                aria-label="Share Collection"
                                title="Share Collection"
                                className="p-2.5 sm:px-4 sm:py-2.5 rounded-xl bg-white/95 hover:bg-white backdrop-blur-md border border-blue-500 hover:border-blue-600 text-slate-900 text-xs font-bold transition-all inline-flex items-center justify-center sm:gap-2 cursor-pointer shadow-md shrink-0 w-fit"
                            >
                                <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-blue-600" />
                                <span className="hidden sm:inline">Share Collection</span>
                            </button>
                        </div>
                    </div>

                    {/* Graphics Grid Section */}
                    <section className="space-y-6">

                        {images.length === 0 ? (
                            <div className="py-20 text-center border border-dashed border-card-border rounded-xl p-8 bg-card-bg shadow-xl">
                                <Layers className="w-10 h-10 mx-auto mb-2 text-foreground/30" />
                                <p className="text-sm font-bold text-foreground">No graphics in this collection currently</p>
                                <p className="text-xs text-foreground/60 mt-1">Check back soon as assets are added.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-6">
                                {packBentoItems(images, { cols }).placed.map((entry) => {
                                    const img = entry.item;
                                    return (
                                        <Link
                                            key={img.id}
                                            href={`/images/${img.id}-${slugify(img.name || img.filename || '')}`}
                                            style={getBentoGridStyle(entry)}
                                            className="group block h-full min-h-0"
                                        >
                                            <ImageCard
                                                image={img}
                                                src={img.thumbPath || img.path}
                                                luminance={img.luminance}
                                                contrastBgDark={img.contrastBgDark}
                                                contrastBgLight={img.contrastBgLight}
                                                span={entry.shape}
                                                needsAspect={entry.needsAspect}
                                            />
                                        </Link>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* More Collections Recommendation (Single-Row Smooth Draggable & Auto-Scrolling Slider) */}
                    {sliderConfig?.enabled !== false && relatedCollections.length > 0 && (
                        <div className="pt-10 border-t border-card-border">
                            <CollectionCarouselSlider
                                collections={relatedCollections}
                                sliderConfig={sliderConfig}
                            />
                        </div>
                    )}
                </div>
            </main>

            <ShareModal
                isOpen={shareOpen}
                onClose={() => setShareOpen(false)}
                title={`${collection?.name || 'Collection'} PNG Collection - ${siteName}`}
                description={`Explore the ${collection?.name || ''} transparent PNG collection on ${siteName}`}
                mediaUrl={
                    collection?.trendingCardImagePath ||
                    collection?.coverImagePath ||
                    collection?.heroImagePath ||
                    images?.[0]?.thumbPath ||
                    images?.[0]?.path ||
                    ''
                }
                heading="Share Collection"
            />
        </div>
    );
}
