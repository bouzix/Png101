import React, { useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { Lock, Eye, EyeOff, CheckCircle2, AlertTriangle, ArrowLeft, KeyRound } from 'lucide-react';

export default function TeamResetPassword({ token, valid }) {
    const [password, setPassword] = useState('');
    const [passwordConfirmation, setPasswordConfirmation] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await fetch('/api/team/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, password, passwordConfirmation }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
                setDone(true);
                setTimeout(() => router.visit('/team/login'), 1800);
            } else {
                setError(data?.error || 'Could not reset password.');
            }
        } catch {
            setError('Failed to connect to server. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
            <Head title="Reset Team Password" />
            <div className="w-full max-w-md bg-card-bg border border-card-border rounded-2xl shadow-2xl overflow-hidden">
                <div className="p-8 border-b border-card-border text-center bg-gradient-to-b from-primary-glow/10 to-transparent">
                    <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-primary-glow/15 border border-primary-glow/30 flex items-center justify-center text-primary-glow">
                        <KeyRound className="w-7 h-7" />
                    </div>
                    <h1 className="text-2xl font-bold text-foreground">Reset Password</h1>
                    <p className="text-sm text-foreground/60 mt-1">
                        Choose a new password for your team account
                    </p>
                </div>

                <div className="p-8">
                    {done ? (
                        <div className="text-center space-y-4">
                            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                            <h2 className="text-lg font-bold text-foreground">Password Updated!</h2>
                            <p className="text-xs text-foreground/65">
                                Your password has been reset. Redirecting you to the Team Login page...
                            </p>
                            <Link
                                href="/team/login"
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-glow text-white text-xs font-bold"
                            >
                                Go to Team Login
                            </Link>
                        </div>
                    ) : !valid ? (
                        <div className="text-center space-y-4">
                            <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto" />
                            <h2 className="text-lg font-bold text-foreground">Link Expired or Invalid</h2>
                            <p className="text-xs text-foreground/65">
                                This password reset link has expired or has already been used. Please request a new one from the Team Login page.
                            </p>
                            <Link
                                href="/team/login"
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-glow text-white text-xs font-bold"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                <span>Back to Team Login</span>
                            </Link>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {error && (
                                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium text-center">
                                    {error}
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-2">
                                    New Password (min. 8 characters)
                                </label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        minLength={8}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="Enter new password"
                                        className="w-full bg-background border border-card-border text-foreground pl-10 pr-10 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((v) => !v)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground/40 hover:text-foreground cursor-pointer"
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-2">
                                    Confirm New Password
                                </label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        minLength={8}
                                        value={passwordConfirmation}
                                        onChange={(e) => setPasswordConfirmation(e.target.value)}
                                        placeholder="Confirm new password"
                                        className="w-full bg-background border border-card-border text-foreground pl-10 pr-4 py-3 rounded-xl text-sm focus:outline-none focus:border-primary-glow"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-primary-glow hover:bg-primary-glow/90 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-primary-glow/20 cursor-pointer disabled:opacity-50"
                            >
                                {loading ? 'Updating Password...' : 'Save New Password'}
                            </button>

                            <Link
                                href="/team/login"
                                className="w-full py-2 text-xs font-semibold text-foreground/60 hover:text-foreground inline-flex items-center justify-center gap-1.5"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                <span>Back to Team Login</span>
                            </Link>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
