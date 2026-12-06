import { useState, useMemo, useEffect } from 'react';
import { Link } from '@inertiajs/react';
import {
    Search,
    Sparkles,
    AlertTriangle,
    TrendingUp,
    Copy,
    ExternalLink,
    Upload,
    ChevronDown,
    ChevronUp,
    Clock,
    Globe,
    Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { GlassCard } from '../../ui/GlassCard';
import ResponsiveTableWrapper from '../ResponsiveTableWrapper';

function GoogleGIcon({ className = 'w-3.5 h-3.5' }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
            <path
                fill="currentColor"
                d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5Z"
            />
            <path
                fill="currentColor"
                d="M12 22c2.76 0 5.08-.91 6.77-2.47l-3.3-2.56c-.92.61-2.09.98-3.47.98-2.67 0-4.93-1.8-5.74-4.22H2.85v2.64A10.22 10.22 0 0 0 12 22Z"
            />
            <path
                fill="currentColor"
                d="M6.26 13.73a6.13 6.13 0 0 1 0-3.46V7.63H2.85a10.22 10.22 0 0 0 0 8.74l3.41-2.64Z"
            />
            <path
                fill="currentColor"
                d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.07 3 14.76 2 12 2a10.22 10.22 0 0 0-9.15 5.63l3.41 2.64c.81-2.42 3.07-4.22 5.74-4.22Z"
            />
        </svg>
    );
}

function formatTimeAgo(dateStr) {
    if (!dateStr) return '—';
    const diff = Date.now() - new Date(dateStr).getTime();
    const secs = Math.max(0, Math.floor(diff / 1000));
    if (secs < 60) return `${secs}s ago`;
    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

const TIME_RANGES = [
    { key: '1h', label: '1h' },
    { key: '24h', label: '24h' },
    { key: '7d', label: '7d' },
    { key: '30d', label: '30d' },
    { key: '90d', label: '90d' },
    { key: '1y', label: '1y' },
];

function mapToGscRange(range) {
    if (range === '7d') return '7d';
    if (range === '90d') return '90d';
    if (range === '1y') return '12m';
    return '28d';
}

export function SearchIntelligenceCard({
    topSearches = [],
    zeroResultQueries = [],
    lowResultQueries = [],
    searchSummary = null,
    timeRange = '7d',
    onTimeRangeChange = () => {},
    loading = false,
    isOpen = false,
    onToggle = () => {},
}) {
    const [activeTab, setActiveTab] = useState('top'); // 'top' | 'gaps' | 'low' | 'gsc'
    const [filterText, setFilterText] = useState('');
    const [sortBy, setSortBy] = useState({ key: 'count', dir: 'desc' });

    const [gscQueries, setGscQueries] = useState([]);
    const [gscLoading, setGscLoading] = useState(false);
    const [gscError, setGscError] = useState(null);
    const [gscLoadedRange, setGscLoadedRange] = useState(null);

    const gscRange = mapToGscRange(timeRange);

    useEffect(() => {
        if (activeTab !== 'gsc' || gscLoadedRange === gscRange) return;
        setGscLoading(true);
        setGscError(null);
        fetch(`/api/analytics/gsc/data?range=${encodeURIComponent(gscRange)}`)
            .then(async (res) => {
                const json = await res.json();
                if (res.ok) {
                    setGscQueries(Array.isArray(json.queries) ? json.queries : []);
                } else {
                    setGscError(json.error || 'Connect Google Search Console below to view Google search queries.');
                }
            })
            .catch(() => setGscError('Could not reach Google Search Console endpoint.'))
            .finally(() => {
                setGscLoading(false);
                setGscLoadedRange(gscRange);
            });
    }, [activeTab, gscRange, gscLoadedRange]);

    const handleTabChange = (nextTab) => {
        setActiveTab(nextTab);
        setFilterText('');
        if (nextTab === 'gsc') {
            setSortBy({ key: 'clicks', dir: 'desc' });
        } else {
            setSortBy({ key: 'count', dir: 'desc' });
        }
    };

    const handleSortColumn = (key) => {
        setSortBy((prev) =>
            prev.key === key
                ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
                : { key, dir: key === 'position' ? 'asc' : 'desc' }
        );
    };

    const siteRows = useMemo(() => {
        let base = topSearches;
        if (activeTab === 'gaps') base = zeroResultQueries;
        else if (activeTab === 'low') base = lowResultQueries;

        const q = filterText.trim().toLowerCase();
        const filtered = q ? base.filter((r) => String(r.query || '').toLowerCase().includes(q)) : base;
        const factor = sortBy.dir === 'asc' ? 1 : -1;

        return [...filtered].sort((a, b) => {
            if (sortBy.key === 'avgResults') {
                return ((Number(a.avgResults) || 0) - (Number(b.avgResults) || 0)) * factor;
            }
            if (sortBy.key === 'lastSearchedAt') {
                const ta = a.lastSearchedAt ? new Date(a.lastSearchedAt).getTime() : 0;
                const tb = b.lastSearchedAt ? new Date(b.lastSearchedAt).getTime() : 0;
                return (ta - tb) * factor;
            }
            return ((Number(a.count) || 0) - (Number(b.count) || 0)) * factor;
        });
    }, [activeTab, topSearches, zeroResultQueries, lowResultQueries, filterText, sortBy]);

    const filteredGscRows = useMemo(() => {
        const q = filterText.trim().toLowerCase();
        const filtered = q ? gscQueries.filter((r) => String(r.key || '').toLowerCase().includes(q)) : gscQueries;
        const factor = sortBy.dir === 'asc' ? 1 : -1;
        return [...filtered].sort((a, b) => ((Number(a[sortBy.key]) || 0) - (Number(b[sortBy.key]) || 0)) * factor);
    }, [gscQueries, filterText, sortBy]);

    const copyQuery = (text) => {
        navigator.clipboard.writeText(text);
        toast.success(`Copied "${text}"`);
    };

    const renderTimeRangeSwitcher = (extraClass = '') => (
        <div
            className={`grid grid-cols-6 sm:flex items-center gap-1 bg-card-header-bg border border-card-border p-1 rounded-xl w-full sm:w-fit ${extraClass}`}
        >
            {TIME_RANGES.map((tr) => (
                <button
                    key={tr.key}
                    type="button"
                    disabled={loading}
                    onClick={() => onTimeRangeChange(tr.key)}
                    className={`h-7 px-2 sm:px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center disabled:opacity-60 ${
                        timeRange === tr.key
                            ? 'bg-primary-glow text-white shadow-sm'
                            : 'bg-card-bg text-foreground/70 hover:text-primary-glow shadow-sm'
                    }`}
                >
                    {tr.label}
                </button>
            ))}
        </div>
    );

    return (
        <GlassCard className="p-5 sm:p-6 shadow-none flex flex-col">
            {/* Collapsible Header (minimizable & minimized by default on < xl) */}
            <div className="flex items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={onToggle}
                    aria-expanded={isOpen}
                    className="flex-1 xl:flex-initial flex items-center justify-between gap-3 text-left cursor-pointer xl:cursor-default xl:pointer-events-none min-w-0"
                >
                    <div className="min-w-0">
                        <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                            <Search className="w-4 h-4 text-amber-400 shrink-0" />
                            <span className="truncate">Search Intelligence</span>
                        </h3>
                    </div>
                    <ChevronDown
                        className={`w-4 h-4 text-foreground/50 shrink-0 transition-transform duration-300 xl:hidden ${
                            isOpen ? 'rotate-180 text-primary-glow' : ''
                        }`}
                    />
                </button>

                {/* Desktop Timespan Switcher */}
                <div className="hidden xl:block shrink-0">
                    {renderTimeRangeSwitcher()}
                </div>
            </div>

            <div
                className={`grid transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                } xl:grid-rows-[1fr] xl:opacity-100 xl:pointer-events-auto`}
            >
                <div className="overflow-hidden">
                    <div className="pt-4 mt-4 border-t border-card-border space-y-5">
                        {/* Mobile & Tablet Timespan Switcher */}
                        <div className="xl:hidden">
                            {renderTimeRangeSwitcher()}
                        </div>
                        {/* 3 Compact KPI Pills */}
                        <div className="grid grid-cols-3 gap-2 sm:gap-3">
                            <div className="px-3 py-2 rounded-xl bg-background/60 border border-card-border">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">
                                    Searches
                                </div>
                                <div className="text-base font-bold font-mono text-foreground">
                                    {(searchSummary?.totalSearches ?? 0).toLocaleString()}
                                </div>
                            </div>
                            <div className="px-3 py-2 rounded-xl bg-background/60 border border-card-border">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">
                                    Unique
                                </div>
                                <div className="text-base font-bold font-mono text-primary-glow">
                                    {(searchSummary?.uniqueQueries ?? 0).toLocaleString()}
                                </div>
                            </div>
                            <div className="px-3 py-2 rounded-xl bg-background/60 border border-card-border">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">
                                    Gap Rate
                                </div>
                                <div className="text-base font-bold font-mono text-amber-400">
                                    {searchSummary?.zeroResultRate ?? 0}%
                                </div>
                            </div>
                        </div>

            {/* Tabs + Search Filter */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-card-header-bg border border-card-border w-full md:w-auto">
                    {[
                        {
                            key: 'top',
                            label: 'Top Searches',
                            mobileLabel: 'Top',
                            count: topSearches.length,
                            icon: TrendingUp,
                            activeCls: 'bg-purple-600 text-white',
                        },
                        {
                            key: 'gaps',
                            label: 'Content Gaps',
                            mobileLabel: 'Gaps',
                            count: zeroResultQueries.length,
                            icon: AlertTriangle,
                            activeCls: 'bg-amber-500 text-slate-950',
                        },
                        {
                            key: 'low',
                            label: 'Low Results',
                            mobileLabel: 'Low',
                            count: lowResultQueries.length,
                            icon: Sparkles,
                            activeCls: 'bg-blue-600 text-white',
                        },
                        {
                            key: 'gsc',
                            label: 'Google Queries (GSC)',
                            mobileLabel: 'GSC',
                            count: gscLoadedRange ? gscQueries.length : null,
                            icon: GoogleGIcon,
                            activeCls: 'bg-emerald-600 text-white',
                        },
                    ].map((tab) => {
                        const TabIcon = tab.icon;
                        const active = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => handleTabChange(tab.key)}
                                title={tab.label}
                                aria-label={tab.label}
                                className={`h-7 px-2 sm:px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-all duration-300 ease-out ${
                                    active
                                        ? `flex-1 min-w-0 lg:flex-initial shadow-sm ${tab.activeCls}`
                                        : 'shrink-0 bg-card-bg text-foreground/70 hover:text-foreground shadow-sm'
                                }`}
                            >
                                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                                {active && (
                                    <>
                                        <span className="sm:hidden truncate">{tab.mobileLabel}</span>
                                        <span className="hidden sm:inline xl:hidden truncate">{tab.label}</span>
                                    </>
                                )}
                                <span className="hidden xl:inline">{tab.label}</span>
                                {tab.count !== null && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-black/15 text-[10px] leading-none shrink-0">
                                        {tab.count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                <div className="relative w-full md:w-64">
                    <Search className="w-3.5 h-3.5 text-foreground/40 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                        type="text"
                        value={filterText}
                        onChange={(e) => setFilterText(e.target.value)}
                        placeholder="Filter queries..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-background border border-card-border text-xs text-foreground focus:outline-none focus:border-primary-glow"
                    />
                </div>
            </div>

            {/* Table Area */}
            {activeTab === 'gsc' ? (
                gscLoading ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs text-foreground/50">
                        <Loader2 className="w-4 h-4 animate-spin text-primary-glow" />
                        <span>Loading Google Search Console queries...</span>
                    </div>
                ) : gscError ? (
                    <div className="p-5 rounded-xl bg-background/60 border border-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 text-xs text-foreground/70">
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>{gscError}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                const el = document.getElementById('gsc-analytics-section');
                                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-primary-glow text-white text-xs font-semibold hover:bg-blue-600 transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                        >
                            Configure GSC ↓
                        </button>
                    </div>
                ) : (
                    <ResponsiveTableWrapper scrollContainerClassName="max-h-[360px] overflow-y-auto">
                        <table className="w-full text-left border-collapse">
                            <thead className="sticky top-0 z-10 bg-card-bg/95 backdrop-blur-md">
                                <tr className="border-b border-card-border text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                    <th className="py-3 px-4 whitespace-nowrap">Google Search Query</th>
                                    {[
                                        { key: 'clicks', label: 'Clicks' },
                                        { key: 'impressions', label: 'Impressions' },
                                        { key: 'ctr', label: 'CTR' },
                                        { key: 'position', label: 'Position' },
                                    ].map((col) => {
                                        const isActive = sortBy.key === col.key;
                                        const isAsc = isActive && sortBy.dir === 'asc';
                                        return (
                                            <th key={col.key} className="py-3 px-4 text-right whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    onClick={() => handleSortColumn(col.key)}
                                                    className={`inline-flex items-center gap-1 flex-row-reverse uppercase tracking-wider cursor-pointer ${
                                                        isActive ? 'text-primary-glow' : 'text-foreground/50 hover:text-foreground/85'
                                                    }`}
                                                >
                                                    <span>{col.label}</span>
                                                    {isAsc ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className={`w-3.5 h-3.5 ${isActive ? 'opacity-100' : 'opacity-35'}`} />}
                                                </button>
                                            </th>
                                        );
                                    })}
                                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-card-border text-sm">
                                {filteredGscRows.length > 0 ? (
                                    filteredGscRows.map((row) => (
                                        <tr key={row.key} className="hover:bg-foreground/[0.02] transition-colors">
                                            <td className="py-2.5 px-4 font-medium text-foreground">{row.key}</td>
                                            <td className="py-2.5 px-4 text-right font-mono font-bold text-primary-glow">{row.clicks.toLocaleString()}</td>
                                            <td className="py-2.5 px-4 text-right font-mono text-foreground/75">{row.impressions.toLocaleString()}</td>
                                            <td className="py-2.5 px-4 text-right font-mono text-emerald-400">{row.ctr}%</td>
                                            <td className="py-2.5 px-4 text-right font-mono text-amber-400">{row.position}</td>
                                            <td className="py-2.5 px-4 text-right">
                                                <div className="inline-flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => copyQuery(row.key)}
                                                        title="Copy keyword"
                                                        className="p-1.5 rounded-lg text-foreground/55 hover:text-primary-glow hover:bg-primary-glow/10 transition-colors cursor-pointer"
                                                    >
                                                        <Copy className="w-3.5 h-3.5" />
                                                    </button>
                                                    <a
                                                        href={`/search?q=${encodeURIComponent(row.key)}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title="Preview on site"
                                                        className="p-1.5 rounded-lg text-foreground/55 hover:text-primary-glow hover:bg-primary-glow/10 transition-colors"
                                                    >
                                                        <ExternalLink className="w-3.5 h-3.5" />
                                                    </a>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={6} className="py-10 text-center text-xs text-foreground/45">
                                            No Google Search Console queries found.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </ResponsiveTableWrapper>
                )
            ) : (
                <ResponsiveTableWrapper scrollContainerClassName="max-h-[360px] overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 z-10 bg-card-bg/95 backdrop-blur-md">
                            <tr className="border-b border-card-border text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                <th className="py-3 px-4 whitespace-nowrap">Query</th>
                                {[
                                    { key: 'count', label: 'Searches' },
                                    { key: 'avgResults', label: 'Avg Results' },
                                    { key: 'lastSearchedAt', label: 'Last Searched' },
                                ].map((col) => {
                                    const isActive = sortBy.key === col.key;
                                    const isAsc = isActive && sortBy.dir === 'asc';
                                    return (
                                        <th key={col.key} className="py-3 px-4 text-right whitespace-nowrap">
                                            <button
                                                type="button"
                                                onClick={() => handleSortColumn(col.key)}
                                                className={`inline-flex items-center gap-1 flex-row-reverse uppercase tracking-wider cursor-pointer ${
                                                    isActive ? 'text-primary-glow' : 'text-foreground/50 hover:text-foreground/85'
                                                }`}
                                            >
                                                <span>{col.label}</span>
                                                {isAsc ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className={`w-3.5 h-3.5 ${isActive ? 'opacity-100' : 'opacity-35'}`} />}
                                            </button>
                                        </th>
                                    );
                                })}
                                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-card-border text-sm">
                            {siteRows.length > 0 ? (
                                siteRows.map((row) => (
                                    <tr key={row.query} className="hover:bg-foreground/[0.02] transition-colors">
                                        <td className="py-2.5 px-4 font-medium text-foreground">
                                            {row.query}
                                        </td>
                                        <td className="py-2.5 px-4 text-right font-mono font-bold text-primary-glow">
                                            {row.count.toLocaleString()}x
                                        </td>
                                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                            {row.avgResults === 0 ? (
                                                <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-400">
                                                    0 (Gap)
                                                </span>
                                            ) : row.avgResults <= 3 ? (
                                                <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400">
                                                    {row.avgResults} (Low)
                                                </span>
                                            ) : (
                                                <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400">
                                                    {row.avgResults}
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-2.5 px-4 text-right text-xs font-mono text-foreground/55 whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1">
                                                <Clock className="w-3 h-3 text-foreground/40" />
                                                {formatTimeAgo(row.lastSearchedAt)}
                                            </span>
                                        </td>
                                        <td className="py-2.5 px-4 text-right">
                                            <div className="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => copyQuery(row.query)}
                                                    title="Copy keyword"
                                                    className="p-1.5 rounded-lg text-foreground/55 hover:text-primary-glow hover:bg-primary-glow/10 transition-colors cursor-pointer"
                                                >
                                                    <Copy className="w-3.5 h-3.5" />
                                                </button>
                                                <a
                                                    href={`/search?q=${encodeURIComponent(row.query)}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    title="Preview search on site"
                                                    className="p-1.5 rounded-lg text-foreground/55 hover:text-primary-glow hover:bg-primary-glow/10 transition-colors"
                                                >
                                                    <ExternalLink className="w-3.5 h-3.5" />
                                                </a>
                                                {row.avgResults <= 3 && (
                                                    <Link
                                                        href={`/admin/dashboard/upload?hint=${encodeURIComponent(row.query)}`}
                                                        title="Upload PNGs for this query"
                                                        className="p-1.5 rounded-lg text-amber-400/80 hover:text-amber-400 hover:bg-amber-500/10 transition-colors"
                                                    >
                                                        <Upload className="w-3.5 h-3.5" />
                                                    </Link>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={5} className="py-10 text-center text-xs text-foreground/45">
                                        {activeTab === 'gaps' ? (
                                            <span className="inline-flex items-center gap-1.5 text-emerald-400">
                                                <Sparkles className="w-3.5 h-3.5" />
                                                Great job! No unmet search terms in this period.
                                            </span>
                                        ) : (
                                            'No matching search queries in this period.'
                                        )}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </ResponsiveTableWrapper>
            )}
                    </div>
                </div>
            </div>
        </GlassCard>
    );
}

export default SearchIntelligenceCard;
