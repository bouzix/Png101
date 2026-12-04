import { useEffect, useState } from 'react';
import { Head, usePage } from '@inertiajs/react';
import { toast } from 'sonner';
import AdminLayout from '../../../Layouts/AdminLayout';
import ConfirmDialog from '../../../components/admin/ConfirmDialog';
import ResponsiveTableWrapper from '../../../components/admin/ResponsiveTableWrapper';
import {
    Key,
    Plus,
    Eye,
    EyeOff,
    Copy,
    Check,
    Pencil,
    Trash2,
    CheckCircle2,
    Zap,
    Sparkles,
    Cpu,
    ShieldCheck,
    Sliders,
    Save,
    Lock,
    Users,
    UserCheck,
} from 'lucide-react';
import { StatCard } from '../../../components/ui/StatCard';

const MODEL_VERSIONS = [
    {
        version: '2.5',
        label: '2.5',
        pillClass: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
        selectedBtnClass: 'bg-blue-500/20 text-blue-400 border-blue-500 ring-1 ring-blue-500/40',
    },
    {
        version: '3.0',
        label: '3.0',
        pillClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
        selectedBtnClass: 'bg-purple-500/20 text-purple-400 border-purple-500 ring-1 ring-purple-500/40',
    },
    {
        version: '3.8',
        label: '3.8',
        pillClass: 'bg-red-500/15 text-red-400 border-red-500/30',
        selectedBtnClass: 'bg-red-500/20 text-red-400 border-red-500 ring-1 ring-red-500/40',
    },
];

function getVersionStyle(version) {
    return MODEL_VERSIONS.find((m) => m.version === version) || MODEL_VERSIONS[0];
}

export default function ApiKeysPage() {
    const { auth } = usePage().props;
    const isSuperAdmin = auth?.role === 'super_admin';

    const [apiKeys, setApiKeys] = useState([]);
    const [teamMembers, setTeamMembers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [visibleKeys, setVisibleKeys] = useState({});
    const [copiedId, setCopiedId] = useState(null);
    const [activatingId, setActivatingId] = useState(null);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingKey, setEditingKey] = useState(null);
    const [formData, setFormData] = useState({
        name: '',
        key: '',
        modelVersion: '2.5',
        isActive: false,
        visibility: 'all',
        allowedMemberIds: [],
    });
    const [saving, setSaving] = useState(false);

    const [batchSettings, setBatchSettings] = useState({
        rpmPerKey: 5,
        rpdPerKey: 20,
        mode: 'single',
        cooldownSeconds: 62,
    });
    const [loadingBatchSettings, setLoadingBatchSettings] = useState(true);
    const [savingBatchSettings, setSavingBatchSettings] = useState(false);

    const [confirmDialog, setConfirmDialog] = useState({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: () => {},
    });

    const fetchApiKeys = async () => {
        try {
            const res = await fetch('/api/admin/api-keys');
            if (res.ok) {
                const data = await res.json();
                setApiKeys(data);
            } else {
                toast.error('Failed to load API keys');
            }
        } catch (error) {
            console.error('Error fetching API keys:', error);
            toast.error('Failed to load API keys');
        } finally {
            setLoading(false);
        }
    };

    const fetchBatchSettings = async () => {
        try {
            const res = await fetch('/api/admin/settings');
            if (res.ok) {
                const data = await res.json();
                if (data?.batch_ai_settings) {
                    const parsed =
                        typeof data.batch_ai_settings === 'string'
                            ? JSON.parse(data.batch_ai_settings)
                            : data.batch_ai_settings;
                    if (parsed && typeof parsed === 'object') {
                        setBatchSettings((prev) => ({
                            rpmPerKey: Math.max(1, Number(parsed.rpmPerKey ?? prev.rpmPerKey) || 5),
                            rpdPerKey: Math.max(0, Number(parsed.rpdPerKey ?? prev.rpdPerKey) || 0),
                            mode:
                                parsed.mode === 'continuous'
                                    ? 'continuous'
                                    : parsed.mode === 'sequential'
                                    ? 'sequential'
                                    : 'single',
                            cooldownSeconds: Math.max(10, Number(parsed.cooldownSeconds ?? prev.cooldownSeconds) || 62),
                        }));
                    }
                }
            }
        } catch (error) {
            console.error('Error fetching batch AI settings:', error);
        } finally {
            setLoadingBatchSettings(false);
        }
    };

    useEffect(() => {
        fetchApiKeys();
        fetchBatchSettings();
        if (isSuperAdmin) {
            fetch('/api/admin/team')
                .then((res) => (res.ok ? res.json() : null))
                .then((data) => {
                    if (Array.isArray(data?.members)) {
                        setTeamMembers(data.members);
                    }
                })
                .catch(() => {});
        }
    }, [isSuperAdmin]);

    const handleSaveBatchSettings = async (e) => {
        e.preventDefault();
        setSavingBatchSettings(true);
        try {
            const payload = {
                rpmPerKey: Math.max(1, Number(batchSettings.rpmPerKey) || 5),
                rpdPerKey: Math.max(0, Number(batchSettings.rpdPerKey) || 0),
                mode:
                    batchSettings.mode === 'continuous'
                        ? 'continuous'
                        : batchSettings.mode === 'sequential'
                        ? 'sequential'
                        : 'single',
                cooldownSeconds: Math.max(10, Number(batchSettings.cooldownSeconds) || 62),
            };
            const res = await fetch('/api/admin/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    batch_ai_settings: JSON.stringify(payload),
                }),
            });
            if (res.ok) {
                setBatchSettings(payload);
                toast.success('Batch AI settings saved!');
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to save Batch AI settings');
            }
        } catch {
            toast.error('Failed to save Batch AI settings');
        } finally {
            setSavingBatchSettings(false);
        }
    };

    const toggleVisibility = (id) => {
        setVisibleKeys((prev) => ({
            ...prev,
            [id]: !prev[id],
        }));
    };

    const maskKey = (key) => {
        if (!key) return '';
        if (key.length <= 8) return '••••••••';
        return `${key.slice(0, 4)}••••••••${key.slice(-4)}`;
    };

    const handleCopy = (id, keyText) => {
        navigator.clipboard.writeText(keyText);
        setCopiedId(id);
        toast.success('API key copied to clipboard');
        setTimeout(() => setCopiedId(null), 2000);
    };

    const openAddModal = () => {
        setEditingKey(null);
        setFormData({
            name: '',
            key: '',
            modelVersion: '2.5',
            isActive: apiKeys.length === 0,
            visibility: 'all',
            allowedMemberIds: [],
        });
        setIsModalOpen(true);
    };

    const openEditModal = (item) => {
        setEditingKey(item);
        setFormData({
            name: item.name,
            key: item.key,
            modelVersion: item.modelVersion || '2.5',
            isActive: item.isActive,
            visibility: item.visibility || 'all',
            allowedMemberIds: Array.isArray(item.allowedMemberIds) ? item.allowedMemberIds.map(String) : [],
        });
        setIsModalOpen(true);
    };

    const handleSave = async (e) => {
        e.preventDefault();
        if (!formData.name.trim() || !formData.key.trim()) {
            toast.error('Please fill in all required fields');
            return;
        }

        setSaving(true);
        try {
            if (editingKey) {
                const res = await fetch(`/api/admin/api-keys/${editingKey.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(formData),
                });
                if (res.ok) {
                    toast.success('API key updated successfully');
                    setIsModalOpen(false);
                    fetchApiKeys();
                } else {
                    const data = await res.json();
                    toast.error(data.error || 'Failed to update API key');
                }
            } else {
                const res = await fetch('/api/admin/api-keys', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(formData),
                });
                if (res.ok) {
                    toast.success('API key created successfully');
                    setIsModalOpen(false);
                    fetchApiKeys();
                } else {
                    const data = await res.json();
                    toast.error(data.error || 'Failed to create API key');
                }
            }
        } catch (error) {
            console.error('Error saving API key:', error);
            toast.error('An error occurred while saving the API key');
        } finally {
            setSaving(false);
        }
    };

    const handleActivate = async (item) => {
        if (item.isActive) return;
        setActivatingId(item.id);
        try {
            const res = await fetch(`/api/admin/api-keys/${item.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ isActive: true }),
            });
            if (res.ok) {
                toast.success(`"${item.name}" is now the active API key`);
                fetchApiKeys();
            } else {
                toast.error('Failed to activate API key');
            }
        } catch (error) {
            console.error('Error activating API key:', error);
            toast.error('An error occurred while activating API key');
        } finally {
            setActivatingId(null);
        }
    };

    const handleDelete = (item) => {
        setConfirmDialog({
            isOpen: true,
            title: 'Delete API Key',
            message: `Are you sure you want to delete "${item.name}"?${
                item.isActive ? ' This key is currently active!' : ''
            } This action cannot be undone.`,
            onConfirm: async () => {
                try {
                    const res = await fetch(`/api/admin/api-keys/${item.id}`, {
                        method: 'DELETE',
                    });
                    if (res.ok) {
                        toast.success('API key deleted successfully');
                        fetchApiKeys();
                    } else {
                        toast.error('Failed to delete API key');
                    }
                } catch (error) {
                    console.error('Error deleting API key:', error);
                    toast.error('An error occurred while deleting API key');
                }
            },
        });
    };

    const activeKey = apiKeys.find((k) => k.isActive);
    const activeKeyCount = apiKeys.filter((k) => k.isActive).length;
    const standbyCount = apiKeys.length - activeKeyCount;

    return (
        <AdminLayout>
            <Head title="API Keys Vault - Png101 Admin" />
            <div className="space-y-6 pb-24">
                {/* Page Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                    <div>
                        <h1 className="text-xl sm:text-2xl xl:text-3xl font-bold text-foreground mb-1 flex items-center gap-2.5 sm:gap-3">
                            <Key className="w-6 h-6 sm:w-7 sm:h-7 text-primary-glow shrink-0" />
                            <span>API Keys Vault</span>
                        </h1>
                        <p className="hidden xl:block text-foreground/60 text-sm">
                            Manage Google Generative AI keys, toggle active credentials, and select supported Gemini model versions.
                        </p>
                    </div>

                    <div className="inline-flex items-center p-1 bg-card-header-bg border border-card-border rounded-xl self-start sm:self-auto">
                        <button
                            onClick={openAddModal}
                            className="h-8 inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 bg-primary-glow hover:bg-blue-600 text-white font-bold text-xs rounded-lg shadow-sm transition-all cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" />
                            <span className="sm:hidden">Add Key</span>
                            <span className="hidden sm:inline">Add New Key</span>
                        </button>
                    </div>
                </div>

                {/* Primary Stat Cards Grid (Desktop / Laptop >= 1280px only) */}
                <div className="hidden xl:grid xl:grid-cols-4 gap-6">
                    <StatCard
                        title="Active AI Engine"
                        value={activeKey ? activeKey.name : 'None Assigned'}
                        subtitle={
                            activeKey
                                ? `Gemini ${activeKey.modelVersion} active in production`
                                : 'Assign an active key for automated tagging'
                        }
                        icon={<Zap className="w-6 h-6" />}
                    />
                    <StatCard
                        title="Stored Keys"
                        value={apiKeys.length}
                        subtitle={`${activeKeyCount} active · ${standbyCount} standby failovers`}
                        icon={<Key className="w-6 h-6" />}
                    />
                    <StatCard
                        title="Model Support"
                        value="3 Profiles"
                        subtitle="Gemini 2.5, 3.0 & 3.8 selectable"
                        icon={<Sparkles className="w-6 h-6" />}
                    />
                    <StatCard
                        title="AI Engine Health"
                        value={activeKey ? 'Operational' : 'Action Required'}
                        subtitle={activeKey ? 'Ready for auto-tagging & metadata' : 'No active credentials'}
                        icon={<ShieldCheck className="w-6 h-6" />}
                    />
                </div>

                {/* Table Card */}
                <div className="bg-card-bg border border-card-border rounded-xl overflow-hidden">
                    <div className="p-6 border-b border-card-border flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-lg bg-primary-glow/10 text-primary-glow border border-primary-glow/20">
                                <Cpu className="w-5 h-5" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-foreground">Configured API Keys ({apiKeys.length})</h2>
                                <p className="text-xs text-foreground/60">
                                    Exact credentials utilized when analyzing PNG images and generating AI tags.
                                </p>
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div className="text-center py-16">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-glow mx-auto mb-3"></div>
                            <p className="text-foreground/60 text-sm">Loading API keys vault...</p>
                        </div>
                    ) : (
                        <ResponsiveTableWrapper scrollContainerClassName="max-h-[420px] overflow-y-auto">
                            <table className="w-full text-left">
                                <thead className="sticky top-0 z-10 bg-card-bg/95 backdrop-blur-md text-foreground/70 uppercase text-xs font-bold border-b border-card-border">
                                    <tr>
                                        <th className="px-6 py-4 whitespace-nowrap">Key Name &amp; Engine</th>
                                        <th className="px-6 py-4 whitespace-nowrap">Key Value</th>
                                        <th className="px-6 py-4 whitespace-nowrap">Added Date</th>
                                        <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-card-border">
                                    {apiKeys.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="px-6 py-16 text-center text-foreground/40">
                                                <div className="flex flex-col items-center justify-center gap-3 max-w-sm mx-auto">
                                                    <div className="p-3 rounded-2xl bg-card-bg border border-card-border">
                                                        <Key className="w-8 h-8 text-foreground/30" />
                                                    </div>
                                                    <p className="text-base font-bold text-foreground">No API keys added yet</p>
                                                    <p className="text-xs text-foreground/50 leading-relaxed">
                                                        Click &ldquo;Add New Key&rdquo; to store and activate your first Google Generative AI credentials.
                                                    </p>
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        apiKeys.map((item) => {
                                            const isVisible = Boolean(visibleKeys[item.id]);
                                            const isCopied = copiedId === item.id;
                                            const isActivating = activatingId === item.id;
                                            const versionStyle = getVersionStyle(item.modelVersion);

                                            return (
                                                <tr
                                                    key={item.id}
                                                    className={`hover:bg-white/[0.02] transition-colors ${
                                                        item.isActive ? 'bg-emerald-500/[0.04]' : ''
                                                    }`}
                                                >
                                                    <td className="px-6 py-4 font-medium text-foreground">
                                                        <div className="flex flex-wrap items-center gap-2.5">
                                                            <span className="font-bold text-sm text-foreground">
                                                                {item.name}
                                                            </span>

                                                            <span
                                                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border shadow-sm ${versionStyle.pillClass}`}
                                                                title={`Gemini ${versionStyle.label}`}
                                                            >
                                                                Gemini {versionStyle.label}
                                                            </span>

                                                            {item.isActive && (
                                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                                                    Active Engine
                                                                </span>
                                                            )}

                                                            {isSuperAdmin && (
                                                                item.visibility === 'admin_only' ? (
                                                                    <span
                                                                        title="Only you (Super Admin) can see and use this key"
                                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30"
                                                                    >
                                                                        <Lock className="w-3 h-3" />
                                                                        Only Me
                                                                    </span>
                                                                ) : item.visibility === 'specific' ? (
                                                                    <span
                                                                        title={`Shared with ${(item.allowedMemberIds || []).length} team member(s)`}
                                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30"
                                                                    >
                                                                        <UserCheck className="w-3 h-3" />
                                                                        {(item.allowedMemberIds || []).length} {(item.allowedMemberIds || []).length === 1 ? 'Member' : 'Members'}
                                                                    </span>
                                                                ) : (
                                                                    <span
                                                                        title="Visible and usable by all team members"
                                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-foreground/5 text-foreground/55 border border-card-border"
                                                                    >
                                                                        <Users className="w-3 h-3" />
                                                                        Everyone
                                                                    </span>
                                                                )
                                                            )}
                                                        </div>
                                                    </td>

                                                    <td className="px-6 py-4">
                                                        <div className="flex items-center gap-2">
                                                            <code className="font-mono text-xs px-3 py-1.5 rounded-lg bg-background border border-card-border text-foreground/80">
                                                                {isVisible ? item.key : maskKey(item.key)}
                                                            </code>
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleVisibility(item.id)}
                                                                className="p-1.5 text-foreground/50 hover:text-foreground hover:bg-background rounded-lg transition-colors cursor-pointer"
                                                                title={isVisible ? 'Hide Key' : 'Reveal Key'}
                                                            >
                                                                {isVisible ? (
                                                                    <EyeOff className="w-4 h-4" />
                                                                ) : (
                                                                    <Eye className="w-4 h-4" />
                                                                )}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopy(item.id, item.key)}
                                                                className="p-1.5 text-foreground/50 hover:text-foreground hover:bg-background rounded-lg transition-colors cursor-pointer"
                                                                title="Copy Key"
                                                            >
                                                                {isCopied ? (
                                                                    <Check className="w-4 h-4 text-emerald-400" />
                                                                ) : (
                                                                    <Copy className="w-4 h-4" />
                                                                )}
                                                            </button>
                                                        </div>
                                                    </td>

                                                    <td className="px-6 py-4 text-xs text-foreground/60">
                                                        {new Date(item.createdAt).toLocaleDateString(undefined, {
                                                            year: 'numeric',
                                                            month: 'short',
                                                            day: 'numeric',
                                                        })}
                                                    </td>

                                                    <td className="px-6 py-4">
                                                        <div className="flex items-center justify-end gap-2">
                                                            {item.isActive ? (
                                                                <button
                                                                    type="button"
                                                                    disabled
                                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 cursor-default"
                                                                >
                                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                                    In Production
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleActivate(item)}
                                                                    disabled={isActivating}
                                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary-glow/10 text-primary-glow hover:bg-primary-glow hover:text-white border border-primary-glow/30 transition-all cursor-pointer hover:-translate-y-0.5 disabled:opacity-50"
                                                                    title="Activate this API key"
                                                                >
                                                                    <Zap className="w-3.5 h-3.5" />
                                                                    {isActivating ? 'Activating...' : 'Activate'}
                                                                </button>
                                                            )}

                                                            <button
                                                                type="button"
                                                                onClick={() => openEditModal(item)}
                                                                className="p-2 text-foreground/60 hover:text-blue-400 hover:bg-blue-400/10 rounded-xl transition-all cursor-pointer"
                                                                title="Edit Key"
                                                            >
                                                                <Pencil className="w-4 h-4" />
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={() => handleDelete(item)}
                                                                className="p-2 text-foreground/60 hover:text-red-400 hover:bg-red-400/10 rounded-xl transition-all cursor-pointer"
                                                                title="Delete Key"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </ResponsiveTableWrapper>
                    )}
                </div>

                {/* Batch AI Metadata Processing Settings Card */}
                <div className="bg-card-bg border border-card-border rounded-2xl overflow-hidden mt-6">
                    <div className="px-6 py-4 border-b border-card-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                                <Sliders className="w-4 h-4" />
                            </div>
                            <div>
                                <h3 className="text-base font-bold text-foreground">Batch AI Metadata Settings</h3>
                                <p className="text-xs text-foreground/55">
                                    Configure multi-key rotation limits for the Batch AI page (free tier or paid keys).
                                </p>
                            </div>
                        </div>
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-300 text-xs font-semibold">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                                {apiKeys.length} {apiKeys.length === 1 ? 'key' : 'keys'} × {batchSettings.rpmPerKey} RPM ={' '}
                                <strong>{apiKeys.length * (Number(batchSettings.rpmPerKey) || 0)}</strong> images/wave
                            </span>
                        </div>
                    </div>

                    {loadingBatchSettings ? (
                        <div className="p-6 text-xs text-foreground/50">Loading batch settings...</div>
                    ) : (
                        <form onSubmit={handleSaveBatchSettings} className="p-6 space-y-5">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                        Requests / Min / Key (RPM)
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        max="1000"
                                        value={batchSettings.rpmPerKey}
                                        onChange={(e) =>
                                            setBatchSettings((prev) => ({
                                                ...prev,
                                                rpmPerKey: Math.max(1, parseInt(e.target.value, 10) || 1),
                                            }))
                                        }
                                        className="w-full bg-background border border-card-border text-foreground px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                                    />
                                    <p className="text-[11px] text-foreground/50 mt-1">
                                        Free tier Gemini is 5 RPM per key.
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                        Daily Limit / Key (RPD)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="100000"
                                        value={batchSettings.rpdPerKey}
                                        onChange={(e) =>
                                            setBatchSettings((prev) => ({
                                                ...prev,
                                                rpdPerKey: Math.max(0, parseInt(e.target.value, 10) || 0),
                                            }))
                                        }
                                        className="w-full bg-background border border-card-border text-foreground px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                                    />
                                    <p className="text-[11px] text-foreground/50 mt-1">
                                        Free tier is 20/day. Set 0 for unlimited (paid).
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                        Wave Cooldown (Seconds)
                                    </label>
                                    <input
                                        type="number"
                                        min="10"
                                        max="300"
                                        value={batchSettings.cooldownSeconds}
                                        onChange={(e) =>
                                            setBatchSettings((prev) => ({
                                                ...prev,
                                                cooldownSeconds: Math.max(10, parseInt(e.target.value, 10) || 62),
                                            }))
                                        }
                                        className="w-full bg-background border border-card-border text-foreground px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                                    />
                                    <p className="text-[11px] text-foreground/50 mt-1">
                                        Pause between waves in Continuous mode (default 62s).
                                    </p>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                    Batch Execution Mode
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setBatchSettings((prev) => ({ ...prev, mode: 'single' }))}
                                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                                            batchSettings.mode === 'single'
                                                ? 'bg-primary-glow/10 border-primary-glow text-foreground ring-1 ring-primary-glow/30'
                                                : 'bg-background border-card-border text-foreground/70 hover:bg-white/5'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold">Single Burst (Auto-Stop)</span>
                                            {batchSettings.mode === 'single' && (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary-glow/20 text-primary-glow">
                                                    Active
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-foreground/55 mt-1">
                                            Processes up to {apiKeys.length * (Number(batchSettings.rpmPerKey) || 0)} images (1 wave across all keys) then stops automatically.
                                        </p>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setBatchSettings((prev) => ({ ...prev, mode: 'continuous' }))}
                                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                                            batchSettings.mode === 'continuous'
                                                ? 'bg-purple-500/10 border-purple-500 text-foreground ring-1 ring-purple-500/30'
                                                : 'bg-background border-card-border text-foreground/70 hover:bg-white/5'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold">Continuous Paced Mode</span>
                                            {batchSettings.mode === 'continuous' && (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300">
                                                    Active
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-foreground/55 mt-1">
                                            Runs wave after wave with a {batchSettings.cooldownSeconds}s cooldown until finished, stopped, or daily limits are reached.
                                        </p>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setBatchSettings((prev) => ({ ...prev, mode: 'sequential' }))}
                                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                                            batchSettings.mode === 'sequential'
                                                ? 'bg-emerald-500/10 border-emerald-500 text-foreground ring-1 ring-emerald-500/30'
                                                : 'bg-background border-card-border text-foreground/70 hover:bg-white/5'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold">Sequential (1-by-1)</span>
                                            {batchSettings.mode === 'sequential' && (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                                                    Active
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-foreground/55 mt-1">
                                            Sends 1 image at a time on one key; when it hits its daily limit (20/day), automatically moves to the next key.
                                        </p>
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-card-border">
                                <p className="text-xs text-foreground/60">
                                    Daily pool capacity:{' '}
                                    <strong className="text-foreground">
                                        {Number(batchSettings.rpdPerKey) === 0
                                            ? 'Unlimited'
                                            : `${apiKeys.length * Number(batchSettings.rpdPerKey)} images/day`}
                                    </strong>
                                    {' · '}Generated metadata saves automatically while keeping items as drafts.
                                </p>
                                <button
                                    type="submit"
                                    disabled={savingBatchSettings}
                                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-glow hover:bg-blue-600 text-white text-xs font-semibold rounded-xl shadow-lg shadow-primary-glow/20 transition-all disabled:opacity-50 cursor-pointer"
                                >
                                    <Save className="w-3.5 h-3.5" />
                                    {savingBatchSettings ? 'Saving...' : 'Save Batch Settings'}
                                </button>
                            </div>
                        </form>
                    )}
                </div>

                {/* Add / Edit Modal */}
                {isModalOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
                        <div className="bg-card-bg border border-card-border rounded-2xl shadow-2xl w-full max-w-lg p-6 relative animate-in zoom-in-95 duration-200">
                            <div className="flex items-center justify-between pb-4 border-b border-card-border mb-5">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-2 rounded-lg bg-primary-glow/10 text-primary-glow">
                                        <Key className="w-4 h-4" />
                                    </div>
                                    <h2 className="text-lg font-bold text-foreground">
                                        {editingKey ? 'Edit API Key' : 'Add New API Key'}
                                    </h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="text-foreground/40 hover:text-foreground transition-colors p-1 rounded-lg hover:bg-background cursor-pointer"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>

                            <form onSubmit={handleSave} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                        Key Name / Friendly Label *
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        required
                                        className="w-full bg-background border border-card-border text-foreground px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-primary-glow focus:ring-1 focus:ring-primary-glow/30 transition-all"
                                        placeholder="e.g. Production Gemini Key"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                        API Key Value *
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.key}
                                        onChange={(e) => setFormData({ ...formData, key: e.target.value })}
                                        required
                                        className="w-full bg-background border border-card-border text-foreground px-4 py-2.5 rounded-xl font-mono text-sm focus:outline-none focus:border-primary-glow focus:ring-1 focus:ring-primary-glow/30 transition-all"
                                        placeholder="AIzaSy..."
                                    />
                                </div>

                                {/* Model Version Selector */}
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                                        Select Model Version
                                    </label>
                                    <div className="grid grid-cols-3 gap-2.5">
                                        {MODEL_VERSIONS.map((item) => {
                                            const isSelected = formData.modelVersion === item.version;
                                            return (
                                                <button
                                                    key={item.version}
                                                    type="button"
                                                    onClick={() =>
                                                        setFormData({ ...formData, modelVersion: item.version })
                                                    }
                                                    className={`py-2 px-3 rounded-xl border font-bold text-xs flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                                                        isSelected
                                                            ? item.selectedBtnClass
                                                            : 'bg-background border-card-border text-foreground/60 hover:text-foreground hover:bg-white/5'
                                                    }`}
                                                >
                                                    <span
                                                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${item.pillClass}`}
                                                    >
                                                        {item.label}
                                                    </span>
                                                    <span className="text-[11px]">Gemini {item.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Access & Visibility (Super Admin Only) */}
                                {isSuperAdmin && (
                                    <div className="space-y-2.5 pt-1">
                                        <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider">
                                            Access &amp; Visibility
                                        </label>
                                        <div className="grid grid-cols-3 gap-2">
                                            {[
                                                { value: 'all', label: 'Everyone', Icon: Users },
                                                { value: 'admin_only', label: 'Only Me', Icon: Lock },
                                                { value: 'specific', label: 'Specific', Icon: UserCheck },
                                            ].map(({ value, label, Icon }) => {
                                                const active = (formData.visibility || 'all') === value;
                                                return (
                                                    <button
                                                        key={value}
                                                        type="button"
                                                        onClick={() =>
                                                            setFormData({
                                                                ...formData,
                                                                visibility: value,
                                                                allowedMemberIds: value === 'specific' ? formData.allowedMemberIds : [],
                                                            })
                                                        }
                                                        className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                                            active
                                                                ? 'bg-primary-glow/15 text-primary-glow border-primary-glow ring-1 ring-primary-glow/30'
                                                                : 'bg-background border-card-border text-foreground/60 hover:text-foreground hover:bg-white/5'
                                                        }`}
                                                    >
                                                        <Icon className="w-3.5 h-3.5 shrink-0" />
                                                        <span>{label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {formData.visibility === 'specific' && (
                                            <div className="rounded-xl border border-card-border bg-background/60 p-3 space-y-2 max-h-40 overflow-y-auto">
                                                {teamMembers.length === 0 ? (
                                                    <p className="text-xs text-foreground/45 text-center py-2">
                                                        No team members found yet.
                                                    </p>
                                                ) : (
                                                    teamMembers.map((member) => {
                                                        const mid = String(member.id);
                                                        const checked = (formData.allowedMemberIds || []).includes(mid);
                                                        return (
                                                            <label
                                                                key={mid}
                                                                className="flex items-center justify-between gap-2 text-xs text-foreground/80 cursor-pointer py-1 px-1.5 rounded-lg hover:bg-foreground/5"
                                                            >
                                                                <span className="flex items-center gap-2.5 min-w-0">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={checked}
                                                                        onChange={(e) => {
                                                                            const prev = formData.allowedMemberIds || [];
                                                                            const next = e.target.checked
                                                                                ? [...prev, mid]
                                                                                : prev.filter((id) => id !== mid);
                                                                            setFormData({ ...formData, allowedMemberIds: next });
                                                                        }}
                                                                        className="w-3.5 h-3.5 rounded accent-blue-500 cursor-pointer"
                                                                    />
                                                                    <span className="truncate font-medium">
                                                                        {member.name || member.username}
                                                                    </span>
                                                                </span>
                                                                <span className="text-[11px] text-foreground/45 truncate">
                                                                    {member.email || member.role?.name || ''}
                                                                </span>
                                                            </label>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="pt-2">
                                    <label className="inline-flex items-center gap-3 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={formData.isActive}
                                            onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                                            className="w-4 h-4 text-primary-glow bg-background border-card-border rounded accent-blue-500 cursor-pointer"
                                        />
                                        <span className="text-xs font-medium text-foreground/80">
                                            Set as currently active production key
                                        </span>
                                    </label>
                                </div>

                                <div className="flex gap-3 pt-4 border-t border-card-border">
                                    <button
                                        type="button"
                                        onClick={() => setIsModalOpen(false)}
                                        className="flex-1 py-2.5 px-4 bg-background hover:bg-white/5 text-foreground/70 font-semibold text-xs rounded-xl border border-card-border transition-colors cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={saving}
                                        className="flex-1 py-2.5 px-4 bg-primary-glow hover:bg-blue-600 text-white font-semibold text-xs rounded-xl transition-all shadow-lg shadow-primary-glow/20 disabled:opacity-50 cursor-pointer"
                                    >
                                        {saving ? 'Saving...' : 'Save API Key'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Delete Confirmation Dialog */}
                <ConfirmDialog
                    isOpen={confirmDialog.isOpen}
                    onClose={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}
                    onConfirm={confirmDialog.onConfirm}
                    title={confirmDialog.title}
                    message={confirmDialog.message}
                    confirmText="Yes, Delete"
                    cancelText="Cancel"
                    type="danger"
                />
            </div>
        </AdminLayout>
    );
}
