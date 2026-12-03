import React, { useEffect, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Mail, Lock, Eye, EyeOff, Fingerprint, Shield } from 'lucide-react';
import CaptchaWidget from '@/components/CaptchaWidget';
import TwoFactorChallengeCard from '@/components/TwoFactorChallengeCard';
import { isPasskeySupported, loginWithPasskey } from '@/lib/passkey';

export default function AdminLogin({ captcha }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [passkeyLoading, setPasskeyLoading] = useState(false);
    const [twoFactorState, setTwoFactorState] = useState(null);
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
                const res = await fetch(`/api/captcha/config?context=admin_login&_t=${Date.now()}`, { cache: 'no-store' });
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
            const res = await fetch('/api/login', {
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
            } else if (res.ok && data?.success) {
                router.visit(data.redirectTo || '/admin/dashboard');
            } else {
                setError(data?.error || data?.message || 'Invalid email or password');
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
            const res = await loginWithPasskey('admin', email);
            router.visit(res.redirectTo || '/admin/dashboard');
        } catch (err) {
            setError(err?.message || 'Passkey sign-in failed.');
        } finally {
            setPasskeyLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
            <Head title="Admin Login" />
            <div className="bg-card-bg p-8 rounded-2xl border border-card-border shadow-2xl w-full max-w-md">
                {twoFactorState ? (
                    <TwoFactorChallengeCard
                        challengeToken={twoFactorState.challengeToken}
                        methods={twoFactorState.methods}
                        maskedEmail={twoFactorState.maskedEmail}
                        onSuccess={(url) => router.visit(url)}
                        onBack={() => setTwoFactorState(null)}
                    />
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="text-center mb-4">
                            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-primary-glow/15 border border-primary-glow/30 flex items-center justify-center text-primary-glow">
                                <Shield className="w-6 h-6" />
                            </div>
                            <h1 className="text-2xl font-bold text-foreground">Admin Login</h1>
                        </div>

                        {error && (
                            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium text-center">
                                {error}
                            </div>
                        )}

                        <div className="relative">
                            <Mail className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Admin Email"
                                className="w-full bg-background border border-card-border text-foreground pl-10 pr-4 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                            />
                        </div>

                        <div className="relative">
                            <Lock className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Enter Password"
                                className="w-full bg-background border border-card-border text-foreground pl-10 pr-10 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground/40 hover:text-foreground cursor-pointer"
                            >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>

                        {requiresCaptcha && (
                            <div>
                                <CaptchaWidget
                                    config={captchaConfig}
                                    context="admin_login"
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
                            className="w-full bg-primary-glow hover:bg-primary-glow/90 text-white font-bold py-3 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                        >
                            {loading ? 'Signing in...' : 'Login'}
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
