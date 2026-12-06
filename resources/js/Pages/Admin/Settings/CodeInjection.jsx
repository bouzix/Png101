import { useEffect, useState, useRef } from 'react';
import { Head } from '@inertiajs/react';
import { toast } from 'sonner';
import { Code2, Save, FileCode, Terminal, Sparkles, Info, MessageSquarePlus } from 'lucide-react';
import AdminLayout from '../../../Layouts/AdminLayout';
import { StatCard } from '../../../components/ui/StatCard';

function InfoTooltip({ text }) {
    const [open, setOpen] = useState(false);
    const [mobileTop, setMobileTop] = useState(null);
    const ref = useRef(null);

    const updatePosition = () => {
        if (ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setMobileTop(Math.round(rect.bottom + 8));
        }
    };

    useEffect(() => {
        if (!open) return;
        updatePosition();
        const onDocClick = (e) => {
            if (ref.current && !ref.current.contains(e.target)) {
                setOpen(false);
            }
        };
        const onKey = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
        window.addEventListener('resize', updatePosition);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('scroll', updatePosition, true);
            window.removeEventListener('resize', updatePosition);
        };
    }, [open]);

    return (
        <span
            ref={ref}
            className="relative inline-flex items-center"
            onMouseEnter={() => {
                updatePosition();
                setOpen(true);
            }}
            onMouseLeave={() => setOpen(false)}
        >
            <button
                type="button"
                onClick={() => {
                    updatePosition();
                    setOpen((prev) => !prev);
                }}
                aria-label="More information"
                aria-expanded={open}
                className="p-1 rounded-full text-foreground/45 hover:text-primary-glow hover:bg-primary-glow/10 transition-colors cursor-pointer"
            >
                <Info className="w-4 h-4" />
            </button>
            {open && (
                <>
                    {/* Mobile viewport-clamped tooltip */}
                    <div
                        role="tooltip"
                        style={mobileTop !== null ? { top: `${mobileTop}px` } : undefined}
                        className="sm:hidden fixed left-4 right-4 p-3 rounded-xl bg-slate-900 text-slate-100 text-xs leading-relaxed shadow-2xl border border-white/15 z-50"
                    >
                        {text}
                    </div>
                    {/* Tablet / Desktop anchored tooltip */}
                    <div
                        role="tooltip"
                        className="hidden sm:block absolute left-0 top-full mt-2 w-80 p-3 rounded-xl bg-slate-900 text-slate-100 text-xs leading-relaxed shadow-2xl border border-white/15 z-40"
                    >
                        {text}
                    </div>
                </>
            )}
        </span>
    );
}

export default function CodeInjectionPage() {
    const [formData, setFormData] = useState({
        headCode: '',
        bodyCode: '',
        footerCode: '',
    });
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const textareaRefs = useRef({ headCode: null, bodyCode: null, footerCode: null });

    const insertCommentTemplate = (field) => {
        setFormData((prev) => {
            const current = prev[field] || '';
            const needsNewline = current.length > 0 && !current.endsWith('\n');
            const prefix = needsNewline ? '\n' : '';
            const comment = '<!-- Comment -->';
            const nextValue = `${current}${prefix}${comment}\n`;

            requestAnimationFrame(() => {
                const el = textareaRefs.current[field];
                if (el) {
                    el.focus();
                    const start = current.length + prefix.length + 5; // right after "<!-- "
                    el.setSelectionRange(start, start + 7); // select "Comment"
                    el.scrollTop = el.scrollHeight;
                }
            });

            return { ...prev, [field]: nextValue };
        });
    };

    useEffect(() => {
        fetch('/api/admin/code-injection')
            .then((res) => res.json())
            .then((data) => {
                setFormData({
                    headCode: data.headCode || '',
                    bodyCode: data.bodyCode || '',
                    footerCode: data.footerCode || '',
                });
                setLoading(false);
            })
            .catch((err) => {
                console.error('Error loading code injection settings:', err);
                toast.error('Failed to load code injection settings');
                setLoading(false);
            });
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);

        try {
            const res = await fetch('/api/admin/code-injection', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData),
            });

            if (res.ok) {
                toast.success('Code injection settings saved successfully');
            } else {
                toast.error('Failed to save code injection settings');
            }
        } catch (error) {
            console.error('Error saving code injection settings:', error);
            toast.error('An error occurred while saving');
        } finally {
            setSaving(false);
        }
    };

    const activeHooksCount =
        (formData.headCode.trim() ? 1 : 0) +
        (formData.bodyCode.trim() ? 1 : 0) +
        (formData.footerCode.trim() ? 1 : 0);

    return (
        <AdminLayout>
            <Head title="Code Injection - Png101 Admin" />
            {loading ? (
                <div className="py-16 text-center space-y-4">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-glow mx-auto"></div>
                    <p className="text-foreground/60 text-sm">Loading code injection configurations...</p>
                </div>
            ) : (
                <div className="space-y-6 pb-24">
                    {/* Page Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                        <div>
                            <h1 className="text-xl sm:text-2xl xl:text-3xl font-bold text-foreground mb-1 flex items-center gap-2.5 sm:gap-3">
                                <Code2 className="w-6 h-6 sm:w-7 sm:h-7 text-primary-glow shrink-0" />
                                <span>Code &amp; Script Injection</span>
                            </h1>
                            <p className="hidden xl:block text-foreground/60 text-sm">
                                Embed custom HTML, tracking pixels, CSS overrides, or verification meta tags across your site without code deployments.
                            </p>
                        </div>
                    </div>

                    {/* Primary Stat Cards Grid (Desktop / Laptop >= 1280px only) */}
                    <div className="hidden xl:grid xl:grid-cols-4 gap-6">
                        <StatCard
                            title="<head> Injection"
                            value={formData.headCode.trim() ? 'Active' : 'Unset'}
                            subtitle={
                                formData.headCode.trim()
                                    ? `${formData.headCode.length.toLocaleString()} characters embedded`
                                    : 'Analytics & meta tags'
                            }
                            icon={<Code2 className="w-6 h-6" />}
                        />
                        <StatCard
                            title="<body> Top Injection"
                            value={formData.bodyCode.trim() ? 'Active' : 'Unset'}
                            subtitle={
                                formData.bodyCode.trim()
                                    ? `${formData.bodyCode.length.toLocaleString()} characters embedded`
                                    : 'GTM noscript or top bars'
                            }
                            icon={<FileCode className="w-6 h-6" />}
                        />
                        <StatCard
                            title="</body> Footer Scripts"
                            value={formData.footerCode.trim() ? 'Active' : 'Unset'}
                            subtitle={
                                formData.footerCode.trim()
                                    ? `${formData.footerCode.length.toLocaleString()} characters embedded`
                                    : 'Chat widgets & async tags'
                            }
                            icon={<Terminal className="w-6 h-6" />}
                        />
                        <StatCard
                            title="Total Script Hooks"
                            value={`${activeHooksCount} of 3`}
                            subtitle={activeHooksCount > 0 ? 'Live across all visitor pages' : 'No custom scripts injected'}
                            icon={<Sparkles className="w-6 h-6" />}
                        />
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-6">
                        {/* Head Code Card */}
                        <div className="bg-card-bg border border-card-border rounded-xl overflow-visible">
                            <div className="p-6 border-b border-card-border flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2.5">
                                    <Code2 className="w-5 h-5 text-primary-glow shrink-0" />
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-lg font-bold text-foreground">Head Injection</h2>
                                        <InfoTooltip text="Injected inside the HTML <head> element. Ideal for Google Analytics (GA4), Search Console verification meta tags, custom web fonts, and preconnect tags." />
                                    </div>
                                </div>

                                <span className="text-[11px] font-mono text-foreground/45 shrink-0 hidden sm:inline-block">
                                    {formData.headCode.length} chars
                                </span>
                            </div>

                            <div className="p-6">
                                <div className="relative">
                                    <code className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 text-xs font-mono px-2.5 py-0.5 rounded-md bg-card-bg border border-card-border text-primary-glow font-bold shadow-sm">
                                        &lt;head&gt;
                                    </code>
                                    <textarea
                                        ref={(el) => { textareaRefs.current.headCode = el; }}
                                        rows={6}
                                        value={formData.headCode}
                                        onChange={(e) => setFormData({ ...formData, headCode: e.target.value })}
                                        spellCheck={false}
                                        placeholder='<!-- e.g. <meta name="google-site-verification" content="..." /> or <script async src="https://www.googletagmanager.com/gtag/js?id=G-..."></script> -->'
                                        className="w-full px-4 py-3 pb-10 bg-background border border-card-border rounded-xl text-foreground font-mono text-xs sm:text-sm focus:outline-none focus:border-primary-glow focus:ring-1 focus:ring-primary-glow/30 transition-all resize-y leading-relaxed"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => insertCommentTemplate('headCode')}
                                        title="Insert HTML comment template"
                                        aria-label="Insert HTML comment template into Head Injection"
                                        className="absolute bottom-3 right-3 p-1.5 rounded-lg bg-card-bg/90 border border-card-border text-foreground/55 hover:text-primary-glow hover:border-primary-glow/40 transition-colors shadow-sm cursor-pointer"
                                    >
                                        <MessageSquarePlus className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Body Code Card */}
                        <div className="bg-card-bg border border-card-border rounded-xl overflow-visible">
                            <div className="p-6 border-b border-card-border flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2.5">
                                    <FileCode className="w-5 h-5 text-blue-400 shrink-0" />
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-lg font-bold text-foreground">Body Start Injection</h2>
                                        <InfoTooltip text="Injected right after the opening <body> tag. Useful for Google Tag Manager <noscript> iframes or top-of-page notifications." />
                                    </div>
                                </div>

                                <span className="text-[11px] font-mono text-foreground/45 shrink-0 hidden sm:inline-block">
                                    {formData.bodyCode.length} chars
                                </span>
                            </div>

                            <div className="p-6">
                                <div className="relative">
                                    <code className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 text-xs font-mono px-2.5 py-0.5 rounded-md bg-card-bg border border-card-border text-blue-400 font-bold shadow-sm">
                                        &lt;body&gt;
                                    </code>
                                    <textarea
                                        ref={(el) => { textareaRefs.current.bodyCode = el; }}
                                        rows={6}
                                        value={formData.bodyCode}
                                        onChange={(e) => setFormData({ ...formData, bodyCode: e.target.value })}
                                        spellCheck={false}
                                        placeholder="<!-- Code injected immediately following the opening <body> tag -->"
                                        className="w-full px-4 py-3 pb-10 bg-background border border-card-border rounded-xl text-foreground font-mono text-xs sm:text-sm focus:outline-none focus:border-primary-glow focus:ring-1 focus:ring-primary-glow/30 transition-all resize-y leading-relaxed"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => insertCommentTemplate('bodyCode')}
                                        title="Insert HTML comment template"
                                        aria-label="Insert HTML comment template into Body Start Injection"
                                        className="absolute bottom-3 right-3 p-1.5 rounded-lg bg-card-bg/90 border border-card-border text-foreground/55 hover:text-primary-glow hover:border-primary-glow/40 transition-colors shadow-sm cursor-pointer"
                                    >
                                        <MessageSquarePlus className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Footer Code Card */}
                        <div className="bg-card-bg border border-card-border rounded-xl overflow-visible">
                            <div className="p-6 border-b border-card-border flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2.5">
                                    <Terminal className="w-5 h-5 text-purple-400 shrink-0" />
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-lg font-bold text-foreground">Footer Script Injection</h2>
                                        <InfoTooltip text="Injected right before the closing </body> tag. Ideal for customer chat widgets, heatmaps, remarketing pixels, and deferred JavaScript." />
                                    </div>
                                </div>

                                <span className="text-[11px] font-mono text-foreground/45 shrink-0 hidden sm:inline-block">
                                    {formData.footerCode.length} chars
                                </span>
                            </div>

                            <div className="p-6">
                                <div className="relative">
                                    <code className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 text-xs font-mono px-2.5 py-0.5 rounded-md bg-card-bg border border-card-border text-purple-400 font-bold shadow-sm">
                                        &lt;/body&gt;
                                    </code>
                                    <textarea
                                        ref={(el) => { textareaRefs.current.footerCode = el; }}
                                        rows={6}
                                        value={formData.footerCode}
                                        onChange={(e) => setFormData({ ...formData, footerCode: e.target.value })}
                                        spellCheck={false}
                                        placeholder="<!-- Code injected immediately preceding the closing </body> tag -->"
                                        className="w-full px-4 py-3 pb-10 bg-background border border-card-border rounded-xl text-foreground font-mono text-xs sm:text-sm focus:outline-none focus:border-primary-glow focus:ring-1 focus:ring-primary-glow/30 transition-all resize-y leading-relaxed"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => insertCommentTemplate('footerCode')}
                                        title="Insert HTML comment template"
                                        aria-label="Insert HTML comment template into Footer Script Injection"
                                        className="absolute bottom-3 right-3 p-1.5 rounded-lg bg-card-bg/90 border border-card-border text-foreground/55 hover:text-primary-glow hover:border-primary-glow/40 transition-colors shadow-sm cursor-pointer"
                                    >
                                        <MessageSquarePlus className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Save Bar */}
                        <div className="sticky -bottom-4 sm:bottom-4 z-30 flex items-center justify-between gap-3 p-4 rounded-xl bg-card-bg/95 backdrop-blur-md border border-card-border shadow-xl">
                            <p className="text-[11px] lg:text-xs text-foreground/50">
                                <span className="lg:hidden">Scripts apply immediately.</span>
                                <span className="hidden lg:inline">
                                    Injected scripts take effect on all public website pages immediately upon saving.
                                </span>
                            </p>
                            <div className="inline-flex items-center p-1 bg-card-header-bg border border-card-border rounded-xl shrink-0">
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="h-8 inline-flex items-center gap-2 px-4 bg-primary-glow hover:bg-blue-600 text-white font-bold text-xs rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-50"
                                >
                                    <Save className="w-3.5 h-3.5" />
                                    <span>
                                        {saving ? (
                                            'Saving...'
                                        ) : (
                                            <>
                                                Save<span className="hidden sm:inline"> Script Settings</span>
                                            </>
                                        )}
                                    </span>
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </AdminLayout>
    );
}
