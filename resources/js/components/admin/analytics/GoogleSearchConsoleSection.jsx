import { useState, useEffect, useCallback, useMemo } from 'react';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
} from 'recharts';
import {
    Search,
    MousePointerClick,
    Eye,
    Percent,
    Award,
    RefreshCw,
    Settings,
    Copy,
    Check,
    ExternalLink,
    LogOut,
    ChevronDown,
    ChevronUp,
    Globe,
    Monitor,
    Smartphone,
    Tablet,
    AlertCircle,
    Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { GlassCard } from '../../ui/GlassCard';
import ResponsiveTableWrapper from '../ResponsiveTableWrapper';

const GSC_RANGES = [
    { key: '7d', label: '7d' },
    { key: '28d', label: '28d' },
    { key: '90d', label: '90d' },
    { key: '1y', label: '1y' },
];

export function GoogleSearchConsoleSection() {
    const [status, setStatus] = useState(null);
    const [loadingStatus, setLoadingStatus] = useState(true);
    const [showConfig, setShowConfig] = useState(false);

    const [clientId, setClientId] = useState('');
    const [clientSecret, setClientSecret] = useState('');
    const [savingCreds, setSavingCreds] = useState(false);
    const [copiedUri, setCopiedUri] = useState(false);
    const [disconnecting, setDisconnecting] = useState(false);

    const [range, setRange] = useState('28d');
    const [gscData, setGscData] = useState(null);
    const [loadingData, setLoadingData] = useState(false);
    const [dataError, setDataError] = useState(null);

    const [activeTab, setActiveTab] = useState('queries'); // 'queries' | 'pages' | 'audience'
    const [searchFilter, setSearchFilter] = useState('');
    const [sortBy, setSortBy] = useState({ key: 'clicks', dir: 'desc' });

    const fetchStatus = useCallback(async () => {
        setLoadingStatus(true);
        try {
            const res = await fetch('/api/analytics/gsc/status');
            if (res.ok) {
                const json = await res.json();
                setStatus(json);
                setClientId(json.clientId || '');
                if (!json.connected) {
                    setShowConfig(true);
                }
            }
        } catch (err) {
            console.error('Failed to load GSC status', err);
        } finally {
            setLoadingStatus(false);
        }
    }, []);

    const fetchGscData = useCallback(
        async (targetRange = range, forceRefresh = false) => {
            setLoadingData(true);
            setDataError(null);
            try {
                const params = new URLSearchParams({
                    range: targetRange,
                    ...(forceRefresh ? { refresh: '1' } : {}),
                });
                const res = await fetch(`/api/analytics/gsc/data?${params.toString()}`);
                const json = await res.json();
                if (res.ok) {
                    setGscData(json);
                } else {
                    setDataError(json.error || 'Failed to load Search Console data.');
                }
            } catch {
                setDataError('Failed to connect to Search Console API.');
            } finally {
                setLoadingData(false);
            }
        },
        [range]
    );

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            const gscState = url.searchParams.get('gsc');
            const gscError = url.searchParams.get('gsc_error');
            if (gscState === 'connected') {
                toast.success('Connected to Google Search Console!');
                url.searchParams.delete('gsc');
                window.history.replaceState({}, '', url.toString());
            } else if (gscError) {
                toast.error(`Google Search Console: ${gscError}`);
                url.searchParams.delete('gsc_error');
                window.history.replaceState({}, '', url.toString());
            }
        }
        fetchStatus();
    }, [fetchStatus]);

    useEffect(() => {
        if (status?.connected && status?.siteUrl) {
            fetchGscData(range, false);
        }
    }, [status?.connected, status?.siteUrl, range, fetchGscData]);

    const handleSaveCredentials = async (e) => {
        e.preventDefault();
        if (!clientId.trim()) {
            toast.error('Please enter your Google OAuth Client ID.');
            return;
        }
        if (!status?.hasClientSecret && !clientSecret.trim()) {
            toast.error('Please enter your Google OAuth Client Secret.');
            return;
        }
        setSavingCreds(true);
        try {
            const res = await fetch('/api/analytics/gsc/credentials', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    clientId: clientId.trim(),
                    ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
                }),
            });
            if (res.ok) {
                setClientSecret('');
                toast.success('OAuth credentials saved!');
                await fetchStatus();
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to save credentials.');
            }
        } catch {
            toast.error('Failed to save credentials.');
        } finally {
            setSavingCreds(false);
        }
    };

    const handleSelectProperty = async (nextSiteUrl) => {
        try {
            const res = await fetch('/api/analytics/gsc/credentials', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ siteUrl: nextSiteUrl }),
            });
            if (res.ok) {
                setStatus((prev) => ({ ...prev, siteUrl: nextSiteUrl }));
                toast.success(`Switched property to ${nextSiteUrl}`);
            }
        } catch {
            toast.error('Failed to switch property.');
        }
    };

    const handleDisconnect = async () => {
        setDisconnecting(true);
        try {
            const res = await fetch('/api/analytics/gsc/disconnect', { method: 'POST' });
            if (res.ok) {
                setGscData(null);
                setShowConfig(true);
                toast.success('Disconnected from Google Search Console.');
                await fetchStatus();
            }
        } catch {
            toast.error('Failed to disconnect.');
        } finally {
            setDisconnecting(false);
        }
    };

    const copyRedirectUri = () => {
        const uri = status?.redirectUri || `${window.location.origin}/admin/gsc/callback`;
        navigator.clipboard.writeText(uri);
        setCopiedUri(true);
        toast.success('Redirect URI copied!');
        setTimeout(() => setCopiedUri(false), 2000);
    };

    const handleSortColumn = (key) => {
        setSortBy((prev) =>
            prev.key === key
                ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
                : { key, dir: key === 'position' ? 'asc' : 'desc' }
        );
    };

    const filteredRows = useMemo(() => {
        const list = activeTab === 'pages' ? gscData?.pages || [] : gscData?.queries || [];
        const q = searchFilter.trim().toLowerCase();
        const filtered = q ? list.filter((r) => r.key.toLowerCase().includes(q)) : list;
        const factor = sortBy.dir === 'asc' ? 1 : -1;
        return [...filtered].sort((a, b) => ((Number(a[sortBy.key]) || 0) - (Number(b[sortBy.key]) || 0)) * factor);
    }, [gscData, activeTab, searchFilter, sortBy]);

    if (loadingStatus) {
        return (
            <GlassCard className="p-6">
                <div className="flex items-center justify-center gap-2.5 py-8 text-sm text-foreground/50">
                    <Loader2 className="w-4 h-4 animate-spin text-primary-glow" />
                    <span>Checking Google Search Console connection...</span>
                </div>
            </GlassCard>
        );
    }

    const redirectUri = status?.redirectUri || (typeof window !== 'undefined' ? `${window.location.origin}/admin/gsc/callback` : '');

    return (
        <div className="space-y-4">
            {/* Section Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/25 text-blue-400 flex items-center justify-center shrink-0">
                        <Search className="w-4 h-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-bold text-foreground">Google Search Console</h2>
                            {status?.connected ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                    Connected
                                </span>
                            ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-foreground/5 text-foreground/50 border border-card-border">
                                    Not Connected
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {status?.connected && (
                    <div className="flex flex-wrap items-center gap-2">
                        {Array.isArray(status.sites) && status.sites.length > 0 && (
                            <select
                                value={status.siteUrl || ''}
                                onChange={(e) => handleSelectProperty(e.target.value)}
                                aria-label="Select Search Console property"
                                className="h-8 px-2.5 rounded-lg bg-card-bg border border-card-border text-xs font-medium text-foreground focus:outline-none focus:border-primary-glow max-w-[220px]"
                            >
                                {!status.siteUrl && <option value="">Select property...</option>}
                                {status.sites.map((s) => (
                                    <option key={s.siteUrl} value={s.siteUrl}>
                                        {s.siteUrl}
                                    </option>
                                ))}
                            </select>
                        )}

                        <div className="inline-flex items-center p-0.5 rounded-lg bg-card-header-bg border border-card-border">
                            {GSC_RANGES.map((r) => (
                                <button
                                    key={r.key}
                                    type="button"
                                    onClick={() => setRange(r.key)}
                                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                        range === r.key
                                            ? 'bg-primary-glow text-white'
                                            : 'text-foreground/60 hover:text-foreground'
                                    }`}
                                >
                                    {r.label}
                                </button>
                            ))}
                        </div>

                        <button
                            type="button"
                            onClick={() => fetchGscData(range, true)}
                            disabled={loadingData}
                            title="Refresh Search Console data"
                            aria-label="Refresh Search Console data"
                            className="h-8 w-8 rounded-lg bg-card-bg border border-card-border text-foreground/70 hover:text-primary-glow flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                        </button>

                        <button
                            type="button"
                            onClick={() => setShowConfig((prev) => !prev)}
                            title="OAuth Settings"
                            aria-label="OAuth Settings"
                            className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                                showConfig
                                    ? 'bg-primary-glow/15 border-primary-glow/40 text-primary-glow'
                                    : 'bg-card-bg border-card-border text-foreground/70 hover:text-foreground'
                            }`}
                        >
                            <Settings className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}
            </div>

            {/* OAuth Setup / Config Card */}
            {(!status?.connected || showConfig) && (
                <GlassCard className="p-5 sm:p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-card-border pb-4">
                        <div>
                            <h3 className="text-sm font-bold text-foreground">
                                Google OAuth 2.0 Configuration
                            </h3>
                            <p className="text-xs text-foreground/55 mt-0.5">
                                Add the Redirect URI below in Google Cloud Console → Credentials → OAuth 2.0 Client ID, then paste your credentials and connect.
                            </p>
                        </div>
                        {status?.connected && (
                            <button
                                type="button"
                                onClick={handleDisconnect}
                                disabled={disconnecting}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
                            >
                                <LogOut className="w-3.5 h-3.5" />
                                {disconnecting ? 'Disconnecting...' : 'Disconnect'}
                            </button>
                        )}
                    </div>

                    {/* Quick Setup Steps */}
                    <div className="rounded-xl bg-background/70 border border-card-border p-4 space-y-2 text-xs text-foreground/75">
                        <p className="font-bold text-foreground flex items-center justify-between gap-2">
                            <span>One-Time Setup Guide (~2 mins)</span>
                            <a
                                href="https://console.cloud.google.com/apis/credentials"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-glow hover:underline"
                            >
                                Open Google Cloud Console
                                <ExternalLink className="w-3 h-3" />
                            </a>
                        </p>
                        <ol className="list-decimal list-inside space-y-1 text-foreground/65 leading-relaxed">
                            <li>
                                In <strong className="text-foreground/85">Google Cloud Console</strong>, enable the{' '}
                                <strong className="text-foreground/85">Google Search Console API</strong>.
                            </li>
                            <li>
                                Go to <strong className="text-foreground/85">APIs &amp; Services → Credentials → Create Credentials → OAuth client ID</strong> (type: <strong className="text-foreground/85">Web application</strong>).
                            </li>
                            <li>
                                Copy the <strong className="text-foreground/85">Authorized Redirect URI</strong> below and paste it into your OAuth client&apos;s <strong className="text-foreground/85">Authorized redirect URIs</strong>, then save.
                            </li>
                            <li>
                                Paste your <strong className="text-foreground/85">Client ID</strong> and <strong className="text-foreground/85">Client Secret</strong> below, click <strong className="text-foreground/85">Save Credentials</strong>, then click <strong className="text-foreground/85">Connect with Google</strong>.
                            </li>
                        </ol>
                    </div>

                    {/* Redirect URI Box */}
                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-1.5">
                            Authorized Redirect URI
                        </label>
                        <div className="flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 rounded-xl bg-background border border-card-border">
                            <code className="text-xs font-mono text-foreground/85 truncate">
                                {redirectUri}
                            </code>
                            <button
                                type="button"
                                onClick={copyRedirectUri}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card-bg border border-card-border text-xs font-semibold text-foreground/75 hover:text-primary-glow transition-colors cursor-pointer shrink-0"
                            >
                                {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedUri ? 'Copied' : 'Copy'}</span>
                            </button>
                        </div>
                    </div>

                    <form onSubmit={handleSaveCredentials} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-1.5">
                                    OAuth Client ID
                                </label>
                                <input
                                    type="text"
                                    value={clientId}
                                    onChange={(e) => setClientId(e.target.value)}
                                    placeholder="xxxx.apps.googleusercontent.com"
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-card-border text-xs font-mono text-foreground focus:outline-none focus:border-primary-glow"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-1.5">
                                    OAuth Client Secret {status?.hasClientSecret && <span className="text-emerald-400 normal-case">(saved)</span>}
                                </label>
                                <input
                                    type="password"
                                    value={clientSecret}
                                    onChange={(e) => setClientSecret(e.target.value)}
                                    placeholder={status?.hasClientSecret ? 'Leave blank to keep saved secret' : 'GOCSPX-...'}
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-card-border text-xs font-mono text-foreground focus:outline-none focus:border-primary-glow"
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                            <button
                                type="submit"
                                disabled={savingCreds}
                                className="px-4 py-2 rounded-xl bg-background border border-card-border hover:border-primary-glow/50 text-xs font-semibold text-foreground transition-colors cursor-pointer disabled:opacity-50"
                            >
                                {savingCreds ? 'Saving...' : 'Save Credentials'}
                            </button>

                            <a
                                href={status?.configured ? '/admin/gsc/connect' : undefined}
                                onClick={(e) => {
                                    if (!status?.configured) {
                                        e.preventDefault();
                                        toast.error('Please save your Client ID & Client Secret first.');
                                    }
                                }}
                                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-all ${
                                    status?.configured
                                        ? 'bg-primary-glow hover:bg-blue-600 text-white cursor-pointer'
                                        : 'bg-foreground/10 text-foreground/40 cursor-not-allowed'
                                }`}
                            >
                                <Globe className="w-3.5 h-3.5" />
                                <span>{status?.connected ? 'Reconnect with Google' : 'Connect with Google'}</span>
                            </a>
                        </div>
                    </form>
                </GlassCard>
            )}

            {/* Connected Data View */}
            {status?.connected && (
                <>
                    {dataError && (
                        <GlassCard className="p-4 border-rose-500/30 bg-rose-500/5">
                            <div className="flex items-center gap-2.5 text-xs text-rose-300">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                <span>{dataError}</span>
                            </div>
                        </GlassCard>
                    )}

                    {/* 4 KPI Cards */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        <GlassCard className="p-4">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                <MousePointerClick className="w-3.5 h-3.5 text-blue-400" />
                                Total Clicks
                            </div>
                            <div className="text-2xl font-bold font-mono text-foreground mt-1.5">
                                {gscData ? gscData.kpis.clicks.toLocaleString() : '—'}
                            </div>
                        </GlassCard>

                        <GlassCard className="p-4">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                <Eye className="w-3.5 h-3.5 text-purple-400" />
                                Impressions
                            </div>
                            <div className="text-2xl font-bold font-mono text-foreground mt-1.5">
                                {gscData ? gscData.kpis.impressions.toLocaleString() : '—'}
                            </div>
                        </GlassCard>

                        <GlassCard className="p-4">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                <Percent className="w-3.5 h-3.5 text-emerald-400" />
                                Avg CTR
                            </div>
                            <div className="text-2xl font-bold font-mono text-emerald-400 mt-1.5">
                                {gscData ? `${gscData.kpis.ctr}%` : '—'}
                            </div>
                        </GlassCard>

                        <GlassCard className="p-4">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                <Award className="w-3.5 h-3.5 text-amber-400" />
                                Avg Position
                            </div>
                            <div className="text-2xl font-bold font-mono text-amber-400 mt-1.5">
                                {gscData ? gscData.kpis.position : '—'}
                            </div>
                        </GlassCard>
                    </div>

                    {/* Performance Chart */}
                    {gscData?.timeline && gscData.timeline.length > 0 && (
                        <GlassCard className="p-5">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-bold text-foreground">
                                    Search Performance ({gscData.startDate} → {gscData.endDate})
                                </h3>
                                <div className="flex items-center gap-3 text-[11px]">
                                    <span className="inline-flex items-center gap-1.5 text-blue-400 font-semibold">
                                        <span className="w-2 h-2 rounded-full bg-blue-500" /> Clicks
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-purple-400 font-semibold">
                                        <span className="w-2 h-2 rounded-full bg-purple-500" /> Impressions
                                    </span>
                                </div>
                            </div>
                            <div className="h-60 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={gscData.timeline}>
                                        <defs>
                                            <linearGradient id="gscClicksGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                            </linearGradient>
                                            <linearGradient id="gscImprGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#a855f7" stopOpacity={0.25} />
                                                <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                                        <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                                        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                                                borderColor: 'rgba(148, 163, 184, 0.2)',
                                                borderRadius: '12px',
                                                fontSize: '12px',
                                            }}
                                        />
                                        <Area yAxisId="left" type="monotone" dataKey="clicks" stroke="#3b82f6" fill="url(#gscClicksGrad)" strokeWidth={2} />
                                        <Area yAxisId="right" type="monotone" dataKey="impressions" stroke="#a855f7" fill="url(#gscImprGrad)" strokeWidth={2} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        </GlassCard>
                    )}

                    {/* Queries / Pages / Audience Card */}
                    <GlassCard className="overflow-hidden relative">
                        {loadingData && (
                            <div className="absolute inset-0 z-20 flex items-center justify-center bg-card-bg/65 backdrop-blur-[2px]">
                                <div className="w-6 h-6 border-2 border-primary-glow border-t-transparent rounded-full animate-spin" />
                            </div>
                        )}

                        <div className="p-4 border-b border-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="inline-flex items-center p-1 rounded-xl bg-card-header-bg border border-card-border self-start">
                                {[
                                    { key: 'queries', label: `Top Queries (${gscData?.queries?.length || 0})` },
                                    { key: 'pages', label: `Top Pages (${gscData?.pages?.length || 0})` },
                                    { key: 'audience', label: 'Countries & Devices' },
                                ].map((t) => (
                                    <button
                                        key={t.key}
                                        type="button"
                                        onClick={() => setActiveTab(t.key)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                            activeTab === t.key
                                                ? 'bg-primary-glow text-white'
                                                : 'text-foreground/60 hover:text-foreground'
                                        }`}
                                    >
                                        {t.label}
                                    </button>
                                ))}
                            </div>

                            {activeTab !== 'audience' && (
                                <div className="relative w-full sm:w-64">
                                    <Search className="w-3.5 h-3.5 text-foreground/40 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={searchFilter}
                                        onChange={(e) => setSearchFilter(e.target.value)}
                                        placeholder={activeTab === 'pages' ? 'Filter URLs...' : 'Filter queries...'}
                                        className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-background border border-card-border text-xs text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>
                            )}
                        </div>

                        {activeTab === 'audience' ? (
                            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/60 mb-3">
                                        Devices
                                    </h4>
                                    <div className="space-y-2.5">
                                        {(gscData?.devices || []).map((d) => {
                                            const name = String(d.key || '').toLowerCase();
                                            const DevIcon = name === 'mobile' ? Smartphone : name === 'tablet' ? Tablet : Monitor;
                                            return (
                                                <div key={d.key} className="flex items-center justify-between p-3 rounded-xl bg-background border border-card-border text-xs">
                                                    <span className="flex items-center gap-2 font-semibold capitalize text-foreground/85">
                                                        <DevIcon className="w-4 h-4 text-primary-glow" />
                                                        {name}
                                                    </span>
                                                    <span className="font-mono text-foreground/70">
                                                        <strong className="text-primary-glow">{d.clicks.toLocaleString()}</strong> clicks · {d.impressions.toLocaleString()} impr
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/60 mb-3">
                                        Top Countries (ISO-3)
                                    </h4>
                                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                        {(gscData?.countries || []).map((c) => (
                                            <div key={c.key} className="flex items-center justify-between p-2.5 rounded-xl bg-background border border-card-border text-xs">
                                                <span className="font-mono font-bold uppercase text-foreground/85">{c.key}</span>
                                                <span className="font-mono text-foreground/70">
                                                    <strong className="text-primary-glow">{c.clicks.toLocaleString()}</strong> clicks · {c.impressions.toLocaleString()} impr · {c.ctr}%
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <ResponsiveTableWrapper scrollContainerClassName="max-h-[420px] overflow-y-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead className="sticky top-0 z-10 bg-card-bg/95 backdrop-blur-md">
                                        <tr className="border-b border-card-border text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                            <th className="py-3 px-4 whitespace-nowrap">
                                                {activeTab === 'pages' ? 'Page URL' : 'Search Query'}
                                            </th>
                                            {[
                                                { key: 'clicks', label: 'Clicks' },
                                                { key: 'impressions', label: 'Impressions' },
                                                { key: 'ctr', label: 'CTR' },
                                                { key: 'position', label: 'Avg Position' },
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
                                                            {isAsc ? (
                                                                <ChevronUp className="w-3.5 h-3.5" />
                                                            ) : (
                                                                <ChevronDown className={`w-3.5 h-3.5 ${isActive ? 'opacity-100' : 'opacity-35'}`} />
                                                            )}
                                                        </button>
                                                    </th>
                                                );
                                            })}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-card-border text-sm">
                                        {filteredRows.length > 0 ? (
                                            filteredRows.map((row) => (
                                                <tr key={row.key} className="hover:bg-foreground/[0.02] transition-colors">
                                                    <td className="py-3 px-4 max-w-[360px]">
                                                        {activeTab === 'pages' ? (
                                                            <a
                                                                href={row.key}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="inline-flex items-center gap-1.5 text-xs font-mono text-primary-glow hover:underline truncate max-w-full"
                                                            >
                                                                <span className="truncate">{row.key}</span>
                                                                <ExternalLink className="w-3 h-3 shrink-0" />
                                                            </a>
                                                        ) : (
                                                            <span className="font-medium text-foreground">{row.key}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-4 text-right font-mono font-bold text-primary-glow">
                                                        {row.clicks.toLocaleString()}
                                                    </td>
                                                    <td className="py-3 px-4 text-right font-mono text-foreground/75">
                                                        {row.impressions.toLocaleString()}
                                                    </td>
                                                    <td className="py-3 px-4 text-right font-mono text-emerald-400">
                                                        {row.ctr}%
                                                    </td>
                                                    <td className="py-3 px-4 text-right font-mono text-amber-400">
                                                        {row.position}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={5} className="py-12 text-center text-xs text-foreground/45">
                                                    {gscData ? 'No matching rows for this period.' : 'Select a Search Console property to load data.'}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </ResponsiveTableWrapper>
                        )}
                    </GlassCard>
                </>
            )}
        </div>
    );
}

export default GoogleSearchConsoleSection;
