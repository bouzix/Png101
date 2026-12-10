import React, { useState } from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import { ChevronDown, Wrench, ArrowRight, Sparkles } from 'lucide-react';
import Header from '@/components/Header';
import Hero from '@/components/Hero';
import ImageGrid from '@/components/ImageGrid';

const buildHomeFaqs = (siteName) => [
    {
        q: `What is ${siteName}?`,
        a: `${siteName} is a curated library of free, high-resolution transparent PNG images, clipart, icons, and cutout graphics. Every asset is pre-trimmed with a clean transparent background so you can drop it straight into your projects without manual editing.`,
    },
    {
        q: 'Are all PNG images free to download and use?',
        a: `Yes. Every PNG on ${siteName} is free to download for personal, educational, and non-commercial projects. Please note that any featured brand logos, characters, or trademarks remain the intellectual property of their respective owners.`,
    },
    {
        q: 'Do I need to create an account or sign up to download?',
        a: 'No account, login, or subscription is required. Simply open any image page, choose your preferred format or dimensions, and download cleanly with zero watermarks.',
    },
    {
        q: 'What file formats can I download?',
        a: 'Every image can be downloaded as a lossless transparent PNG, a lightweight transparent WebP optimized for websites, or a flattened JPG with your chosen solid color, custom gradient background, and padding.',
    },
    {
        q: 'Why use PNG instead of JPG?',
        a: 'PNG supports lossless compression and full background transparency, keeping edges sharp on logos, UI icons, and overlays. JPG is best when you want a smaller file with a solid background.',
    },
    {
        q: 'Can I resize an image before downloading?',
        a: 'Yes. Every image page includes a built-in resizer that lets you set custom pixel width and height while preserving sharpness and aspect ratio.',
    },
    {
        q: 'Can I use these PNGs in Canva, Figma, Photoshop, or PowerPoint?',
        a: 'Absolutely. All assets use standard RGBA transparency, so they drag and drop cleanly into Canva, Figma, Adobe Photoshop, Illustrator, PowerPoint, Google Slides, CapCut, Premiere Pro, and most other editors with no white box behind them.',
    },
    {
        q: 'How can I preview transparency on dark designs?',
        a: 'Use the interactive Test Background bar on any image page to switch between checkerboard, white, dark slate, solid black, custom colors, and gradients before exporting.',
    },
    {
        q: 'How do I report a copyright issue or request an image removal (DMCA)?',
        a: 'If you are a copyright or trademark owner and would like an asset removed, please submit a request through our DMCA Policy or Contact Us page linked in the footer. We review and process valid takedown notices promptly.',
    },
];

export default function Home({ websiteInfo = {} }) {
    const { props } = usePage();
    const siteName = websiteInfo?.websiteName || 'Png101';
    const faqs = buildHomeFaqs(siteName);
    const [openFaqIndex, setOpenFaqIndex] = useState(0);

    const toolsActive = Boolean(props?.bonusToolsNav?.toolsActive);
    const activeTools = toolsActive && Array.isArray(props?.bonusToolsNav?.footerTools)
        ? props.bonusToolsNav.footerTools
        : [];
    const showEditorCard = Boolean(props?.editorNav?.showInPublicNav);
    const toolCards = [
        ...(showEditorCard
            ? [
                  {
                      key: 'image-editor',
                      title: props?.editorNav?.navLabel || 'Online Image Editor',
                      description: 'Edit transparent PNGs, add text, backgrounds, effects, and export right in your browser.',
                      href: '/image-editor',
                      isEditor: true,
                  },
              ]
            : []),
        ...activeTools.slice(0, showEditorCard ? 5 : 6).map((t) => ({
            key: t.slug,
            title: t.shortTitle || t.title,
            description: t.description || `Fast, free browser-based ${t.shortTitle || t.title} with instant export.`,
            href: t.href,
            isEditor: false,
        })),
    ];

    return (
        <main className="min-h-screen bg-background">
            <Head title={`${siteName} - Free Transparent PNG Images`} />
            <Header siteName={siteName} showOnScrollOnly={true} />
            <Hero siteName={siteName} />
            <ImageGrid />

            {/* Free Image Tools & FAQ Section */}
            <section className="w-full px-6 sm:px-10 md:px-16 py-12 border-t border-card-border/60">
                <div className="w-full space-y-10">
                    {toolCards.length > 0 && (
                        <div className="space-y-5">
                            <div className="flex items-end justify-between gap-4">
                                <div>
                                    <h2 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
                                        <Wrench className="w-5 h-5 text-primary-glow shrink-0" />
                                        <span>Free Image Tools</span>
                                    </h2>
                                    <p className="text-xs sm:text-sm text-foreground/60 mt-1">
                                        Convert, resize, and edit PNG images directly in your browser, no upload limits or sign-up.
                                    </p>
                                </div>
                                {toolsActive && (
                                    <Link
                                        href="/tools"
                                        className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-glow hover:underline whitespace-nowrap shrink-0"
                                    >
                                        <span>All Tools</span>
                                        <ArrowRight className="w-3.5 h-3.5" />
                                    </Link>
                                )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {toolCards.map((tool) => (
                                    <Link
                                        key={tool.key}
                                        href={tool.href}
                                        className="group bg-card-bg border border-card-border hover:border-primary-glow/50 rounded-2xl p-5 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 hover:shadow-lg"
                                    >
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <h3 className="text-sm sm:text-base font-bold text-foreground group-hover:text-primary-glow transition-colors flex items-center gap-2">
                                                    {tool.isEditor ? (
                                                        <Sparkles className="w-4 h-4 text-primary-glow shrink-0" />
                                                    ) : (
                                                        <Wrench className="w-4 h-4 text-primary-glow shrink-0" />
                                                    )}
                                                    <span className="truncate">{tool.title}</span>
                                                </h3>
                                                <ArrowRight className="w-4 h-4 text-foreground/35 group-hover:text-primary-glow group-hover:translate-x-0.5 transition-all shrink-0" />
                                            </div>
                                            <p className="text-xs sm:text-sm text-foreground/65 leading-relaxed line-clamp-2">
                                                {tool.description}
                                            </p>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="max-w-4xl mx-auto bg-card-bg border border-card-border rounded-2xl p-5 sm:p-8 space-y-4">
                        <h2 className="text-lg font-bold text-foreground">
                            Frequently Asked Questions
                        </h2>
                        <div className="space-y-2.5">
                            {faqs.map((item, idx) => {
                                const isOpen = openFaqIndex === idx;
                                return (
                                    <div
                                        key={item.q}
                                        className={`rounded-xl border transition-all duration-300 ${
                                            isOpen
                                                ? 'bg-primary-glow border-primary-glow text-white shadow-md shadow-primary-glow/20'
                                                : 'bg-background/40 hover:bg-background/80 border-card-border text-foreground'
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                                            aria-expanded={isOpen}
                                            className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                                        >
                                            <h3
                                                className={`text-sm sm:text-base font-semibold transition-colors ${
                                                    isOpen ? 'text-white' : 'text-foreground group-hover:text-primary-glow'
                                                }`}
                                            >
                                                {item.q}
                                            </h3>
                                            <ChevronDown
                                                className={`w-4 h-4 shrink-0 transition-transform duration-300 ${
                                                    isOpen ? 'rotate-180 text-white' : 'text-foreground/50'
                                                }`}
                                            />
                                        </button>
                                        <div
                                            className={`grid transition-all duration-300 ease-out ${
                                                isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                                            }`}
                                        >
                                            <div className="overflow-hidden">
                                                <p className="px-4 pb-4 text-sm text-white/90 leading-relaxed">
                                                    {item.a}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </section>
        </main>
    );
}
