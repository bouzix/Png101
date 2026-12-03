import React, { useEffect, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Users, Mail, Lock, Eye, EyeOff, ArrowRight, Fingerprint, ArrowLeft } from 'lucide-react';
import CaptchaWidget from '@/components/CaptchaWidget';
import TwoFactorChallengeCard from '@/components/TwoFactorChallengeCard';
import { isPasskeySupported, loginWithPasskey } from '@/lib/passkey';

export default function TeamLogin({ captcha }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [passkeyLoading, setPasskeyLoading] = useState(false);
    const [twoFactorState, setTwoFactorState] = useState(null);
    const [forgotMode, setForgotMode] = useState(false);
    const [forgotEmail, setForgotEmail] = useState('');
    const [forgotSent, setForgotSent] = useState('');
    const [forgotLoading, setForgotLoading] = useState(false);
    const [captchaConfig, setCaptchaConfig] = useState(captcha || null);
    const [captchaData, setCaptchaData] = useState({
        token: '',
        challengeToken: captcha?.challenge?.token || '',
    });
    const [captchaResetKey, setCaptchaResetKey] = useState(0);

    const requiresCaptcha = Boolean(captchaConfig?.provider && captchaConfig.provider !== 'none');

    // Refresh captcha on pageshow (bfcache back navigation) so solved/expired nonces are never reused
    useEffect(() => {
        const refreshConfig = async () => {
            try {
                const res = await fetch(`/api/captcha/config?context=team_login&_t=${Date.now()}`, { cache: 'no-store' });
                const cfg = await res.json();
                if (cfg?.provider) {
                    setCaptchaConfig(cfg);
                    setCaptchaData({ token: '', challengeToken: cfg?.challenge?.token || '' });
                    setCaptchaResetKey((k) => k + 1);
                }
            } catch {
                // Keep initial SSR config
            }
        };

        const handlePageShow = (e) => {
            if (e.persisted) refreshConfig();
        };
        window.addEventListener('pageshow', handlePageShow);
        return () => window.removeEventListener('pageshow', handlePageShow);
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (requiresCaptcha && !captchaData.token) {
            setError('Please complete the security captcha first.');
            return;
        }

        setLoading(true);

        try {
            const res = await fetch('/api/team/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email,
                    password,
                    captchaToken: captchaData.token,
                    captchaChallenge: captchaData.challengeToken || captchaConfig?.challenge?.token || '',
                }),
            });

            const data = await res.json().catch(() => ({}));

            if (res.ok && data?.requiresTwoFactor) {
                setTwoFactorState({
                    challengeToken: data.challengeToken,
                    methods: data.methods || ['totp'],
                    maskedEmail: data.maskedEmail || '',
                });
            } else if (res.ok && data.success) {
                router.visit(data.redirectTo || '/admin/dashboard');
            } else {
                setError(data?.error || data?.message || 'Invalid email or password.');
                if (data?.freshChallenge) {
                    setCaptchaConfig((prev) => ({ ...(prev || {}), challenge: data.freshChallenge }));
                    setCaptchaData({ token: '', challengeToken: data.freshChallenge.token });
                } else {
                    setCaptchaData((prev) => ({ ...prev, token: '' }));
                }
                setCaptchaResetKey((k) => k + 1);
            }
        } catch {
            setError('Failed to connect to server. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handlePasskeyLogin = async () => {
        setError('');
        setPasskeyLoading(true);
        try {
            const res = await loginWithPasskey('team', email);
            router.visit(res.redirectTo || '/admin/dashboard');
        } catch (err) {
            setError(err?.message || 'Passkey sign-in failed.');
        } finally {
            setPasskeyLoading(false);
        }
    };

    const handleForgotSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setForgotSent('');
        setForgotLoading(true);
        try {
            const res = await fetch('/api/team/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: forgotEmail }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
                setForgotSent(data.message || 'If an active team account exists for that email, a reset link has been sent.');
            } else {
                setError(data?.error || 'Could not send reset link.');
            }
        } catch {
            setError('Failed to connect to server. Please try again.');
        } finally {
            setForgotLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
            <Head title="Team Portal Login" />
            <div className="w-full max-w-md bg-card-bg border border-card-border rounded-2xl shadow-2xl overflow-hidden">
                <div className="p-8 border-b border-card-border text-center bg-gradient-to-b from-primary-glow/10 to-transparent">
                    <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-primary-glow/15 border border-primary-glow/30 flex items-center justify-center text-primary-glow shadow-[0_0_20px_rgba(59,130,246,0.25)]">
                        <Users className="w-7 h-7" />
                    </div>
                    <h1 className="text-2xl font-bold text-foreground">Team Portal Login</h1>
                    <p className="text-sm text-foreground/60 mt-1">
                        Sign in with the email and password sent to your inbox
                    </p>
                </div>

                {twoFactorState ? (
                    <div className="p-8">
                        <TwoFactorChallengeCard
                            challengeToken={twoFactorState.challengeToken}
                            methods={twoFactorState.methods}
                            maskedEmail={twoFactorState.maskedEmail}
                            onSuccess={(url) => router.visit(url)}
                            onBack={() => setTwoFactorState(null)}
                        />
                    </div>
                ) : forgotMode ? (
                    <form onSubmit={handleForgotSubmit} className="p-8 space-y-5">
                        {error && (
                            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium text-center">
                                {error}
                            </div>
                        )}
                        {forgotSent && (
                            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium text-center">
                                {forgotSent}
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-2">
                                Team Email Address
                            </label>
                            <div className="relative">
                                <Mail className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="email"
                                    required
                                    value={forgotEmail}
                                    onChange={(e) => setForgotEmail(e.target.value)}
                                    placeholder="you@example.com"
                                    className="w-full bg-background border border-card-border text-foreground pl-10 pr-4 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow transition-colors"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={forgotLoading}
                            className="w-full bg-primary-glow hover:bg-primary-glow/90 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-primary-glow/20 cursor-pointer disabled:opacity-50"
                        >
                            {forgotLoading ? 'Sending Reset Link...' : 'Send Password Reset Link'}
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setForgotMode(false);
                                setError('');
                                setForgotSent('');
                            }}
                            className="w-full py-2 text-xs font-semibold text-foreground/60 hover:text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back to Sign In</span>
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handleSubmit} className="p-8 space-y-5">
                        {error && (
                            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium text-center">
                                {error}
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-2">
                                Email Address
                            </label>
                            <div className="relative">
                                <Mail className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="you@example.com"
                                    className="w-full bg-background border border-card-border text-foreground pl-10 pr-4 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow transition-colors"
                                />
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70">
                                    Password
                                </label>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setForgotEmail(email);
                                        setError('');
                                        setForgotSent('');
                                        setForgotMode(true);
                                    }}
                                    className="text-xs font-semibold text-primary-glow hover:underline cursor-pointer"
                                >
                                    Forgot password?
                                </button>
                            </div>
                            <div className="relative">
                                <Lock className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Enter your team password"
                                    className="w-full bg-background border border-card-border text-foreground pl-10 pr-10 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow transition-colors"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground/40 hover:text-foreground cursor-pointer"
                                >
                                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        {requiresCaptcha && (
                            <div>
                                <CaptchaWidget
                                    config={captchaConfig}
                                    context="team_login"
                                    resetKey={captchaResetKey}
                                    onChange={(val) => setCaptchaData(val)}
                                    onChallengeChange={(fresh) =>
                                        setCaptchaConfig((prev) => ({ ...(prev || {}), challenge: fresh }))
                                    }
                                />
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={loading || passkeyLoading}
                            className="w-full bg-primary-glow hover:bg-primary-glow/90 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-primary-glow/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                            <span>{loading ? 'Signing in...' : 'Sign In to Dashboard'}</span>
                            {!loading && <ArrowRight className="w-4 h-4" />}
                        </button>

                        {isPasskeySupported() && (
                            <>
                                <div className="flex items-center gap-3 text-[11px] text-foreground/40 uppercase tracking-wider">
                                    <span className="h-px flex-1 bg-card-border" />
                                    <span>or</span>
                                    <span className="h-px flex-1 bg-card-border" />
                                </div>
                                <button
                                    type="button"
                                    disabled={loading || passkeyLoading}
                                    onClick={handlePasskeyLogin}
                                    className="w-full bg-background hover:bg-foreground/5 border border-card-border text-foreground font-semibold py-2.5 rounded-xl transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 text-sm"
                                >
                                    <Fingerprint className="w-4 h-4 text-primary-glow" />
                                    <span>{passkeyLoading ? 'Waiting for Passkey...' : 'Sign in with Passkey'}</span>
                                </button>
                            </>
                        )}
                    </form>
                )}
            </div>
        </div>
    );
}
