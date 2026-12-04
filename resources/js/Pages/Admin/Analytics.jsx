import { useState, useEffect, useCallback } from 'react';
import { Head } from '@inertiajs/react';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    PieChart,
    Pie,
    Cell,
} from 'recharts';
import {
    Download,
    Image as ImageIcon,
    Eye,
    Sparkles,
    TrendingUp,
    TrendingDown,
    Search,
    Smartphone,
    Monitor,
    Tablet,
    Activity,
    Tag,
    FolderOpen,
    Globe,
    FileDown,
    RefreshCw,
    Maximize2,
    ExternalLink,
    AlertCircle,
    ChevronDown,
    ChevronUp,
    X,
    BarChart2,
} from 'lucide-react';
import AdminLayout from '../../Layouts/AdminLayout';
import { StatCard } from '../../components/ui/StatCard';
import { GlassCard } from '../../components/ui/GlassCard';
import { CountryFlag } from '../../components/ui/CountryFlag';
import { FilterSidebar } from '../../components/admin/analytics/FilterSidebar';
import { GoogleSearchConsoleSection } from '../../components/admin/analytics/GoogleSearchConsoleSection';
import Pagination from '../../components/ui/Pagination';
import ResponsiveTableWrapper from '../../components/admin/ResponsiveTableWrapper';

const TIME_RANGES = [
    { key: '1h', label: '1h' },
    { key: '24h', label: '24h' },
    { key: '7d', label: '7d' },
    { key: '30d', label: '30d' },
    { key: '90d', label: '90d' },
    { key: '1y', label: '1y' },
];

const DEVICE_COLORS = {
    desktop: '#3b82f6',
    mobile: '#a855f7',
    tablet: '#10b981',
    unknown: '#6b7280',
};

const DEFAULT_FILTERS = {
    deviceType: 'all',
    country: 'all',
    tags: [],
    sortBy: 'downloads_desc',
    minDownloads: 0,
};

function formatNumber(n) {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toLocaleString();
}

function timeAgo(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const secs = Math.floor(diff / 1000);
    if (secs < 60) return `${secs}s ago`;
    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
}

function CollapsibleCard({
    title,
    subtitle,
    icon,
    isOpen,
    onToggle,
    className = '',
    bodyClassName = '',
    children,
}) {
    return (
        <GlassCard className={`p-5 sm:p-6 shadow-none flex flex-col ${className}`}>
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer xl:cursor-default xl:pointer-events-none"
            >
                <div className="min-w-0">
                    <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                        {icon}
                        <span className="truncate">{title}</span>
                    </h3>
                    {subtitle && (
                        <p className="text-xs text-foreground/45 mt-0.5">{subtitle}</p>
                    )}
                </div>
                <ChevronDown
                    className={`w-4 h-4 text-foreground/50 shrink-0 transition-transform duration-300 xl:hidden ${
                        isOpen ? 'rotate-180 text-primary-glow' : ''
                    }`}
                />
            </button>

            <div
                className={`grid transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] xl:flex-1 ${
                    isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                } xl:grid-rows-[1fr] xl:opacity-100 xl:pointer-events-auto`}
            >
                <div className="overflow-hidden flex flex-col">
                    <div className={`pt-4 flex-1 flex flex-col ${bodyClassName}`}>{children}</div>
                </div>
            </div>
        </GlassCard>
    );
}

export default function AnalyticsPage() {
    const [chartTimeRange, setChartTimeRange] = useState('7d');
    const [popularTimeRange, setPopularTimeRange] = useState('7d');

    const [stats, setStats] = useState(null);
    const [chartData, setChartData] = useState(null);
    const [availableCountries, setAvailableCountries] = useState([]);
    const [demographicsMode, setDemographicsMode] = useState('downloads'); // 'downloads' | 'views'

    // Per-image expanded analytics modal
    const [detailImage, setDetailImage] = useState(null);
    const [detailRange, setDetailRange] = useState('7d');
    const [detailData, setDetailData] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);

    const fetchImageDetail = useCallback(async (imageId, range) => {
        setLoadingDetail(true);
        try {
            const res = await fetch(`/api/analytics/image/${imageId}?range=${encodeURIComponent(range)}`);
            if (res.ok) {
                const data = await res.json();
                setDetailData(data);
            }
        } catch (err) {
            console.error('Failed to fetch image analytics detail', err);
        } finally {
            setLoadingDetail(false);
        }
    }, []);

    const openImageDetail = (img) => {
        setDetailImage(img);
        setDetailRange(popularTimeRange);
        setDetailData(null);
        fetchImageDetail(img.id, popularTimeRange);
    };

    const closeImageDetail = () => {
        setDetailImage(null);
        setDetailData(null);
    };

    useEffect(() => {
        if (!detailImage) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') closeImageDetail();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [detailImage]);

    const [filters, setFilters] = useState(DEFAULT_FILTERS);
    const [page, setPage] = useState(1);

    const [loadingStats, setLoadingStats] = useState(true);
    const [loadingChart, setLoadingChart] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);

    const [openCards, setOpenCards] = useState({
        deviceBreakdown: false,
        topCountries: false,
        resolutionConversion: false,
        topTagsCollections: false,
        searchIntelligence: false,
        recentDownloads: false,
    });
    const toggleCard = (key) =>
        setOpenCards((prev) => {
            const isTabletLandscape =
                typeof window !== 'undefined' &&
                window.innerWidth >= 1024 &&
                window.innerWidth < 1280;

            if (isTabletLandscape) {
                if (key === 'topCountries' || key === 'resolutionConversion') {
                    const next = !prev[key];
                    return { ...prev, topCountries: next, resolutionConversion: next };
                }
                if (key === 'topTagsCollections' || key === 'searchIntelligence') {
                    const next = !prev[key];
                    return { ...prev, topTagsCollections: next, searchIntelligence: next };
                }
            }
            return { ...prev, [key]: !prev[key] };
        });

    const [isSuperAdmin, setIsSuperAdmin] = useState(true);
    const [userPermissions, setUserPermissions] = useState([]);

    useEffect(() => {
        fetch('/api/auth/me')
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data) {
                    setIsSuperAdmin(Boolean(data.isSuperAdmin || data.role === 'super_admin'));
                    setUserPermissions(Array.isArray(data.permissions) ? data.permissions : []);
                }
            })
            .catch(() => { });
    }, []);

    const hasPermission = (perm) => isSuperAdmin || userPermissions.includes(perm);

    const fetchCountries = useCallback(async () => {
        try {
            const res = await fetch(`/api/analytics/countries?range=${popularTimeRange}`);
            const result = await res.json();
            if (Array.isArray(result)) {
                setAvailableCountries(result);
            }
        } catch (err) {
            console.error('Failed to load countries', err);
        }
    }, [popularTimeRange]);

    const fetchChart = useCallback(async () => {
        setLoadingChart(true);
        try {
            const res = await fetch(`/api/analytics/downloads?range=${chartTimeRange}`);
            const result = await res.json();
            if (result && !result.error) {
                setChartData(result);
            }
        } catch (err) {
            console.error('Failed to load chart data', err);
        } finally {
            setLoadingChart(false);
        }
    }, [chartTimeRange]);

    const fetchStats = useCallback(async () => {
        setLoadingStats(true);
        try {
            const params = new URLSearchParams();
            params.set('range', popularTimeRange);
            params.set('page', page.toString());
            params.set('limit', '10');
            params.set('sortBy', filters.sortBy);
            if (filters.deviceType !== 'all') params.set('device', filters.deviceType);
            if (filters.country !== 'all') params.set('country', filters.country);
            if (filters.tags.length > 0) params.set('tags', filters.tags.join(','));
            if (filters.minDownloads > 0) params.set('minDownloads', filters.minDownloads.toString());

            const res = await fetch(`/api/analytics/stats?${params.toString()}`);
            const result = await res.json();
            if (result && !result.error) {
                setStats(result);
            }
        } catch (err) {
            console.error('Failed to load stats', err);
        } finally {
            setLoadingStats(false);
        }
    }, [popularTimeRange, page, filters]);

    useEffect(() => {
        fetchChart();
    }, [fetchChart]);

    useEffect(() => {
        fetchStats();
        fetchCountries();
    }, [fetchStats, fetchCountries]);

    const handleRefreshAll = async () => {
        setIsRefreshing(true);
        await Promise.all([fetchChart(), fetchStats(), fetchCountries()]);
        setIsRefreshing(false);
    };

    const handleResetFilters = () => {
        setFilters(DEFAULT_FILTERS);
        setPage(1);
    };

    const handleFiltersChange = (newFilters) => {
        setFilters(newFilters);
        setPage(1);
    };

    const handleExportCSV = () => {
        if (!stats?.popularImages) return;
        const headers = [
            'Title',
            'Views',
            'Total Downloads',
            'Period Downloads',
            'Conversion Rate (%)',
            'Resolution',
            'Aspect Ratio',
            'Tags',
        ];
        const rows = stats.popularImages.map((img) => [
            `"${(img.title || img.name || '').replace(/"/g, '""')}"`,
            img.viewsCount,
            img.downloadsCount,
            img.filteredDownloads,
            img.conversionRate,
            `${img.width || 0}x${img.height || 0}`,
            img.aspectRatio || '',
            `"${img.tags.join(', ')}"`,
        ]);
        const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `png101-analytics-${popularTimeRange}-${new Date().toISOString().split('T')[0]}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const kpis = stats?.kpis;
    const activeDeviceBreakdown =
        demographicsMode === 'views' ? stats?.viewDeviceBreakdown : stats?.deviceBreakdown;
    const activeTopCountries =
        demographicsMode === 'views' ? stats?.topViewCountries : stats?.topCountries;
    const totalDeviceDownloads =
        activeDeviceBreakdown?.reduce((acc, d) => acc + d.count, 0) || 1;
    const totalCountryDownloads =
        activeTopCountries?.reduce((acc, c) => acc + c.count, 0) || 1;

    return (
        <AdminLayout>
            <Head title="Analytics & Telemetry - Png101 Admin" />
            <div className="space-y-8 animate-in fade-in duration-300">
                {/* Page Header */}
                <div className="flex flex-row items-center justify-between gap-3 sm:gap-4">
                    <div>
                        <h1 className="text-xl sm:text-2xl xl:text-3xl font-bold text-foreground flex items-center gap-2.5 sm:gap-3">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.75} stroke="currentColor" className="w-6 h-6 sm:w-7 sm:h-7 text-primary-glow shrink-0">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" />
                            </svg>
                            <span className="sm:hidden">Analytics</span>
                            <span className="hidden sm:inline">Analytics &amp; Telemetry</span>
                        </h1>
                        <p className="hidden xl:block text-sm text-foreground/55 mt-1">
                            Comprehensive tracking of asset downloads, views, search behavior, and audience insights.
                        </p>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-card-header-bg border border-card-border rounded-xl shrink-0">
                        <button
                            onClick={handleRefreshAll}
                            disabled={isRefreshing}
                            title="Refresh"
                            aria-label="Refresh"
                            className="h-8 w-8 px-0 xl:w-auto xl:px-3 rounded-lg bg-card-bg hover:text-primary-glow text-xs font-bold text-foreground/80 shadow-sm inline-flex items-center justify-center xl:gap-1.5 transition-all cursor-pointer"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary-glow' : ''}`} />
                            <span className="hidden xl:inline">Refresh</span>
                        </button>
                        {hasPermission('export_analytics') && (
                            <button
                                onClick={handleExportCSV}
                                disabled={!stats?.popularImages.length}
                                title="Export CSV"
                                aria-label="Export CSV"
                                className="h-8 w-8 px-0 xl:w-auto xl:px-3.5 rounded-lg bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold shadow-sm inline-flex items-center justify-center xl:gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                            >
                                <FileDown className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">Export CSV</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* ROW 1: KPI Cards Grid (4 cols on laptop xl, 6 cols on 2xl desktop) */}
                <div className="hidden xl:grid xl:grid-cols-4 2xl:grid-cols-6 gap-4">
                    <StatCard
                        title="Total Downloads"
                        value={kpis ? formatNumber(kpis.totalDownloads) : '—'}
                        subtitle={kpis ? `${kpis.periodDownloads.toLocaleString()} in period` : undefined}
                        icon={Download}
                        trend={kpis?.periodDownloadsTrend}
                        color="blue"
                    />
                    <StatCard
                        title="Image Views"
                        value={kpis ? formatNumber(kpis.totalViews) : '—'}
                        subtitle={kpis ? `${kpis.periodViews.toLocaleString()} in period` : undefined}
                        icon={Eye}
                        color="purple"
                    />
                    <StatCard
                        title="Conversion Rate"
                        value={kpis ? `${kpis.conversionRate}%` : '—'}
                        subtitle="Views -> Downloads"
                        icon={TrendingUp}
                        color="green"
                        className="hidden 2xl:block"
                    />
                    <StatCard
                        title="Total Assets"
                        value={kpis ? kpis.totalImages.toLocaleString() : '—'}
                        subtitle={kpis ? `${kpis.publishedImages} Live • ${kpis.draftImages} Draft` : undefined}
                        icon={ImageIcon}
                        color="orange"
                    />
                    <StatCard
                        title="Zero-Result Searches"
                        value={kpis ? kpis.zeroResultSearches.toLocaleString() : '—'}
                        subtitle="Content opportunities"
                        icon={AlertCircle}
                        color="rose"
                    />
                    <StatCard
                        title="Custom Size Ratio"
                        value={kpis ? `${kpis.customSizeRatio}%` : '—'}
                        subtitle="Custom resized downloads"
                        icon={Maximize2}
                        color="teal"
                        className="hidden 2xl:block"
                    />
                </div>

                {/* ROW 2: Interactive Growth Chart */}
                <GlassCard className="p-6 shadow-none">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                        <div>
                            <div className="flex items-center gap-3">
                                <h2 className="text-lg font-bold text-foreground">
                                    <span className="lg:hidden">Activity</span>
                                    <span className="hidden lg:inline">Download &amp; View Activity</span>
                                </h2>
                                {chartData && (
                                    <span
                                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${chartData.growthPercent >= 0
                                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                                                : 'bg-rose-500/15 text-rose-400 border border-rose-500/20'
                                            }`}
                                    >
                                        {chartData.growthPercent >= 0 ? (
                                            <TrendingUp className="w-3.5 h-3.5" />
                                        ) : (
                                            <TrendingDown className="w-3.5 h-3.5" />
                                        )}
                                        {chartData.growthPercent >= 0 ? `+${chartData.growthPercent}%` : `${chartData.growthPercent}%`} vs prev
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-foreground/50 mt-1">
                                {chartData
                                    ? `${chartData.total.toLocaleString()} downloads • ${chartData.totalViews.toLocaleString()} views during selected interval`
                                    : 'Loading activity timeline...'}
                            </p>
                        </div>

                        {/* Time Range Pill Switcher */}
                        <div className="flex items-center gap-1 bg-card-header-bg border border-card-border p-1 rounded-xl w-full sm:w-auto">
                            {TIME_RANGES.map((tr) => (
                                <button
                                    key={tr.key}
                                    onClick={() => setChartTimeRange(tr.key)}
                                    className={`flex-1 sm:flex-none h-7 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${chartTimeRange === tr.key
                                            ? 'bg-primary-glow text-white shadow-sm'
                                            : 'bg-card-bg text-foreground/70 hover:text-primary-glow shadow-sm'
                                        }`}
                                >
                                    {tr.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="h-[320px] w-full relative">
                        {loadingChart && !chartData ? (
                            <div className="w-full h-full flex items-center justify-center">
                                <div className="w-8 h-8 border-2 border-primary-glow border-t-transparent rounded-full animate-spin" />
                            </div>
                        ) : chartData?.data && chartData.data.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={chartData.data} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="downloadsGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                                            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                                        </linearGradient>
                                        <linearGradient id="viewsGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#a855f7" stopOpacity={0.25} />
                                            <stop offset="95%" stopColor="#a855f7" stopOpacity={0.0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                                    <XAxis
                                        dataKey="date"
                                        stroke="rgba(255,255,255,0.35)"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        minTickGap={25}
                                    />
                                    <YAxis
                                        stroke="rgba(255,255,255,0.35)"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        allowDecimals={false}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'rgba(15, 23, 42, 0.95)',
                                            borderColor: 'rgba(255,255,255,0.1)',
                                            borderRadius: '12px',
                                            fontSize: '12px',
                                            boxShadow: '0 10px 25px rgba(0,0,0,0.4)',
                                        }}
                                        itemStyle={{ color: '#fff', fontWeight: 600 }}
                                        labelStyle={{ color: 'rgba(255,255,255,0.6)', marginBottom: '4px' }}
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey="views"
                                        name="Views"
                                        stroke="#a855f7"
                                        strokeWidth={2}
                                        fillOpacity={1}
                                        fill="url(#viewsGradient)"
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey="downloads"
                                        name="Downloads"
                                        stroke="#3b82f6"
                                        strokeWidth={2.5}
                                        fillOpacity={1}
                                        fill="url(#downloadsGradient)"
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center text-foreground/40 text-sm">
                                <Activity className="w-8 h-8 mb-2 opacity-30" />
                                No activity data recorded for this period.
                            </div>
                        )}
                    </div>
                </GlassCard>

                {/* ROW 3: Audience Intelligence (1 col mobile/tablet portrait, Device Breakdown full row + 2 cols below on tablet landscape lg, 3 cols on xl) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 items-start lg:items-stretch">
                    {/* Device Breakdown */}
                    <CollapsibleCard
                        title="Device Breakdown"
                        subtitle={
                            demographicsMode === 'views'
                                ? 'Image page visits segmented by client device'
                                : 'Downloads segmented by client device'
                        }
                        icon={<Smartphone className="w-4 h-4 text-purple-400 shrink-0" />}
                        isOpen={openCards.deviceBreakdown}
                        onToggle={() => toggleCard('deviceBreakdown')}
                        className="lg:col-span-2 xl:col-span-1"
                        bodyClassName="justify-center"
                    >
                        <div className="flex items-center justify-end mb-3">
                            <div className="inline-flex p-0.5 rounded-lg bg-background border border-card-border text-[11px] font-bold">
                                <button
                                    type="button"
                                    onClick={() => setDemographicsMode('downloads')}
                                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                                        demographicsMode === 'downloads'
                                            ? 'bg-primary-glow text-white'
                                            : 'text-foreground/60 hover:text-foreground'
                                    }`}
                                >
                                    Downloads
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDemographicsMode('views')}
                                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                                        demographicsMode === 'views'
                                            ? 'bg-primary-glow text-white'
                                            : 'text-foreground/60 hover:text-foreground'
                                    }`}
                                >
                                    Page Views
                                </button>
                            </div>
                        </div>
                        {activeDeviceBreakdown && activeDeviceBreakdown.length > 0 ? (
                            <div className="flex flex-col sm:flex-row items-center gap-6 my-auto">
                                <div className="w-40 h-40 shrink-0">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={activeDeviceBreakdown}
                                                dataKey="count"
                                                nameKey="device"
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={42}
                                                outerRadius={68}
                                                paddingAngle={4}
                                                stroke="none"
                                            >
                                                {activeDeviceBreakdown.map((entry, idx) => (
                                                    <Cell
                                                        key={idx}
                                                        fill={DEVICE_COLORS[entry.device] || DEVICE_COLORS.unknown}
                                                    />
                                                ))}
                                            </Pie>
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: 'rgba(15, 23, 42, 0.95)',
                                                    borderColor: 'rgba(255,255,255,0.1)',
                                                    borderRadius: '10px',
                                                    fontSize: '12px',
                                                }}
                                            />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>

                                <div className="flex-1 w-full space-y-3">
                                    {activeDeviceBreakdown.map((d) => {
                                        const pct = Math.round((d.count / totalDeviceDownloads) * 100);
                                        const color = DEVICE_COLORS[d.device] || DEVICE_COLORS.unknown;
                                        const Icon =
                                            d.device === 'mobile'
                                                ? Smartphone
                                                : d.device === 'tablet'
                                                    ? Tablet
                                                    : Monitor;
                                        return (
                                            <div key={d.device} className="space-y-1">
                                                <div className="flex items-center justify-between text-xs">
                                                    <span className="flex items-center gap-2 font-medium capitalize text-foreground/85">
                                                        <Icon className="w-3.5 h-3.5" style={{ color }} />
                                                        {d.device}
                                                    </span>
                                                    <span className="text-foreground/60 font-mono">
                                                        {d.count} ({pct}%)
                                                    </span>
                                                </div>
                                                <div className="h-1.5 w-full bg-background rounded-full overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full transition-all duration-500"
                                                        style={{ width: `${pct}%`, backgroundColor: color }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <div className="py-12 text-center text-xs text-foreground/40">No device data yet</div>
                        )}
                    </CollapsibleCard>

                    {/* Top Countries */}
                    <CollapsibleCard
                        title="Top Countries"
                        subtitle={
                            demographicsMode === 'views'
                                ? 'Geographic image page visitor distribution'
                                : 'Geographic download distribution'
                        }
                        icon={<Globe className="w-4 h-4 text-emerald-400 shrink-0" />}
                        isOpen={openCards.topCountries}
                        onToggle={() => toggleCard('topCountries')}
                    >
                        <div className="flex items-center justify-end mb-3">
                            <div className="inline-flex p-0.5 rounded-lg bg-background border border-card-border text-[11px] font-bold">
                                <button
                                    type="button"
                                    onClick={() => setDemographicsMode('downloads')}
                                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                                        demographicsMode === 'downloads'
                                            ? 'bg-emerald-600 text-white'
                                            : 'text-foreground/60 hover:text-foreground'
                                    }`}
                                >
                                    Downloads
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDemographicsMode('views')}
                                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                                        demographicsMode === 'views'
                                            ? 'bg-emerald-600 text-white'
                                            : 'text-foreground/60 hover:text-foreground'
                                    }`}
                                >
                                    Page Views
                                </button>
                            </div>
                        </div>
                        {activeTopCountries && activeTopCountries.length > 0 ? (
                            <div className="space-y-3.5 flex-1 overflow-y-auto pr-1 custom-scrollbar max-h-[220px]">
                                {activeTopCountries.map((c) => {
                                    const pct = Math.round((c.count / totalCountryDownloads) * 100);
                                    return (
                                        <div key={c.country} className="space-y-1.5">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="flex items-center gap-2 font-medium text-foreground/85 truncate">
                                                    <CountryFlag
                                                        code={c.country}
                                                        name={c.name}
                                                        fallback={c.flag}
                                                    />
                                                    <span className="truncate">{c.name}</span>
                                                </span>
                                                <span className="text-foreground/60 font-mono shrink-0 ml-2">
                                                    {c.count.toLocaleString()} ({pct}%)
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full bg-background rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="py-12 text-center text-xs text-foreground/40 my-auto">
                                {demographicsMode === 'views'
                                    ? 'No geographic image page view data yet'
                                    : 'No geographic download data yet'}
                            </div>
                        )}
                    </CollapsibleCard>

                    {/* Custom Size & Resolution Stats */}
                    <CollapsibleCard
                        title="Resolution & Conversion"
                        subtitle="Original vs dynamically resized downloads"
                        icon={<Maximize2 className="w-4 h-4 text-teal-400 shrink-0" />}
                        isOpen={openCards.resolutionConversion}
                        onToggle={() => toggleCard('resolutionConversion')}
                        bodyClassName="justify-center"
                    >
                        <div className="space-y-5 my-auto">
                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3.5 rounded-xl bg-background/60 border border-card-border">
                                    <span className="text-[11px] uppercase tracking-wider text-foreground/45 block mb-1">
                                        Original Size
                                    </span>
                                    <span className="text-xl font-bold text-foreground">
                                        {kpis ? (kpis.totalDownloads - kpis.customDownloadsCount).toLocaleString() : '—'}
                                    </span>
                                    <span className="text-xs text-foreground/50 block mt-0.5">
                                        {kpis ? `${100 - kpis.customSizeRatio}% of total` : ''}
                                    </span>
                                </div>
                                <div className="p-3.5 rounded-xl bg-teal-500/5 border border-teal-500/20">
                                    <span className="text-[11px] uppercase tracking-wider text-teal-400/80 block mb-1">
                                        Custom Resize
                                    </span>
                                    <span className="text-xl font-bold text-teal-400">
                                        {kpis ? kpis.customDownloadsCount.toLocaleString() : '—'}
                                    </span>
                                    <span className="text-xs text-teal-400/70 block mt-0.5">
                                        {kpis ? `${kpis.customSizeRatio}% of total` : ''}
                                    </span>
                                </div>
                            </div>

                            {stats?.topCustomResolutions && stats.topCustomResolutions.length > 0 && (
                                <div>
                                    <span className="text-xs font-semibold text-foreground/60 block mb-2">
                                        Most Requested Sizes
                                    </span>
                                    <div className="flex flex-wrap gap-2">
                                        {stats.topCustomResolutions.map((r) => (
                                            <span
                                                key={r.resolution}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-card-border text-xs font-mono text-foreground/80"
                                            >
                                                {r.resolution}
                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-400">
                                                    {r.count}
                                                </span>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </CollapsibleCard>
                </div>

                {/* ROW 4: Content & Search Intelligence (2 Columns) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start lg:items-stretch">
                    {/* Top Tags & Collections */}
                    <CollapsibleCard
                        title="Top Performing Tags & Collections"
                        subtitle="Ranked by downloads in selected period (click a tag to filter)"
                        icon={<Tag className="w-4 h-4 text-primary-glow shrink-0" />}
                        isOpen={openCards.topTagsCollections}
                        onToggle={() => toggleCard('topTagsCollections')}
                    >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
                            {/* Tags Cloud List */}
                            <div className="space-y-2.5">
                                <span className="text-xs font-semibold uppercase tracking-wider text-foreground/50 block">
                                    Top Tags
                                </span>
                                {stats?.topTags && stats.topTags.length > 0 ? (
                                    <div className="flex flex-wrap gap-2">
                                        {stats.topTags.map((t) => {
                                            const isSelected = filters.tags.includes(t.tag);
                                            return (
                                                <button
                                                    key={t.tag}
                                                    onClick={() => {
                                                        if (isSelected) {
                                                            handleFiltersChange({
                                                                ...filters,
                                                                tags: filters.tags.filter((x) => x !== t.tag),
                                                            });
                                                        } else {
                                                            handleFiltersChange({
                                                                ...filters,
                                                                tags: [...filters.tags, t.tag],
                                                            });
                                                        }
                                                    }}
                                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${isSelected
                                                            ? 'bg-primary-glow text-white border-primary-glow shadow-md shadow-primary-glow/20'
                                                            : 'bg-background/60 border-card-border text-foreground/80 hover:border-primary-glow/40'
                                                        }`}
                                                >
                                                    <span>#{t.tag}</span>
                                                    <span
                                                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${isSelected
                                                                ? 'bg-white/20 text-white'
                                                                : 'bg-foreground/10 text-foreground/60'
                                                            }`}
                                                    >
                                                        {t.downloads}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="text-xs text-foreground/40">No tag data available</p>
                                )}
                            </div>

                            {/* Collections List */}
                            <div className="space-y-2.5">
                                <span className="text-xs font-semibold uppercase tracking-wider text-foreground/50 block flex items-center gap-1.5">
                                    <FolderOpen className="w-3.5 h-3.5" />
                                    Top Collections
                                </span>
                                {((stats?.topCollections && stats.topCollections.length > 0) || (stats?.topCategories && stats.topCategories.length > 0)) ? (
                                    <div className="space-y-2">
                                        {(stats.topCollections || stats.topCategories).slice(0, 6).map((col) => (
                                            <div
                                                key={col.id || col.name}
                                                className="flex items-center justify-between px-3 py-2 rounded-xl bg-background/50 border border-card-border text-xs"
                                            >
                                                <span className="font-medium text-foreground/85 truncate" title={col.name}>
                                                    {col.name}
                                                </span>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span className="text-foreground/40">{col.imageCount} imgs</span>
                                                    <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-400 font-mono font-bold">
                                                        {col.downloads}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-foreground/40">No collection data available</p>
                                )}
                            </div>
                        </div>
                    </CollapsibleCard>

                    {/* Search Intelligence */}
                    <CollapsibleCard
                        title="Search Intelligence"
                        subtitle="What users search for vs missing asset opportunities"
                        icon={<Search className="w-4 h-4 text-amber-400 shrink-0" />}
                        isOpen={openCards.searchIntelligence}
                        onToggle={() => toggleCard('searchIntelligence')}
                    >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
                            {/* Top Searches */}
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-foreground/50 block mb-3">
                                    Popular Queries
                                </span>
                                {stats?.topSearches && stats.topSearches.length > 0 ? (
                                    <div className="space-y-2">
                                        {stats.topSearches.map((s) => (
                                            <div
                                                key={s.query}
                                                className="flex items-center justify-between px-3 py-2 rounded-xl bg-background/50 border border-card-border text-xs"
                                            >
                                                <span className="font-medium text-foreground/85 truncate">{s.query}</span>
                                                <span className="px-2 py-0.5 rounded-md bg-foreground/10 text-foreground/70 font-mono font-bold shrink-0">
                                                    {s.count}x
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-foreground/40 py-4">No search queries tracked yet</p>
                                )}
                            </div>

                            {/* Zero Result Searches */}
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-rose-400/80 block mb-3 flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    Missed Opportunities (0 Results)
                                </span>
                                {stats?.zeroResultQueries && stats.zeroResultQueries.length > 0 ? (
                                    <div className="space-y-2">
                                        {stats.zeroResultQueries.map((s) => (
                                            <div
                                                key={s.query}
                                                className="flex items-center justify-between px-3 py-2 rounded-xl bg-rose-500/5 border border-rose-500/20 text-xs"
                                            >
                                                <span className="font-medium text-rose-300 truncate">{s.query}</span>
                                                <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 font-mono font-bold shrink-0">
                                                    {s.count}x
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-400">
                                        Great job! No unmet search terms in this interval.
                                    </div>
                                )}
                            </div>
                        </div>
                    </CollapsibleCard>
                </div>

                {/* ROW 5: Live Recent Downloads Stream */}
                <CollapsibleCard
                    title="Recent Live Downloads"
                    subtitle="Latest download telemetry across the platform"
                    icon={
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                        </span>
                    }
                    isOpen={openCards.recentDownloads}
                    onToggle={() => toggleCard('recentDownloads')}
                >
                    {stats?.recentDownloads && stats.recentDownloads.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                            {stats.recentDownloads.map((item) => (
                                <div
                                    key={item.id}
                                    className="flex items-center gap-3 p-3 rounded-xl bg-background/60 border border-card-border hover:border-foreground/20 transition-colors"
                                >
                                    <div className="w-11 h-11 rounded-lg bg-white/5 border border-white/10 shrink-0 overflow-hidden flex items-center justify-center p-1">
                                        {item.imageUrl ? (
                                            <img
                                                src={item.imageUrl}
                                                alt={item.imageTitle}
                                                className="w-full h-full object-contain"
                                            />
                                        ) : (
                                            <ImageIcon className="w-5 h-5 text-foreground/30" />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-foreground truncate" title={item.imageTitle}>
                                            {item.imageTitle}
                                        </p>
                                        <div className="flex items-center gap-1.5 text-[11px] text-foreground/50 mt-0.5 truncate">
                                            <CountryFlag
                                                code={item.countryCode}
                                                name={item.countryName}
                                                fallback={item.countryFlag}
                                                className="w-4 h-3"
                                            />
                                            <span className="truncate">{item.countryName || 'Unknown'}</span>
                                            <span className="text-foreground/30">·</span>
                                            <span className="capitalize shrink-0">{item.deviceType}</span>
                                            {item.isCustomSize && (
                                                <span className="px-1 py-0.2 rounded bg-teal-500/15 text-teal-400 text-[10px]">
                                                    {item.resolution || 'Custom'}
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[10px] text-foreground/40 mt-0.5">{timeAgo(item.createdAt)}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="py-8 text-center text-xs text-foreground/40">No recent downloads recorded yet.</div>
                    )}
                </CollapsibleCard>

                {/* ROW 6: Most Popular Images with Persistent Filter Sidebar */}
                <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <h2 className="text-xl font-bold text-foreground">Most Popular Images</h2>
                            <p className="text-xs text-foreground/50 mt-0.5">
                                {stats?.popularPagination
                                    ? `Showing ${stats.popularImages.length} of ${stats.popularPagination.totalItems} matching assets`
                                    : 'Detailed performance table with multi-dimensional filters'}
                            </p>
                        </div>

                        {/* Time Range Selector for Table & Stats */}
                        <div className="grid grid-cols-6 sm:flex items-center gap-1 bg-card-header-bg border border-card-border p-1 rounded-xl w-full sm:w-fit">
                            {TIME_RANGES.map((tr) => (
                                <button
                                    key={tr.key}
                                    onClick={() => {
                                        setPopularTimeRange(tr.key);
                                        setPage(1);
                                    }}
                                    className={`h-7 px-2 sm:px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center ${popularTimeRange === tr.key
                                            ? 'bg-primary-glow text-white shadow-sm'
                                            : 'bg-card-bg text-foreground/70 hover:text-primary-glow shadow-sm'
                                        }`}
                                >
                                    {tr.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex flex-col lg:flex-row gap-6 items-start">
                        {/* Persistent Filter Sidebar */}
                        <FilterSidebar
                            filters={filters}
                            onChange={handleFiltersChange}
                            onReset={handleResetFilters}
                            availableCountries={availableCountries}
                            availableTags={stats?.availableTags || []}
                            isLoading={loadingStats}
                        />

                        {/* Main Results Table */}
                        <GlassCard className="relative flex-1 w-full overflow-hidden shadow-none">
                            {loadingStats && stats && (
                                <div className="absolute inset-0 z-20 flex items-center justify-center bg-card-bg/65 backdrop-blur-[2px] transition-opacity">
                                    <div className="flex flex-col items-center gap-2.5 px-5 py-3.5 rounded-xl bg-background/90 border border-card-border shadow-lg">
                                        <div className="w-6 h-6 border-2 border-primary-glow border-t-transparent rounded-full animate-spin" />
                                        <span className="text-xs font-medium text-foreground/70">Loading...</span>
                                    </div>
                                </div>
                            )}
                            <ResponsiveTableWrapper>
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-card-border bg-background/40 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                            {[
                                                { label: 'Asset', descKey: 'name_desc', ascKey: 'name_asc', align: 'left', defaultDir: 'asc' },
                                                { label: `Downloads (${popularTimeRange})`, descKey: 'downloads_desc', ascKey: 'downloads_asc', align: 'right' },
                                                { label: 'Total Downloads', descKey: 'total_downloads_desc', ascKey: 'total_downloads_asc', align: 'right' },
                                                { label: 'Views', descKey: 'views_desc', ascKey: 'views_asc', align: 'right' },
                                                { label: 'Top Visitor Countries', shortLabel: 'Countries', descKey: 'countries_desc', ascKey: 'countries_asc', align: 'left' },
                                                { label: 'Conv. Rate', descKey: 'conversion_desc', ascKey: 'conversion_asc', align: 'right' },
                                            ].map((col) => {
                                                const isDesc = filters.sortBy === col.descKey;
                                                const isAsc = filters.sortBy === col.ascKey;
                                                const isActive = isDesc || isAsc;
                                                const handleSortClick = () => {
                                                    let nextSort;
                                                    if (isDesc) nextSort = col.ascKey;
                                                    else if (isAsc) nextSort = col.descKey;
                                                    else nextSort = col.defaultDir === 'asc' ? col.ascKey : col.descKey;
                                                    handleFiltersChange({ ...filters, sortBy: nextSort });
                                                };
                                                return (
                                                    <th
                                                        key={col.descKey}
                                                        className={`py-3.5 px-4 whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.extraClass || ''}`}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={handleSortClick}
                                                            title={col.label}
                                                            className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors cursor-pointer select-none ${
                                                                col.align === 'right' ? 'flex-row-reverse' : ''
                                                            } ${
                                                                isActive
                                                                    ? 'text-primary-glow'
                                                                    : 'text-foreground/50 hover:text-foreground/85'
                                                            }`}
                                                        >
                                                            {col.shortLabel ? (
                                                                <>
                                                                    <span className="xl:hidden">{col.shortLabel}</span>
                                                                    <span className="hidden xl:inline">{col.label}</span>
                                                                </>
                                                            ) : (
                                                                <span>{col.label}</span>
                                                            )}
                                                            {isAsc ? (
                                                                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                                            ) : (
                                                                <ChevronDown
                                                                    className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                                                                        isDesc ? 'opacity-100' : 'opacity-35'
                                                                    }`}
                                                                />
                                                            )}
                                                        </button>
                                                    </th>
                                                );
                                            })}
                                            <th className="py-3.5 px-4 hidden md:table-cell whitespace-nowrap">Resolution</th>
                                            <th className="py-3.5 px-4 text-right whitespace-nowrap">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-card-border text-sm">
                                        {loadingStats && !stats ? (
                                            <tr>
                                                <td colSpan={8} className="py-16 text-center text-foreground/40">
                                                    <div className="w-6 h-6 border-2 border-primary-glow border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                                                    Loading image analytics...
                                                </td>
                                            </tr>
                                        ) : stats?.popularImages && stats.popularImages.length > 0 ? (
                                            stats.popularImages.map((img) => (
                                                <tr
                                                    key={img.id}
                                                    className="hover:bg-foreground/[0.02] transition-colors group"
                                                >
                                                    <td className="py-3.5 px-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                                                                <img
                                                                    src={img.url}
                                                                    alt={img.title || img.name}
                                                                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                                                />
                                                            </div>
                                                            <div className="min-w-0 max-w-[240px]">
                                                                <p className="font-semibold text-foreground truncate">
                                                                    {img.title || img.name}
                                                                </p>
                                                                <div className="flex flex-wrap gap-1 mt-1">
                                                                    {img.tags.slice(0, 3).map((t) => (
                                                                        <span
                                                                            key={t}
                                                                            className="text-[10px] px-1.5 py-0.5 rounded bg-foreground/5 text-foreground/55"
                                                                        >
                                                                            #{t}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-mono font-bold text-primary-glow">
                                                        {img.filteredDownloads.toLocaleString()}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-mono text-foreground/75">
                                                        {img.downloadsCount.toLocaleString()}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-mono text-foreground/65">
                                                        {img.viewsCount.toLocaleString()}
                                                    </td>
                                                    <td className="py-3.5 px-4">
                                                        {img.topViewCountries && img.topViewCountries.length > 0 ? (
                                                            (() => {
                                                                const totalCountries = Math.max(
                                                                    img.topViewCountriesTotal || 0,
                                                                    img.topViewCountries.length
                                                                );
                                                                const moreBtnClass =
                                                                    totalCountries > 3
                                                                        ? 'inline-flex'
                                                                        : totalCountries === 3
                                                                            ? 'inline-flex lg:hidden'
                                                                            : totalCountries === 2
                                                                                ? 'inline-flex sm:hidden'
                                                                                : 'hidden';

                                                                return (
                                                                    <div className="flex items-center gap-2 sm:gap-2.5 flex-nowrap">
                                                                        {img.topViewCountries.slice(0, 3).map((vc, idx) => {
                                                                            const visibilityClass =
                                                                                idx === 0
                                                                                    ? 'inline-flex'
                                                                                    : idx === 1
                                                                                        ? 'hidden sm:inline-flex'
                                                                                        : 'hidden lg:inline-flex';
                                                                            return (
                                                                                <span
                                                                                    key={vc.country}
                                                                                    title={`${vc.name}: ${vc.count.toLocaleString()} views`}
                                                                                    className={`relative items-center justify-center w-8 h-6 rounded-md bg-background border border-card-border shrink-0 ${visibilityClass}`}
                                                                                >
                                                                                    <CountryFlag code={vc.country} name={vc.name} fallback={vc.flag} />
                                                                                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-primary-glow text-white text-[9px] font-mono font-bold leading-none flex items-center justify-center shadow-sm">
                                                                                        {vc.count > 999 ? `${(vc.count / 1000).toFixed(1)}k` : vc.count}
                                                                                    </span>
                                                                                </span>
                                                                            );
                                                                        })}
                                                                        {totalCountries > 1 && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => openImageDetail(img)}
                                                                                title={`View all ${totalCountries} visitor countries`}
                                                                                aria-label={`View all ${totalCountries} visitor countries for ${img.title || img.name}`}
                                                                                className={`${moreBtnClass} items-center justify-center h-6 px-2 rounded-full bg-background border border-card-border text-[11px] font-bold tracking-wider text-foreground/65 hover:text-primary-glow hover:border-primary-glow/40 transition-colors cursor-pointer shrink-0`}
                                                                            >
                                                                                ...
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()
                                                        ) : (
                                                            <span className="text-xs text-foreground/35">—</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right">
                                                        <span
                                                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-mono font-semibold ${img.conversionRate >= 25
                                                                    ? 'bg-emerald-500/15 text-emerald-400'
                                                                    : img.conversionRate >= 10
                                                                        ? 'bg-blue-500/15 text-blue-400'
                                                                        : 'bg-foreground/10 text-foreground/60'
                                                                }`}
                                                        >
                                                            {img.conversionRate}%
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 px-4 hidden md:table-cell text-xs font-mono text-foreground/55">
                                                        {img.width && img.height ? `${img.width}×${img.height}` : '—'}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => openImageDetail(img)}
                                                                title="More analytics"
                                                                aria-label={`More analytics for ${img.title || img.name}`}
                                                                className="inline-flex items-center justify-center p-2 rounded-lg bg-primary-glow/10 border border-primary-glow/30 text-primary-glow hover:bg-primary-glow/20 transition-colors cursor-pointer"
                                                            >
                                                                <BarChart2 className="w-3.5 h-3.5" />
                                                            </button>
                                                            <a
                                                                href={`/images/${img.id}`}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                title="View public page"
                                                                aria-label={`View ${img.title || img.name}`}
                                                                className="inline-flex items-center justify-center p-2 rounded-lg bg-background border border-card-border text-foreground/70 hover:text-primary-glow hover:border-primary-glow/40 transition-colors"
                                                            >
                                                                <ExternalLink className="w-3.5 h-3.5" />
                                                            </a>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={8} className="py-16 text-center text-foreground/45 text-sm">
                                                    No assets matched the selected filters.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </ResponsiveTableWrapper>

                            {/* Pagination Bar */}
                            {stats?.popularPagination && stats.popularPagination.totalPages > 1 && (
                                <div className="p-4 border-t border-card-border">
                                    <Pagination
                                        currentPage={stats.popularPagination.page}
                                        totalPages={stats.popularPagination.totalPages}
                                        totalItems={stats.popularPagination.totalItems}
                                        itemsPerPage={stats.popularPagination.limit || 10}
                                        onPageChange={(p) => setPage(p)}
                                    />
                                </div>
                            )}
                        </GlassCard>
                    </div>
                </div>

                {/* Dedicated Google Search Console Section */}
                <div className="pt-2">
                    <GoogleSearchConsoleSection />
                </div>
            </div>

            {/* Per-Image Analytics Detail Modal */}
            {detailImage && (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-md p-0 sm:p-4"
                    onClick={closeImageDetail}
                >
                    <div
                        className="relative w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[90vh] bg-card-bg border border-card-border sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-card-border bg-background/50 shrink-0">
                            <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-12 h-12 rounded-xl bg-foreground/5 border border-card-border p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
                                    <img
                                        src={detailData?.image?.url || detailImage.url}
                                        alt={detailData?.image?.title || detailImage.title}
                                        className="w-full h-full object-contain"
                                    />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base font-bold text-foreground truncate">
                                        {detailData?.image?.title || detailImage.title}
                                    </h3>
                                    <div className="flex flex-wrap items-center gap-2.5 text-xs text-foreground/50 mt-0.5">
                                        {(detailData?.image?.width || detailImage.width) > 0 && (
                                            <span className="font-mono px-1.5 py-0.5 rounded bg-foreground/5 text-foreground/60">
                                                {detailData?.image?.width || detailImage.width}×{detailData?.image?.height || detailImage.height}
                                            </span>
                                        )}
                                        <a
                                            href={`/images/${detailImage.id}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-primary-glow hover:underline font-medium"
                                        >
                                            Open public page
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <div className="hidden sm:flex items-center bg-background border border-card-border rounded-xl p-1">
                                    {TIME_RANGES.map((r) => (
                                        <button
                                            key={r.key}
                                            type="button"
                                            onClick={() => {
                                                setDetailRange(r.key);
                                                fetchImageDetail(detailImage.id, r.key);
                                            }}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                                detailRange === r.key
                                                    ? 'bg-primary-glow text-white shadow-sm'
                                                    : 'text-foreground/55 hover:text-foreground'
                                            }`}
                                        >
                                            {r.label}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    onClick={closeImageDetail}
                                    aria-label="Close modal"
                                    className="p-2 rounded-xl border border-card-border bg-background/60 text-foreground/60 hover:text-foreground hover:border-primary-glow/40 transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Mobile Time Range Bar */}
                        <div className="flex sm:hidden items-center justify-center gap-1 px-4 py-2.5 border-b border-card-border bg-background/40 shrink-0">
                            {TIME_RANGES.map((r) => (
                                <button
                                    key={r.key}
                                    type="button"
                                    onClick={() => {
                                        setDetailRange(r.key);
                                        fetchImageDetail(detailImage.id, r.key);
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                        detailRange === r.key
                                            ? 'bg-primary-glow text-white shadow-sm'
                                            : 'text-foreground/55 hover:text-foreground'
                                    }`}
                                >
                                    {r.label}
                                </button>
                            ))}
                        </div>

                        {/* Modal Body */}
                        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-background/20">
                            {loadingDetail && !detailData ? (
                                <div className="py-20 text-center text-foreground/45">
                                    <div className="w-7 h-7 border-2 border-primary-glow border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                                    Loading detailed analytics...
                                </div>
                            ) : detailData ? (
                                <>
                                    {/* KPI Summary Row */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        <div className="p-3.5 rounded-xl bg-background/60 border border-card-border">
                                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground/50">
                                                <Eye className="w-3.5 h-3.5 text-blue-400" />
                                                Views ({detailRange})
                                            </div>
                                            <div className="text-2xl font-bold font-mono text-foreground mt-1">
                                                {detailData.kpis.periodViews.toLocaleString()}
                                            </div>
                                            <div className="text-[11px] text-foreground/45 mt-0.5">
                                                {detailData.kpis.totalViews.toLocaleString()} all-time
                                            </div>
                                        </div>

                                        <div className="p-3.5 rounded-xl bg-background/60 border border-card-border">
                                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground/50">
                                                <Download className="w-3.5 h-3.5 text-primary-glow" />
                                                Downloads ({detailRange})
                                            </div>
                                            <div className="text-2xl font-bold font-mono text-primary-glow mt-1">
                                                {detailData.kpis.periodDownloads.toLocaleString()}
                                            </div>
                                            <div className="text-[11px] text-foreground/45 mt-0.5">
                                                {detailData.kpis.customDownloadsCount.toLocaleString()} custom size
                                            </div>
                                        </div>

                                        <div className="p-3.5 rounded-xl bg-background/60 border border-card-border">
                                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground/50">
                                                <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                                                Total Downloads
                                            </div>
                                            <div className="text-2xl font-bold font-mono text-foreground mt-1">
                                                {detailData.kpis.totalDownloads.toLocaleString()}
                                            </div>
                                            <div className="text-[11px] text-foreground/45 mt-0.5">All-time</div>
                                        </div>

                                        <div className="p-3.5 rounded-xl bg-background/60 border border-card-border">
                                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground/50">
                                                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                                                Conversion Rate
                                            </div>
                                            <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
                                                {detailData.kpis.conversionRate}%
                                            </div>
                                            <div className="text-[11px] text-foreground/45 mt-0.5">Downloads / Views</div>
                                        </div>
                                    </div>

                                    {/* Countries Side-by-Side */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {/* Top Visitor Countries (Views) */}
                                        <div className="p-4 rounded-xl bg-background/50 border border-card-border">
                                            <div className="flex items-center justify-between mb-3">
                                                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/70 flex items-center gap-1.5">
                                                    <Globe className="w-3.5 h-3.5 text-blue-400" />
                                                    Visitor Countries (Page Views)
                                                </h4>
                                                <span className="text-[11px] font-mono text-foreground/45">
                                                    {detailData.viewCountries.length} countries
                                                </span>
                                            </div>
                                            {detailData.viewCountries.length > 0 ? (
                                                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                                                    {detailData.viewCountries.map((c) => {
                                                        const max = detailData.viewCountries[0]?.count || 1;
                                                        const pct = Math.max(4, Math.round((c.count / max) * 100));
                                                        return (
                                                            <div key={c.country} className="space-y-1">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="flex items-center gap-2 text-foreground/85 truncate">
                                                                        <CountryFlag code={c.country} name={c.name} fallback={c.flag} />
                                                                        <span className="truncate">{c.name}</span>
                                                                    </span>
                                                                    <span className="font-mono font-semibold text-foreground/75 shrink-0">
                                                                        {c.count.toLocaleString()}
                                                                    </span>
                                                                </div>
                                                                <div className="h-1.5 rounded-full bg-foreground/10 overflow-hidden">
                                                                    <div
                                                                        className="h-full rounded-full bg-blue-500/80"
                                                                        style={{ width: `${pct}%` }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-xs text-foreground/40 py-6 text-center">
                                                    No country data for page views in this period.
                                                </p>
                                            )}
                                        </div>

                                        {/* Top Download Countries */}
                                        <div className="p-4 rounded-xl bg-background/50 border border-card-border">
                                            <div className="flex items-center justify-between mb-3">
                                                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/70 flex items-center gap-1.5">
                                                    <Download className="w-3.5 h-3.5 text-primary-glow" />
                                                    Download Countries
                                                </h4>
                                                <span className="text-[11px] font-mono text-foreground/45">
                                                    {detailData.downloadCountries.length} countries
                                                </span>
                                            </div>
                                            {detailData.downloadCountries.length > 0 ? (
                                                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                                                    {detailData.downloadCountries.map((c) => {
                                                        const max = detailData.downloadCountries[0]?.count || 1;
                                                        const pct = Math.max(4, Math.round((c.count / max) * 100));
                                                        return (
                                                            <div key={c.country} className="space-y-1">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="flex items-center gap-2 text-foreground/85 truncate">
                                                                        <CountryFlag code={c.country} name={c.name} fallback={c.flag} />
                                                                        <span className="truncate">{c.name}</span>
                                                                    </span>
                                                                    <span className="font-mono font-semibold text-primary-glow shrink-0">
                                                                        {c.count.toLocaleString()}
                                                                    </span>
                                                                </div>
                                                                <div className="h-1.5 rounded-full bg-foreground/10 overflow-hidden">
                                                                    <div
                                                                        className="h-full rounded-full bg-primary-glow"
                                                                        style={{ width: `${pct}%` }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-xs text-foreground/40 py-6 text-center">
                                                    No country data for downloads in this period.
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Device Breakdown (Views vs Downloads) */}
                                    <div className="p-4 rounded-xl bg-background/50 border border-card-border">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/70 mb-3">
                                            Device Breakdown ({detailRange})
                                        </h4>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            {[
                                                { key: 'desktop', label: 'Desktop', Icon: Monitor, color: 'text-blue-400' },
                                                { key: 'mobile', label: 'Mobile', Icon: Smartphone, color: 'text-purple-400' },
                                                { key: 'tablet', label: 'Tablet', Icon: Tablet, color: 'text-emerald-400' },
                                            ].map(({ key, label, Icon, color }) => (
                                                <div
                                                    key={key}
                                                    className="flex items-center justify-between p-3 rounded-lg bg-background/70 border border-card-border"
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <Icon className={`w-4 h-4 ${color}`} />
                                                        <span className="text-xs font-semibold text-foreground/80">{label}</span>
                                                    </div>
                                                    <div className="text-right text-xs font-mono">
                                                        <div className="text-foreground/85">
                                                            {(detailData.viewDevices?.[key] || 0).toLocaleString()} <span className="text-foreground/45">views</span>
                                                        </div>
                                                        <div className="text-primary-glow">
                                                            {(detailData.downloadDevices?.[key] || 0).toLocaleString()} <span className="text-foreground/45">dl</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Recent Activity */}
                                    <div className="p-4 rounded-xl bg-background/50 border border-card-border">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/70 mb-3 flex items-center gap-1.5">
                                            <Activity className="w-3.5 h-3.5 text-emerald-400" />
                                            Recent Activity
                                        </h4>
                                        {detailData.recentActivity.length > 0 ? (
                                            <div className="divide-y divide-card-border max-h-56 overflow-y-auto">
                                                {detailData.recentActivity.map((act) => (
                                                    <div
                                                        key={act.id}
                                                        className="flex items-center justify-between gap-3 py-2 text-xs"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <span
                                                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                                                                    act.type === 'download'
                                                                        ? 'bg-primary-glow/15 text-primary-glow'
                                                                        : 'bg-blue-500/15 text-blue-400'
                                                                }`}
                                                            >
                                                                {act.type}
                                                            </span>
                                                            <span className="flex items-center gap-1.5 text-foreground/80 truncate">
                                                                <CountryFlag
                                                                    code={act.countryCode}
                                                                    name={act.countryName}
                                                                    fallback={act.countryFlag}
                                                                />
                                                                <span className="truncate">{act.countryName}</span>
                                                            </span>
                                                            <span className="text-foreground/45 capitalize hidden sm:inline">
                                                                {act.deviceType}
                                                            </span>
                                                            {act.isCustomSize && act.resolution && (
                                                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-foreground/5 text-foreground/60">
                                                                    {act.resolution}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className="text-[11px] font-mono text-foreground/45 shrink-0">
                                                            {act.createdAt
                                                                ? new Date(act.createdAt).toLocaleString([], {
                                                                      month: 'short',
                                                                      day: 'numeric',
                                                                      hour: '2-digit',
                                                                      minute: '2-digit',
                                                                  })
                                                                : '—'}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="text-xs text-foreground/40 py-4 text-center">
                                                No activity recorded in this period.
                                            </p>
                                        )}
                                    </div>

                                    {/* Tags */}
                                    {detailData.image.tags && detailData.image.tags.length > 0 && (
                                        <div>
                                            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/55 mb-2 flex items-center gap-1.5">
                                                <Tag className="w-3.5 h-3.5" />
                                                Tags
                                            </h4>
                                            <div className="flex flex-wrap gap-1.5">
                                                {detailData.image.tags.map((t) => (
                                                    <span
                                                        key={t}
                                                        className="text-xs px-2 py-0.5 rounded-md bg-background border border-card-border text-foreground/70"
                                                    >
                                                        #{t}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <p className="text-sm text-foreground/45 py-12 text-center">
                                    Could not load image analytics.
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}
