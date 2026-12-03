import React, { useState } from 'react';
import { ShieldCheck, KeyRound, Mail, ArrowLeft, Loader2 } from 'lucide-react';

export default function TwoFactorChallengeCard({
    challengeToken,
    methods = ['totp'],
    maskedEmail = '',
    onSuccess,
    onBack,
}) {
    const defaultMethod = methods.includes('totp') ? 'totp' : 'email';
    const [method, setMethod] = useState(defaultMethod);
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [sendingEmail, setSendingEmail] = useState(false);
    const [emailSentMsg, setEmailSentMsg] = useState('');

    const handleVerify = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await fetch('/api/auth/2fa/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ challengeToken, method, code }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
                onSuccess?.(data.redirectTo || '/admin/dashboard');
            } else {
                setError(data?.error || 'Invalid verification code.');
            }
        } catch {
            setError('Failed to verify code. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleSendEmailCode = async () => {
        setError('');
        setEmailSentMsg('');
        setSendingEmail(true);
        try {
            const res = await fetch('/api/auth/2fa/email-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ challengeToken }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
                setEmailSentMsg(`A 6-digit code was sent to ${maskedEmail || 'your email'}.`);
            } else {
                setError(data?.error || 'Failed to send email code.');
            }
        } catch {
            setError('Failed to send email code.');
        } finally {
            setSendingEmail(false);
        }
    };

    return (
        <form onSubmit={handleVerify} className="space-y-4">
            <div className="text-center space-y-1">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-primary-glow/15 border border-primary-glow/30 flex items-center justify-center text-primary-glow mb-2">
                    <ShieldCheck className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-foreground">Two-Factor Verification</h2>
                <p className="text-xs text-foreground/60">
                    {method === 'totp'
                        ? 'Enter the 6-digit code from Google Authenticator.'
                        : method === 'recovery'
                        ? 'Enter one of your 8-character backup recovery codes.'
                        : `Enter the 6-digit code sent to ${maskedEmail || 'your email'}.`}
                </p>
            </div>

            {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium text-center">
                    {error}
                </div>
            )}
            {emailSentMsg && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium text-center">
                    {emailSentMsg}
                </div>
            )}

            {methods.length > 1 && (
                <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-background border border-card-border">
                    {methods.includes('totp') && (
                        <button
                            type="button"
                            onClick={() => {
                                setMethod('totp');
                                setCode('');
                                setError('');
                            }}
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                method === 'totp' ? 'bg-primary-glow text-white' : 'text-foreground/65 hover:text-foreground'
                            }`}
                        >
                            Authenticator
                        </button>
                    )}
                    {methods.includes('email') && (
                        <button
                            type="button"
                            onClick={() => {
                                setMethod('email');
                                setCode('');
                                setError('');
                            }}
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                method === 'email' ? 'bg-primary-glow text-white' : 'text-foreground/65 hover:text-foreground'
                            }`}
                        >
                            Email Code
                        </button>
                    )}
                    {methods.includes('recovery') && (
                        <button
                            type="button"
                            onClick={() => {
                                setMethod('recovery');
                                setCode('');
                                setError('');
                            }}
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                method === 'recovery' ? 'bg-primary-glow text-white' : 'text-foreground/65 hover:text-foreground'
                            }`}
                        >
                            Recovery
                        </button>
                    )}
                </div>
            )}

            <div>
                <div className="relative">
                    <KeyRound className="w-4 h-4 text-foreground/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                        type="text"
                        autoFocus
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder={method === 'recovery' ? 'XXXX-XXXX' : '123456'}
                        className="w-full bg-background border border-card-border text-foreground pl-10 pr-4 py-3 rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none focus:border-primary-glow"
                    />
                </div>
                {method === 'email' && (
                    <button
                        type="button"
                        disabled={sendingEmail}
                        onClick={handleSendEmailCode}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-primary-glow hover:underline cursor-pointer disabled:opacity-50"
                    >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{sendingEmail ? 'Sending code...' : 'Send / Resend Email Code'}</span>
                    </button>
                )}
            </div>

            <button
                type="submit"
                disabled={loading}
                className="w-full bg-primary-glow hover:bg-primary-glow/90 text-white font-bold py-3 rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Verifying...' : 'Verify & Sign In'}</span>
            </button>

            <button
                type="button"
                onClick={onBack}
                className="w-full py-2 text-xs font-semibold text-foreground/60 hover:text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Login</span>
            </button>
        </form>
    );
}
