import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { toast } from 'sonner';
import AdminLayout from '../../Layouts/AdminLayout';
import { useUploadManager } from '../../components/admin/UploadManager';
import AssetCard from '@/components/admin/AssetCard';
import Pagination from '@/components/ui/Pagination';
import StudioSelect from '@/components/ui/StudioSelect';
import { GlassCard } from '@/components/ui/GlassCard';
import { StatCard } from '@/components/ui/StatCard';
import {
    Sparkles,
    Key,
    Settings,
    Search,
    CheckSquare,
    CheckCheck,
    Loader2,
    Image as ImageIcon,
    FolderOpen,
    RefreshCw,
    AlertTriangle,
    X,
    Trash2,
    Save,
    Sliders,
} from 'lucide-react';

export default function BatchAi({ batchAiSettings: initialSettings }) {
    const { startBatchAiJob, job, subscribe, batchAiErrors, clearBatchAiErrors } = useUploadManager();

    const [images, setImages] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [apiKeys, setApiKeys] = useState([]);
    const [starting, setStarting] = useState(false);
    const [errorLogOpen, setErrorLogOpen] = useState(false);
    const [itemsPerPage, setItemsPerPage] = useState(24);
    const [isBarSticky, setIsBarSticky] = useState(false);
    const stickyBarRef = useRef(null);

    useEffect(() => {
        const barEl = stickyBarRef.current;
        if (!barEl) {
            setIsBarSticky(false);
            return;
        }
        const scrollRoot = barEl.closest('main') || window;
        const checkSticky = () => {
            if (!stickyBarRef.current || !stickyBarRef.current.parentElement) return;
            const barRect = stickyBarRef.current.getBoundingClientRect();
            const parentRect = stickyBarRef.current.parentElement.getBoundingClientRect();
            setIsBarSticky(barRect.top - parentRect.top > 1);
        };
        checkSticky();
        scrollRoot.addEventListener('scroll', checkSticky, { passive: true });
        window.addEventListener('scroll', checkSticky, { passive: true });
        window.addEventListener('resize', checkSticky, { passive: true });
        return () => {
            scrollRoot.removeEventListener('scroll', checkSticky);
            window.removeEventListener('scroll', checkSticky);
            window.removeEventListener('resize', checkSticky);
        };
    }, [images.length > 0]);

    const [settings, setSettings] = useState(() => ({
        rpmPerKey: Math.max(1, Number(initialSettings?.rpmPerKey) || 5),
        rpdPerKey: Math.max(0, Number(initialSettings?.rpdPerKey) || 20),
        mode:
            initialSettings?.mode === 'continuous'
                ? 'continuous'
                : initialSettings?.mode === 'sequential'
                ? 'sequential'
                : 'single',
        cooldownSeconds: Math.max(10, Number(initialSettings?.cooldownSeconds) || 62),
    }));

    const [settingsModalOpen, setSettingsModalOpen] = useState(false);
    const [draftSettings, setDraftSettings] = useState(settings);
    const [savingSettings, setSavingSettings] = useState(false);

    const openSettingsModal = () => {
        setDraftSettings({ ...settings });
        setSettingsModalOpen(true);
    };

    const handleSaveBatchSettings = async (e) => {
        e.preventDefault();
        setSavingSettings(true);
        try {
            const payload = {
                rpmPerKey: Math.max(1, Number(draftSettings.rpmPerKey) || 5),
                rpdPerKey: Math.max(0, Number(draftSettings.rpdPerKey) || 0),
                mode:
                    draftSettings.mode === 'continuous'
                        ? 'continuous'
                        : draftSettings.mode === 'sequential'
                        ? 'sequential'
                        : 'single',
                cooldownSeconds: Math.max(10, Number(draftSettings.cooldownSeconds) || 62),
            };
            const res = await fetch('/api/admin/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    batch_ai_settings: JSON.stringify(payload),
                }),
            });
            if (res.ok) {
                setSettings(payload);
                setDraftSettings(payload);
                setSettingsModalOpen(false);
                toast.success('Batch AI settings saved!');
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to save Batch AI settings');
            }
        } catch {
            toast.error('Failed to save Batch AI settings');
        } finally {
            setSavingSettings(false);
        }
    };

    const waveCapacity = apiKeys.length * settings.rpmPerKey;
    const isBatchRunning = job.status === 'running' && job.mode === 'batch_ai';

    const fetchDrafts = useCallback(
        async (targetPage = page, query = search, perPage = itemsPerPage) => {
            setLoading(true);
            try {
                const params = new URLSearchParams({
                    page: String(targetPage),
                    limit: String(perPage),
                });
                if (query.trim() !== '') {
                    params.set('search', query.trim());
                }
                const res = await fetch(`/api/images/needs-metadata?${params.toString()}`);
                if (res.ok) {
                    const data = await res.json();
                    setImages(Array.isArray(data.images) ? data.images : []);
                    setTotal(Number(data.total) || 0);
                    setPage(Number(data.page) || 1);
                    setTotalPages(Math.max(1, Number(data.totalPages) || 1));
                } else {
                    toast.error('Failed to load drafts needing metadata.');
                }
            } catch {
                toast.error('Failed to load drafts needing metadata.');
            } finally {
                setLoading(false);
            }
        },
        [page, search, itemsPerPage]
    );

    const fetchKeys = useCallback(async () => {
        try {
            const res = await fetch('/api/admin/api-keys');
            if (res.ok) {
                const data = await res.json();
                setApiKeys(Array.isArray(data) ? data : []);
            }
        } catch {
            // Non-blocking
        }
    }, []);

    useEffect(() => {
        fetchKeys();
    }, [fetchKeys]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchDrafts(1, search, itemsPerPage);
        }, 250);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, itemsPerPage]);

    useEffect(() => {
        return subscribe({
            onBatchAiProcessed: (processedId) => {
                setImages((prev) => prev.filter((img) => img.id !== processedId));
                setSelectedIds((prev) => {
                    if (!prev.has(processedId)) return prev;
                    const next = new Set(prev);
                    next.delete(processedId);
                    return next;
                });
                setTotal((prev) => Math.max(0, prev - 1));
            },
        });
    }, [subscribe]);

    // Auto-refresh current page if all visible items were processed while more drafts exist
    useEffect(() => {
        if (!loading && images.length === 0 && total > 0) {
            fetchDrafts(Math.min(page, totalPages), search);
        }
    }, [images.length, total, loading, page, totalPages, search, fetchDrafts]);

    const toggleSelect = (id) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const selectPage = () => {
        setSelectedIds(new Set(images.map((img) => img.id)));
    };

    const clearSelection = () => {
        setSelectedIds(new Set());
    };

    const handleStartBatch = async () => {
        if (apiKeys.length === 0) {
            toast.error('No API keys found. Add keys in Settings > API Keys first.');
            return;
        }
        if (job.status === 'running') {
            toast.info('A background batch job is already running.');
            return;
        }

        setStarting(true);
        try {
            let targetItems = [];
            if (selectedIds.size > 0) {
                targetItems = images
                    .filter((img) => selectedIds.has(img.id))
                    .map((img) => ({
                        id: img.id,
                        name: img.name || img.filename || `Image #${img.id}`,
                        preview: img.thumbPath || img.previewPath || img.path || null,
                    }));
            } else {
                const limit =
                    settings.mode === 'continuous' || settings.mode === 'sequential'
                        ? 100
                        : Math.min(100, Math.max(1, waveCapacity));
                const params = new URLSearchParams({
                    page: '1',
                    limit: String(limit),
                });
                if (search.trim() !== '') {
                    params.set('search', search.trim());
                }
                const res = await fetch(`/api/images/needs-metadata?${params.toString()}`);
                const data = res.ok ? await res.json() : { images: [] };
                const fetched = Array.isArray(data.images) ? data.images : [];
                targetItems = fetched.map((img) => ({
                    id: img.id,
                    name: img.name || img.filename || `Image #${img.id}`,
                    preview: img.thumbPath || img.previewPath || img.path || null,
                }));
            }

            if (targetItems.length === 0) {
                toast.info('No draft images need metadata right now.');
                return;
            }

            await startBatchAiJob(targetItems, apiKeys, settings);
        } finally {
            setStarting(false);
        }
    };

    const plannedCount =
        selectedIds.size > 0
            ? selectedIds.size
            : settings.mode === 'continuous' || settings.mode === 'sequential'
            ? Math.min(total, 100)
            : Math.min(total, waveCapacity);

    return (
        <AdminLayout>
            <Head title="Batch AI Metadata - Admin" />

            <div className="w-full pb-24 space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                        <h1 className="text-xl sm:text-2xl xl:text-3xl font-bold text-foreground flex items-center gap-2.5 sm:gap-3">
                            <Sparkles className="w-6 h-6 sm:w-7 sm:h-7 text-primary-glow shrink-0" />
                            <span>Batch AI Metadata</span>
                        </h1>
                        <p className="hidden xl:block text-sm text-foreground/60 mt-1">
                            Draft images waiting for AI titles, tags &amp; descriptions. Enriched items auto-save and stay as drafts for your review in{' '}
                            <Link href="/admin/dashboard/files" className="text-primary-glow hover:underline font-medium">
                                Files
                            </Link>
                            .
                        </p>
                    </div>

                    <div className="flex items-center gap-2.5 w-full md:w-auto">
                        <button
                            type="button"
                            onClick={() => setErrorLogOpen(true)}
                            title="Error Log"
                            aria-label="Error Log"
                            className={`relative inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                                batchAiErrors.length > 0
                                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                                    : 'bg-card-bg border-card-border text-foreground/70 hover:text-foreground hover:bg-white/5'
                            }`}
                        >
                            <AlertTriangle className="w-4 h-4" />
                            {batchAiErrors.length > 0 && (
                                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-rose-500 text-white tabular-nums flex items-center justify-center">
                                    {batchAiErrors.length}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={openSettingsModal}
                            title="Batch AI Metadata Settings"
                            aria-label="Batch AI Metadata Settings"
                            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-card-bg border border-card-border text-foreground/80 hover:text-foreground hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                        >
                            <Settings className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={handleStartBatch}
                            disabled={starting || isBatchRunning || total === 0 || apiKeys.length === 0}
                            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-purple-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                        >
                            {starting || isBatchRunning ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Sparkles className="w-4 h-4" />
                            )}
                            {isBatchRunning
                                ? 'Batch AI Running...'
                                : selectedIds.size > 0
                                ? `Generate AI (${selectedIds.size} selected)`
                                : `Start Batch AI (${plannedCount})`}
                        </button>
                    </div>
                </div>

                {/* Pool & Capacity Summary Bar */}
                <div className="hidden lg:grid lg:grid-cols-3 gap-4">
                    <StatCard
                        title="Drafts Needing Metadata"
                        value={total.toLocaleString()}
                        subtitle="Pending AI enrichment"
                        icon={ImageIcon}
                        color="amber"
                    />
                    <StatCard
                        title="Vault Capacity / Wave"
                        value={waveCapacity.toLocaleString()}
                        subtitle={`${apiKeys.length} keys × ${settings.rpmPerKey} RPM`}
                        icon={Key}
                        color="purple"
                    />
                    <StatCard
                        title="Execution Mode"
                        value={
                            settings.mode === 'continuous'
                                ? 'Continuous'
                                : settings.mode === 'sequential'
                                ? 'Sequential'
                                : 'Single Burst'
                        }
                        subtitle={
                            settings.mode === 'continuous'
                                ? `${settings.cooldownSeconds}s reset between waves`
                                : settings.mode === 'sequential'
                                ? '1-by-1 key rotation'
                                : 'Auto-stop after 1 wave'
                        }
                        icon={Sparkles}
                        color={
                            settings.mode === 'continuous'
                                ? 'purple'
                                : settings.mode === 'sequential'
                                ? 'green'
                                : 'blue'
                        }
                    />
                </div>

                <div className="space-y-6">
                {/* Combined Selection, Search & Display Controls Sticky Card (single row across all screen sizes) */}
                <div
                    ref={stickyBarRef}
                    className={`sticky top-4 z-30 flex flex-nowrap items-center justify-between gap-1.5 sm:gap-3 bg-card-bg/95 backdrop-blur-md border border-card-border rounded-xl px-2.5 sm:px-3.5 py-2.5 transition-shadow duration-200 ${
                        isBarSticky ? 'shadow-xl shadow-black/25' : 'shadow-none'
                    }`}
                >
                    <div className="flex flex-nowrap items-center gap-1.5 sm:gap-3 flex-1 min-w-0">
                        <div className="p-1 bg-card-header-bg border border-card-border rounded-xl inline-flex items-center shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    if (images.length > 0 && selectedIds.size === images.length) {
                                        clearSelection();
                                    } else {
                                        selectPage();
                                    }
                                }}
                                disabled={images.length === 0}
                                title={
                                    images.length > 0 && selectedIds.size === images.length
                                        ? `Deselect Page (${images.length})`
                                        : `Select Page (${images.length})`
                                }
                                aria-label="Select or deselect current page"
                                className="h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg text-xs font-bold bg-card-bg hover:text-primary-glow text-foreground shadow-sm transition-all disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1"
                            >
                                <span className="lg:hidden">
                                    {images.length > 0 && selectedIds.size === images.length ? (
                                        <X className="w-3.5 h-3.5 text-rose-400" />
                                    ) : (
                                        <CheckCheck className="w-3.5 h-3.5 text-primary-glow" />
                                    )}
                                </span>
                                <span className="hidden lg:inline">
                                    {images.length > 0 && selectedIds.size === images.length
                                        ? `Deselect (${images.length})`
                                        : `Select Page (${images.length})`}
                                </span>
                            </button>

                            <div
                                className={`grid transition-all duration-300 ease-out ${
                                    selectedIds.size > 0
                                        ? 'grid-cols-[1fr] opacity-100'
                                        : 'grid-cols-[0fr] opacity-0 pointer-events-none'
                                }`}
                            >
                                <div className="overflow-hidden">
                                    <div
                                        className={`flex items-center pl-1 whitespace-nowrap transition-transform duration-300 ease-out ${
                                            selectedIds.size > 0 ? 'translate-x-0' : '-translate-x-4'
                                        }`}
                                    >
                                        <span
                                            title={`${selectedIds.size} of ${images.length} selected`}
                                            className="h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg bg-card-bg text-[11px] sm:text-xs font-bold text-foreground/65 shadow-sm inline-flex items-center gap-1"
                                        >
                                            <CheckSquare className="w-3 h-3 text-foreground/60 hidden sm:inline lg:hidden shrink-0" />
                                            <span className="lg:hidden">
                                                <strong className="text-foreground">{selectedIds.size}</strong>/{images.length}
                                            </span>
                                            <span className="hidden lg:inline">
                                                <strong className="text-foreground">{selectedIds.size}</strong> selected
                                            </span>
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="flex-1 min-w-0 sm:max-w-md p-1 bg-card-header-bg border border-card-border rounded-xl">
                            <div className="relative h-7 rounded-lg bg-card-bg shadow-sm flex items-center px-2 sm:px-2.5 gap-1.5 sm:gap-2 focus-within:ring-1 focus-within:ring-primary-glow/60 transition-all">
                                <Search className="w-3.5 h-3.5 text-foreground/45 shrink-0 pointer-events-none" />
                                <input
                                    type="text"
                                    placeholder="Search..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className="w-full min-w-0 h-full bg-transparent text-xs font-medium text-foreground placeholder:text-foreground/40 focus:outline-none"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch('')}
                                        className="p-0.5 rounded-md text-foreground/45 hover:text-foreground hover:bg-card-header-bg cursor-pointer transition-colors shrink-0"
                                        title="Clear search"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-card-header-bg border border-card-border rounded-xl shrink-0">
                        <button
                            type="button"
                            onClick={() => fetchDrafts(page, search, itemsPerPage)}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-lg bg-card-bg hover:text-primary-glow text-foreground/70 shadow-sm transition-colors cursor-pointer"
                            title="Refresh queue"
                            aria-label="Refresh queue"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </button>

                        <div className="flex items-center gap-1.5 h-7 px-0.5 lg:pl-2 lg:pr-0.5 rounded-lg bg-card-bg shadow-sm text-xs font-bold text-foreground">
                            <span className="hidden lg:inline text-[11px] font-semibold opacity-60 whitespace-nowrap">
                                Per page:
                            </span>
                            <StudioSelect
                                size="sm"
                                aria-label="Items per page"
                                value={itemsPerPage}
                                onChange={(e) => setItemsPerPage(Number(e.target.value))}
                                className="!h-6 !px-2 !border-0 !shadow-none"
                            >
                                <option value={24}>24</option>
                                <option value={48}>48</option>
                                <option value={72}>72</option>
                                <option value={96}>96</option>
                            </StudioSelect>
                        </div>
                    </div>
                </div>

                {/* Grid */}
                {loading ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8 gap-5">
                        {Array.from({ length: 24 }).map((_, idx) => (
                            <div
                                key={idx}
                                className="aspect-square rounded-2xl border border-card-border bg-card-bg/70 overflow-hidden relative animate-pulse"
                            >
                                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent" />
                            </div>
                        ))}
                    </div>
                ) : images.length === 0 ? (
                    <div className="bg-card-bg border border-card-border rounded-2xl p-16 flex flex-col items-center justify-center text-center">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mb-3">
                            <Sparkles className="w-6 h-6" />
                        </div>
                        <h3 className="text-base font-bold text-foreground">All drafts have metadata!</h3>
                        <p className="text-xs text-foreground/60 mt-1 max-w-md">
                            There are no draft PNGs missing titles or tags right now. Upload more images or review your enriched drafts in Files.
                        </p>
                        <Link
                            href="/admin/dashboard/files"
                            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-glow/15 text-primary-glow border border-primary-glow/30 text-xs font-semibold hover:bg-primary-glow hover:text-white transition-colors"
                        >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Go to Files
                        </Link>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8 gap-5">
                            {images.map((img) => (
                                <AssetCard
                                    key={img.id}
                                    file={null}
                                    previewUrl={img.thumbPath || img.previewPath || img.path}
                                    hasMetadata={false}
                                    isSelected={selectedIds.has(img.id)}
                                    showEditButton={false}
                                    draggable={false}
                                    onToggleSelect={() => toggleSelect(img.id)}
                                    luminance={img.luminance}
                                    contrastBgDark={img.contrastBgDark}
                                    contrastBgLight={img.contrastBgLight}
                                />
                            ))}
                        </div>

                        <GlassCard className="px-4 py-2.5 !shadow-none">
                            <Pagination
                                currentPage={page}
                                totalPages={totalPages}
                                totalItems={total}
                                itemsPerPage={itemsPerPage}
                                onPageChange={(nextPage) => {
                                    fetchDrafts(nextPage, search, itemsPerPage);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                            />
                        </GlassCard>
                    </>
                )}
                </div>
            </div>

            {/* Batch AI Error Log Modal */}
            {errorLogOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
                    <div className="bg-card-bg border border-card-border rounded-2xl w-full max-w-2xl max-h-[82vh] flex flex-col shadow-2xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-card-border flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400">
                                    <AlertTriangle className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-bold text-foreground">
                                        Batch AI Error Log ({batchAiErrors.length})
                                    </h3>
                                    <p className="text-[11px] text-foreground/55">
                                        Exact error responses received per image and API key during the latest run.
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                {batchAiErrors.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={clearBatchAiErrors}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-background border border-card-border text-[11px] font-semibold text-foreground/70 hover:text-foreground cursor-pointer"
                                    >
                                        <Trash2 className="w-3 h-3" />
                                        Clear
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setErrorLogOpen(false)}
                                    className="p-1.5 rounded-lg text-foreground/60 hover:text-foreground hover:bg-white/5 cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
                            {batchAiErrors.length === 0 ? (
                                <div className="py-12 text-center text-xs text-foreground/50">
                                    No errors recorded in this session.
                                </div>
                            ) : (
                                batchAiErrors.map((err) => (
                                    <div
                                        key={err.id}
                                        className="p-3 rounded-xl bg-background border border-card-border space-y-1.5"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-bold text-foreground truncate">
                                                {err.imageName}{' '}
                                                <span className="text-foreground/45 font-normal">(#{err.imageId})</span>
                                            </span>
                                            <span className="text-[10px] text-foreground/45 tabular-nums flex-shrink-0">
                                                {err.timestamp}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                            <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-300 border border-purple-500/20 font-semibold">
                                                Key: {err.apiKeyName}
                                            </span>
                                            <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20 font-semibold">
                                                {err.errorType}
                                                {err.httpStatus ? ` (HTTP ${err.httpStatus})` : ''}
                                            </span>
                                        </div>
                                        <p className="text-xs text-rose-200/90 break-words">{err.message}</p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Batch AI Metadata Settings Modal */}
            {settingsModalOpen && (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md"
                    onClick={() => setSettingsModalOpen(false)}
                >
                    <div
                        className="relative w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[90vh] bg-card-bg border border-card-border sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-4 border-b border-card-border bg-background/50 flex items-center justify-between gap-3 shrink-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
                                    <Sliders className="w-4 h-4" />
                                </div>
                                <h3 className="text-base font-bold text-foreground truncate">
                                    Batch AI Metadata Settings
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSettingsModalOpen(false)}
                                aria-label="Close settings modal"
                                className="p-2 rounded-xl border border-card-border bg-background/60 text-foreground/60 hover:text-foreground transition-colors cursor-pointer shrink-0"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveBatchSettings} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                            <div className="flex sm:inline-flex items-center justify-center gap-2 w-full sm:w-auto px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-300 text-xs font-semibold">
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>
                                    {apiKeys.length} {apiKeys.length === 1 ? 'key' : 'keys'} × {draftSettings.rpmPerKey} RPM ={' '}
                                    <strong>{apiKeys.length * (Number(draftSettings.rpmPerKey) || 0)}</strong> images/wave
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-1.5">
                                        Requests / Min / Key (RPM)
                                    </label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={1000}
                                        value={draftSettings.rpmPerKey}
                                        onChange={(e) =>
                                            setDraftSettings((prev) => ({
                                                ...prev,
                                                rpmPerKey: Math.max(1, Number(e.target.value) || 1),
                                            }))
                                        }
                                        className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-card-border text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-1.5">
                                        Daily Limit / Key (RPD)
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        max={100000}
                                        value={draftSettings.rpdPerKey}
                                        onChange={(e) =>
                                            setDraftSettings((prev) => ({
                                                ...prev,
                                                rpdPerKey: Math.max(0, Number(e.target.value) || 0),
                                            }))
                                        }
                                        className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-card-border text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-1.5">
                                        Wave Cooldown (Seconds)
                                    </label>
                                    <input
                                        type="number"
                                        min={10}
                                        max={600}
                                        value={draftSettings.cooldownSeconds}
                                        onChange={(e) =>
                                            setDraftSettings((prev) => ({
                                                ...prev,
                                                cooldownSeconds: Math.max(10, Number(e.target.value) || 62),
                                            }))
                                        }
                                        className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-card-border text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60 mb-2">
                                    Batch Execution Mode
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    {[
                                        {
                                            value: 'single',
                                            label: 'Single Burst (Auto-Stop)',
                                            desc: `Processes 1 wave (${apiKeys.length * (Number(draftSettings.rpmPerKey) || 0)} images) in parallel, then stops cleanly.`,
                                            activeCls: 'bg-blue-500/10 border-blue-500/50 text-foreground',
                                            badgeCls: 'bg-blue-500/20 text-blue-300',
                                        },
                                        {
                                            value: 'continuous',
                                            label: 'Continuous Paced Mode',
                                            desc: `Processes 1 wave, pauses ${draftSettings.cooldownSeconds}s for RPM reset, and repeats automatically.`,
                                            activeCls: 'bg-purple-500/10 border-purple-500/50 text-foreground',
                                            badgeCls: 'bg-purple-500/20 text-purple-300',
                                        },
                                        {
                                            value: 'sequential',
                                            label: 'Sequential (1-by-1)',
                                            desc: 'Sends 1 image at a time on one key; when it hits its daily limit, moves to the next key.',
                                            activeCls: 'bg-emerald-500/10 border-emerald-500/50 text-foreground',
                                            badgeCls: 'bg-emerald-500/20 text-emerald-300',
                                        },
                                    ].map((opt) => {
                                        const active = draftSettings.mode === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setDraftSettings((prev) => ({ ...prev, mode: opt.value }))}
                                                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                                                    active
                                                        ? opt.activeCls
                                                        : 'bg-background border-card-border text-foreground/70 hover:border-foreground/25'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-bold">{opt.label}</span>
                                                    {active && (
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${opt.badgeCls}`}>
                                                            Active
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] text-foreground/55 mt-1">{opt.desc}</p>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-card-border">
                                <div className="flex flex-wrap items-center gap-3 text-xs text-foreground/60">
                                    <span>
                                        Daily pool capacity:{' '}
                                        <strong className="text-foreground">
                                            {Number(draftSettings.rpdPerKey) === 0
                                                ? 'Unlimited'
                                                : `${apiKeys.length * Number(draftSettings.rpdPerKey)} images/day`}
                                        </strong>
                                        .
                                    </span>
                                    <Link
                                        href="/admin/dashboard/settings/api-keys"
                                        className="text-primary-glow hover:underline font-medium"
                                    >
                                        Manage API Keys →
                                    </Link>
                                </div>
                                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                                    <button
                                        type="button"
                                        onClick={() => setSettingsModalOpen(false)}
                                        className="w-full sm:w-auto px-3.5 py-2.5 rounded-xl border border-card-border bg-background text-xs font-semibold text-foreground/70 hover:text-foreground transition-colors cursor-pointer text-center"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={savingSettings}
                                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-glow hover:bg-blue-600 text-white text-xs font-semibold rounded-xl shadow-lg shadow-primary-glow/20 transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                    >
                                        <Save className="w-3.5 h-3.5" />
                                        {savingSettings ? 'Saving...' : 'Save Batch Settings'}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}
