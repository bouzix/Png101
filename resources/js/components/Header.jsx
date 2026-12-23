import React, { useState, useEffect, useRef } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { ChevronDown, ArrowRight, Wand2, Sparkles, FileText } from 'lucide-react';
import ThemeToggle from './ThemeToggle';
import { BrandLogo } from './BrandMark';

const Header = ({
    initialQuery = '',
    siteName = '',
    showOnScrollOnly = false
}) => {
    const { props } = usePage();
    const resolvedSiteName = siteName || props?.websiteInfo?.websiteName || 'Png101';
    const [query, setQuery] = useState(initialQuery);
    const [isScrolledPastHero, setIsScrolledPastHero] = useState(false);
    const [activeToolGenreIdx, setActiveToolGenreIdx] = useState(0);
    const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
    const toolsMenuRef = useRef(null);

    useEffect(() => {
        if (!isToolsMenuOpen) return;
        const handleOutside = (e) => {
            if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target)) {
                setIsToolsMenuOpen(false);
                setActiveToolGenreIdx(0);
            }
        };
        const handleEsc = (e) => {
            if (e.key === 'Escape') {
                setIsToolsMenuOpen(false);
                setActiveToolGenreIdx(0);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('touchstart', handleOutside, { passive: true });
        document.addEventListener('keydown', handleEsc);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('touchstart', handleOutside);
            document.removeEventListener('keydown', handleEsc);
        };
    }, [isToolsMenuOpen]);

    useEffect(() => {
        if (!showOnScrollOnly) return;

        const handleScroll = () => {
            const heroEl = document.getElementById('home-hero');
            const threshold = heroEl
                ? Math.max(heroEl.offsetTop + heroEl.offsetHeight - 140, 240)
                : 280;
            setIsScrolledPastHero(window.scrollY > threshold);
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, [showOnScrollOnly]);

    const handleSearch = (e) => {
        e.preventDefault();
        if (query.trim()) {
            router.visit(`/search?q=${encodeURIComponent(query.trim())}`);
        }
    };

    const containerClasses = showOnScrollOnly
        ? `fixed top-0 left-0 right-0 z-50 transition-all duration-300 ease-out transform ${isScrolledPastHero
            ? 'translate-y-0 opacity-100 shadow-xl'
            : '-translate-y-full opacity-0 pointer-events-none'
        }`
        : 'sticky top-0 z-40 w-full';

    return (
        <header
            className={`site-header hidden md:block ${containerClasses} backdrop-blur-xl transition-colors duration-200`}
        >
            <div className="w-full px-6 sm:px-10 md:px-16 py-2.5 sm:py-3 flex items-center justify-between gap-3 sm:gap-6">
                {/* Brand / Logo */}
                <Link
                    href="/"
                    data-testid="header-brand-link"
                    className="flex items-center group shrink-0"
                    title={`Go to ${resolvedSiteName} Homepage`}
                >
                    <BrandLogo websiteInfo={props?.websiteInfo} siteName={resolvedSiteName} size="header" />
                </Link>

                {/* Sleek Redesigned Search Input */}
                <div className="flex-1 max-w-xl mx-1 sm:mx-4">
                    <form onSubmit={handleSearch} className="relative group/search">
                        <div className="header-search-box relative flex items-center w-full rounded-full transition-all duration-200 shadow-inner focus-within:ring-2 focus-within:ring-blue-500/25">
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth={2}
                                stroke="currentColor"
                                className="w-4 h-4 ml-3.5 text-foreground/40 group-focus-within/search:text-blue-500 transition-colors shrink-0"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
                                />
                            </svg>

                            <input
                                id="header-search-input"
                                name="q"
                                aria-label="Search PNG images"
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Search high-res PNG images..."
                                className="w-full bg-transparent py-2 pl-2.5 pr-14 text-xs sm:text-sm focus:outline-none"
                            />

                            {query && (
                                <button
                                    type="button"
                                    onClick={() => setQuery('')}
                                    className="absolute right-10 p-1 text-foreground/40 hover:text-foreground transition-colors cursor-pointer"
                                    title="Clear search"
                                >
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                        className="w-3.5 h-3.5"
                                    >
                                        <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                                    </svg>
                                </button>
                            )}

                            <button
                                type="submit"
                                className="mr-1.5 p-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition-all cursor-pointer hover:scale-105 active:scale-95 shrink-0"
                                title="Search"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    strokeWidth={2.5}
                                    stroke="currentColor"
                                    className="w-3.5 h-3.5"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3"
                                    />
                                </svg>
                            </button>
                        </div>
                    </form>
                </div>

                {/* Right Side: Quick Links + Integrated Theme Toggle */}
                <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <Link
                        href="/latest"
                        className="header-nav-link hidden md:inline-flex items-center text-xs font-semibold px-3.5 py-2 rounded-lg transition-all duration-200 border border-transparent"
                    >
                        Latest
                    </Link>
                    {props?.editorNav?.showInPublicNav && (
                        <Link
                            href="/image-editor"
                            className="header-nav-link inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl transition-all bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25 hover:bg-blue-500/20"
                        >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>{props.editorNav.navLabel || 'Editor'}</span>
                        </Link>
                    )}

                    {/* Tablet & Desktop Super Menu Dropdown for Bonus Tools */}
                    {props?.bonusToolsNav?.showInPublicNav && Array.isArray(props?.bonusToolsNav?.megaMenuGenres) && props.bonusToolsNav.megaMenuGenres.length > 0 && (() => {
                        const genres = props.bonusToolsNav.megaMenuGenres;
                        const safeIdx = activeToolGenreIdx < genres.length ? activeToolGenreIdx : 0;
                        const activeGenre = genres[safeIdx];

                        return (
                        <div
                            ref={toolsMenuRef}
                            className="hidden md:block xl:relative group/tools"
                            onMouseEnter={() => {
                                if (typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches) {
                                    setIsToolsMenuOpen(true);
                                }
                            }}
                            onMouseLeave={() => {
                                if (typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches) {
                                    setIsToolsMenuOpen(false);
                                    setActiveToolGenreIdx(0);
                                }
                            }}
                        >
                            <button
                                type="button"
                                aria-expanded={isToolsMenuOpen}
                                aria-haspopup="menu"
                                onClick={() => {
                                    if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover)').matches) {
                                        setIsToolsMenuOpen((prev) => {
                                            if (prev) setActiveToolGenreIdx(0);
                                            return !prev;
                                        });
                                    }
                                }}
                                className={`header-nav-link inline-flex items-center gap-1 text-xs font-semibold px-3.5 py-2 rounded-lg transition-all duration-200 border border-transparent cursor-pointer ${
                                    isToolsMenuOpen ? '!bg-primary-glow !text-white shadow-md shadow-primary-glow/25' : 'text-foreground/85'
                                }`}
                            >
                                <span>Tools</span>
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isToolsMenuOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {/* Hover Bridge + Metro Tabbed Mega Dropdown Panel (Centered custom layout on tablet, anchored on xl+ desktop) */}
                            <div
                                className={`absolute inset-x-0 mx-auto top-full pt-2 w-[min(760px,94vw)] xl:inset-x-auto xl:right-0 xl:mx-0 xl:pt-3 xl:w-[min(920px,92vw)] transition-all duration-200 z-50 ${
                                    isToolsMenuOpen
                                        ? 'opacity-100 visible translate-y-0 pointer-events-auto'
                                        : 'opacity-0 invisible translate-y-1.5 pointer-events-none'
                                }`}
                            >
                                <div className="bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-foreground">
                                    {/* Mega-Menu Header */}
                                    <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/50">
                                        <div className="flex items-center gap-2.5">
                                            <div className="p-1.5 rounded-lg bg-blue-500/15 text-blue-500 border border-blue-500/25">
                                                <Wand2 className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <div className="text-xs font-bold text-foreground">
                                                    Creative &amp; Conversion Tools
                                                </div>
                                                <div className="text-[11px] text-foreground/55">
                                                    100% browser-based · Zero server uploads
                                                </div>
                                            </div>
                                        </div>

                                        <Link
                                            href="/tools"
                                            onClick={() => setIsToolsMenuOpen(false)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-glow hover:bg-primary-glow/90 text-white text-[11px] font-bold shadow-sm transition-colors"
                                        >
                                            <span>All Tools</span>
                                            <ArrowRight className="w-3.5 h-3.5" />
                                        </Link>
                                    </div>

                                    {/* Tablet Horizontal Tabs (md to < xl) */}
                                    <div className="flex xl:hidden items-center gap-1.5 px-4 py-2.5 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200/80 dark:border-slate-800/80 overflow-x-auto">
                                        {genres.map((genre, idx) => {
                                            const isActive = idx === safeIdx;
                                            return (
                                                <button
                                                    key={genre.id}
                                                    type="button"
                                                    onClick={() => setActiveToolGenreIdx(idx)}
                                                    className={`flex-1 min-w-fit px-3 py-2 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer ${
                                                        isActive
                                                            ? 'bg-primary-glow text-white shadow-md shadow-primary-glow/25 font-bold'
                                                            : 'text-foreground/75 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 hover:text-foreground font-semibold'
                                                    }`}
                                                >
                                                    <span className="text-[11px] uppercase tracking-wider whitespace-nowrap">
                                                        {genre.title}
                                                    </span>
                                                    <span
                                                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                                                            isActive
                                                                ? 'bg-white/20 text-white'
                                                                : 'bg-slate-200/80 dark:bg-slate-800 text-foreground/60'
                                                        }`}
                                                    >
                                                        {genre.tools.length}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {/* Tabbed Metro Body */}
                                    <div className="flex xl:min-h-[300px]">
                                        {/* Desktop Left Category Tabs (xl+) */}
                                        <div className="hidden xl:flex w-[225px] shrink-0 p-3 bg-slate-50/80 dark:bg-slate-900/60 border-r border-slate-200/80 dark:border-slate-800/80 flex-col gap-1.5">
                                            {genres.map((genre, idx) => {
                                                const isActive = idx === safeIdx;
                                                return (
                                                    <button
                                                        key={genre.id}
                                                        type="button"
                                                        onClick={() => setActiveToolGenreIdx(idx)}
                                                        className={`w-full text-left px-3.5 py-3 rounded-lg transition-all duration-200 flex items-center justify-between gap-2 cursor-pointer ${
                                                            isActive
                                                                ? 'bg-primary-glow text-white shadow-md shadow-primary-glow/25 font-bold'
                                                                : 'text-foreground/75 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 hover:text-foreground font-semibold'
                                                        }`}
                                                    >
                                                        <span className="text-[11px] uppercase tracking-wider leading-tight">
                                                            {genre.title}
                                                        </span>
                                                        <span
                                                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                                                                isActive
                                                                    ? 'bg-white/20 text-white'
                                                                    : 'bg-slate-200/80 dark:bg-slate-800 text-foreground/60'
                                                            }`}
                                                        >
                                                            {genre.tools.length}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {/* Metro Tile Panel */}
                                        <div className="flex-1 p-4 xl:p-5 max-h-[68vh] overflow-y-auto">
                                            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
                                                {activeGenre.tools.map((tool) => (
                                                    <Link
                                                        key={tool.slug}
                                                        href={tool.href}
                                                        onClick={() => setIsToolsMenuOpen(false)}
                                                        className="group/tile relative flex flex-col justify-between gap-3 p-3.5 min-h-[78px] rounded-lg bg-slate-100/85 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 hover:bg-primary-glow hover:border-primary-glow hover:shadow-lg hover:shadow-primary-glow/25 hover:-translate-y-0.5 transition-all duration-200"
                                                    >
                                                        <div className="flex items-start justify-between gap-2">
                                                            <span className="text-xs font-bold text-foreground group-hover/tile:text-white leading-snug transition-colors">
                                                                {tool.shortTitle || tool.title}
                                                            </span>
                                                            <ArrowRight className="w-3.5 h-3.5 text-foreground/35 group-hover/tile:text-white group-hover/tile:translate-x-0.5 transition-all shrink-0 mt-0.5" />
                                                        </div>
                                                        <div>
                                                            <span className="inline-block text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-900/70 text-foreground/60 group-hover/tile:bg-white/20 group-hover/tile:text-white transition-colors">
                                                                {tool.fromFormat} &rarr; {tool.toFormat}
                                                            </span>
                                                        </div>
                                                    </Link>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        );
                    })()}

                    <ThemeToggle size="sm" className="theme-toggle-btn !h-8 !w-8 !p-0 !rounded-lg" />
                </div>
            </div>
        </header>
    );
};

export default Header;
