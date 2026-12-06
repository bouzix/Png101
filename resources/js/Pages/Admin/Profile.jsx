import React, { useEffect, useRef, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
    User,
    Camera,
    Trash2,
    Mail,
    Lock,
    ShieldCheck,
    KeyRound,
    Fingerprint,
    Smartphone,
    LogOut,
    Copy,
    CheckCircle2,
    AlertTriangle,
    Loader2,
    RefreshCw,
    Info,
} from 'lucide-react';
import AdminLayout from '@/Layouts/AdminLayout';
import AvatarCropModal from '@/components/admin/AvatarCropModal';
import { isPasskeySupported, registerPasskey } from '@/lib/passkey';

function MobileInfoTooltip({ text }) {
    const [open, setOpen] = useState(false);
    const [mobileTop, setMobileTop] = useState(0);
    const ref = useRef(null);

    const openTooltip = () => {
        if (ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setMobileTop(rect.bottom + 8);
        }
        setOpen(true);
    };

    useEffect(() => {
        if (!open) return;
        const handleOutside = (e) => {
            if (ref.current && !ref.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('touchstart', handleOutside);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('touchstart', handleOutside);
        };
    }, [open]);

    return (
        <div
            ref={ref}
            className="relative inline-flex items-center sm:hidden shrink-0"
            onMouseEnter={openTooltip}
            onMouseLeave={() => setOpen(false)}
        >
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    if (open) {
                        setOpen(false);
                    } else {
                        openTooltip();
                    }
                }}
                aria-label="More information"
                className="p-0.5 rounded-full text-foreground/45 hover:text-primary-glow transition-colors cursor-pointer"
            >
                <Info className="w-3.5 h-3.5" />
            </button>
            {open && (
                <div
                    role="tooltip"
                    style={{ top: mobileTop }}
                    className="fixed left-4 right-4 z-50 px-3 py-2 rounded-xl bg-card-bg border border-card-border shadow-xl text-xs font-normal text-foreground/80 leading-relaxed"
                >
                    {text}
                </div>
            )}
        </div>
    );
}

function getInitials(name, email) {
    const src = (name || email || 'AD').trim();
    const parts = src.split(/\s+/);
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return src.slice(0, 2).toUpperCase();
}

export default function ProfilePage({ initialProfile }) {
    const [profile, setProfile] = useState(initialProfile || {});
    const avatarInputRef = useRef(null);

    // Avatar
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [pendingAvatarFile, setPendingAvatarFile] = useState(null);

    // Account info
    const [name, setName] = useState(initialProfile?.name || '');
    const [email, setEmail] = useState(initialProfile?.email || '');
    const [emailPassword, setEmailPassword] = useState('');
    const [savingInfo, setSavingInfo] = useState(false);
    const [emailVerifyState, setEmailVerifyState] = useState(null); // { maskedEmail }
    const [emailVerifyCode, setEmailVerifyCode] = useState('');
    const emailChanged = email.trim().toLowerCase() !== (profile?.email || '').trim().toLowerCase();

    // Password
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [savingPassword, setSavingPassword] = useState(false);
    const [passwordVerifyState, setPasswordVerifyState] = useState(null); // { maskedEmail }
    const [passwordVerifyCode, setPasswordVerifyCode] = useState('');

    // TOTP 2FA
    const [totpSetup, setTotpSetup] = useState(null); // { secret, qrDataUrl }
    const [totpCode, setTotpCode] = useState('');
    const [totpBusy, setTotpBusy] = useState(false);
    const [recoveryCodes, setRecoveryCodes] = useState(null);
    const [disable2faPassword, setDisable2faPassword] = useState('');
    const [showDisable2fa, setShowDisable2fa] = useState(false);
    const [regenPassword, setRegenPassword] = useState('');
    const [showRegenCodes, setShowRegenCodes] = useState(false);

    // Passkeys
    const [passkeyName, setPasskeyName] = useState('');
    const [addingPasskey, setAddingPasskey] = useState(false);

    // Email OTP & Sessions
    const [togglingEmailOtp, setTogglingEmailOtp] = useState(false);
    const [revokingSessions, setRevokingSessions] = useState(false);

    const refreshLayoutSession = () => {
        router.reload({ only: [] });
        window.dispatchEvent(new CustomEvent('png101-profile-updated'));
    };

    const handleAvatarChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPendingAvatarFile(file);
        e.target.value = '';
    };

    const handleUploadCroppedAvatar = async (croppedFile) => {
        if (!croppedFile) return;
        setUploadingAvatar(true);
        try {
            const fd = new FormData();
            fd.append('avatar', croppedFile);
            const res = await fetch('/api/profile/avatar', { method: 'POST', body: fd });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                setPendingAvatarFile(null);
                toast.success('Profile photo updated!');
                refreshLayoutSession();
            } else {
                toast.error(data.error || 'Failed to upload photo');
            }
        } catch {
            toast.error('Network error uploading photo');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleRemoveAvatar = async () => {
        setUploadingAvatar(true);
        try {
            const res = await fetch('/api/profile/avatar', { method: 'DELETE' });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                toast.success('Profile photo removed');
                refreshLayoutSession();
            } else {
                toast.error(data.error || 'Failed to remove photo');
            }
        } catch {
            toast.error('Network error removing photo');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleSaveInfo = async (e) => {
        e.preventDefault();
        setSavingInfo(true);
        try {
            const payload = emailVerifyState
                ? { verificationCode: emailVerifyCode }
                : { name, email, currentPassword: emailPassword };

            const res = await fetch('/api/profile/info', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (res.ok && data?.requiresEmailVerification) {
                setEmailVerifyState({ maskedEmail: data.maskedEmail || profile.email });
                setEmailVerifyCode('');
                toast.success(`Verification code sent to ${data.maskedEmail || 'your current email'}`);
            } else if (res.ok && data?.signedOut) {
                toast.success('Email updated! Please sign in with your new email.');
                router.visit(data.loginUrl || '/admin');
            } else if (res.ok && data.profile) {
                setProfile(data.profile);
                setEmailPassword('');
                toast.success('Profile details updated!');
                refreshLayoutSession();
            } else {
                toast.error(data.error || 'Failed to update profile');
            }
        } catch {
            toast.error('Network error updating profile');
        } finally {
            setSavingInfo(false);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        setSavingPassword(true);
        try {
            const payload = passwordVerifyState
                ? { verificationCode: passwordVerifyCode }
                : { currentPassword, newPassword, confirmPassword };

            const res = await fetch('/api/profile/password', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (res.ok && data?.requiresVerification) {
                setPasswordVerifyState({ maskedEmail: data.maskedEmail || profile.email });
                setPasswordVerifyCode('');
                toast.success(`Verification code sent to ${data.maskedEmail || 'your email'}`);
            } else if (res.ok) {
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
                setPasswordVerifyState(null);
                setPasswordVerifyCode('');
                toast.success('Password updated! Other devices have been signed out.');
            } else {
                toast.error(data.error || 'Failed to change password');
            }
        } catch {
            toast.error('Network error changing password');
        } finally {
            setSavingPassword(false);
        }
    };

    const handleStartTotpSetup = async () => {
        setTotpBusy(true);
        try {
            const res = await fetch('/api/profile/2fa/setup', { method: 'POST' });
            const data = await res.json();
            if (res.ok && data.otpAuthUri) {
                const qrDataUrl = await QRCode.toDataURL(data.otpAuthUri, { width: 200, margin: 1 });
                setTotpSetup({ secret: data.secret, qrDataUrl });
                setTotpCode('');
            } else {
                toast.error(data.error || 'Could not start 2FA setup');
            }
        } catch {
            toast.error('Failed to generate 2FA QR code');
        } finally {
            setTotpBusy(false);
        }
    };

    const handleEnableTotp = async (e) => {
        e.preventDefault();
        setTotpBusy(true);
        try {
            const res = await fetch('/api/profile/2fa/enable', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: totpCode }),
            });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                setTotpSetup(null);
                setTotpCode('');
                setRecoveryCodes(data.recoveryCodes || []);
                toast.success('Google Authenticator 2FA is now active!');
                refreshLayoutSession();
            } else {
                toast.error(data.error || 'Invalid 6-digit code');
            }
        } catch {
            toast.error('Failed to enable 2FA');
        } finally {
            setTotpBusy(false);
        }
    };

    const handleDisableTotp = async (e) => {
        e.preventDefault();
        setTotpBusy(true);
        try {
            const res = await fetch('/api/profile/2fa/disable', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPassword: disable2faPassword }),
            });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                setShowDisable2fa(false);
                setDisable2faPassword('');
                setRecoveryCodes(null);
                toast.success('Google Authenticator 2FA disabled.');
                refreshLayoutSession();
            } else {
                toast.error(data.error || 'Failed to disable 2FA');
            }
        } catch {
            toast.error('Network error disabling 2FA');
        } finally {
            setTotpBusy(false);
        }
    };

    const handleRegenerateRecovery = async (e) => {
        e.preventDefault();
        setTotpBusy(true);
        try {
            const res = await fetch('/api/profile/2fa/recovery-codes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPassword: regenPassword }),
            });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                setRecoveryCodes(data.recoveryCodes || []);
                setShowRegenCodes(false);
                setRegenPassword('');
                toast.success('New recovery codes generated!');
            } else {
                toast.error(data.error || 'Failed to regenerate recovery codes');
            }
        } catch {
            toast.error('Network error');
        } finally {
            setTotpBusy(false);
        }
    };

    const handleAddPasskey = async (e) => {
        e.preventDefault();
        setAddingPasskey(true);
        try {
            const data = await registerPasskey(passkeyName.trim() || 'My Passkey');
            if (data?.profile) {
                setProfile(data.profile);
            }
            setPasskeyName('');
            toast.success('Passkey registered!');
        } catch (err) {
            toast.error(err?.message || 'Failed to add passkey');
        } finally {
            setAddingPasskey(false);
        }
    };

    const handleDeletePasskey = async (id) => {
        try {
            const res = await fetch(`/api/profile/passkeys/${id}`, { method: 'DELETE' });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                toast.success('Passkey removed');
            } else {
                toast.error(data.error || 'Failed to remove passkey');
            }
        } catch {
            toast.error('Network error removing passkey');
        }
    };

    const handleToggleEmailOtp = async () => {
        setTogglingEmailOtp(true);
        try {
            const res = await fetch('/api/profile/email-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled: !profile.emailOtpEnabled }),
            });
            const data = await res.json();
            if (res.ok && data.profile) {
                setProfile(data.profile);
                toast.success(data.profile.emailOtpEnabled ? 'Email OTP enabled' : 'Email OTP disabled');
            } else {
                toast.error(data.error || 'Failed to update Email OTP setting');
            }
        } catch {
            toast.error('Network error');
        } finally {
            setTogglingEmailOtp(false);
        }
    };

    const handleSignOutAll = async () => {
        setRevokingSessions(true);
        try {
            const res = await fetch('/api/profile/sessions/revoke-all', { method: 'POST' });
            const data = await res.json();
            if (res.ok) {
                setProfile((prev) => ({ ...prev, sessionVersion: data.sessionVersion }));
                toast.success('All other devices have been signed out.');
            } else {
                toast.error(data.error || 'Failed to revoke sessions');
            }
        } catch {
            toast.error('Network error');
        } finally {
            setRevokingSessions(false);
        }
    };

    const copyRecoveryCodes = () => {
        if (!recoveryCodes?.length) return;
        navigator.clipboard.writeText(recoveryCodes.join('\n'));
        toast.success('Recovery codes copied to clipboard!');
    };

    return (
        <AdminLayout>
            <Head title="My Profile & Security" />

            <div className="space-y-6">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-foreground flex items-center gap-3">
                        <User className="w-7 h-7 text-primary-glow" />
                        <span>Profile &amp; Security</span>
                    </h1>
                    <p className="hidden sm:block text-sm text-foreground/60 mt-1">
                        Manage your avatar, account details, password, and optional 2FA or Passkey protection.
                    </p>
                </div>

                {/* Profile Overview & Avatar Card */}
                <div className="bg-card-bg border border-card-border rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-primary-glow/40 bg-primary-glow/15 flex items-center justify-center shrink-0">
                            {profile.avatarPath ? (
                                <img src={profile.avatarPath} alt={profile.name} className="w-full h-full object-cover" />
                            ) : (
                                <span className="text-xl font-black text-primary-glow">
                                    {getInitials(profile.name, profile.email)}
                                </span>
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-lg font-bold text-foreground truncate">{profile.name}</h2>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary-glow/15 text-primary-glow border border-primary-glow/30">
                                    {profile.role === 'super_admin' ? 'Admin' : 'Team Member'}
                                </span>
                            </div>
                            <p className="text-xs text-foreground/60 truncate mt-0.5">{profile.email}</p>
                            {profile.lastLoginAt && (
                                <p className="text-[11px] text-foreground/45 mt-1">
                                    Last sign-in: {new Date(profile.lastLoginAt).toLocaleString()}
                                    {profile.lastLoginIp ? ` · ${profile.lastLoginIp}` : ''}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="w-full sm:w-auto flex items-center gap-2">
                        <input
                            ref={avatarInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handleAvatarChange}
                            className="hidden"
                        />
                        <button
                            type="button"
                            disabled={uploadingAvatar}
                            onClick={() => avatarInputRef.current?.click()}
                            className="flex-auto sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors"
                        >
                            {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Camera className="w-3.5 h-3.5 shrink-0" />}
                            <span>{profile.avatarPath ? 'Change Photo' : 'Upload Photo'}</span>
                        </button>
                        {profile.avatarPath && (
                            <button
                                type="button"
                                disabled={uploadingAvatar}
                                onClick={handleRemoveAvatar}
                                className="flex-auto sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors"
                            >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Remove</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Security Checklist Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-card-bg border border-card-border flex items-center gap-3">
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                        <div>
                            <p className="text-xs font-bold text-foreground">Login Email Active</p>
                            <p className="text-[11px] text-foreground/55 truncate">{profile.email}</p>
                        </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-card-bg border border-card-border flex items-center gap-3">
                        {profile.twoFactorEnabled ? (
                            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                        ) : (
                            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                        )}
                        <div>
                            <p className="text-xs font-bold text-foreground">Google Authenticator</p>
                            <p className="text-[11px] text-foreground/55">
                                {profile.twoFactorEnabled ? 'Enabled (Required at login)' : 'Optional — Not enabled'}
                            </p>
                        </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-card-bg border border-card-border flex items-center gap-3">
                        <Fingerprint className={`w-5 h-5 shrink-0 ${profile.passkeys?.length ? 'text-emerald-400' : 'text-foreground/40'}`} />
                        <div>
                            <p className="text-xs font-bold text-foreground">Passkeys</p>
                            <p className="text-[11px] text-foreground/55">
                                {profile.passkeys?.length ? `${profile.passkeys.length} registered` : 'Optional — None added'}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Account Details */}
                    <form onSubmit={handleSaveInfo} className="bg-card-bg border border-card-border rounded-2xl p-6 space-y-4">
                        <div className="flex items-center gap-2.5 border-b border-card-border pb-3">
                            <Mail className="w-4 h-4 text-primary-glow" />
                            <h3 className="text-sm font-bold text-foreground">Account Details</h3>
                        </div>

                        {emailVerifyState ? (
                            <div className="space-y-4">
                                <p className="text-xs text-foreground/70 leading-relaxed">
                                    We sent a 6-digit authorization code to your current email <strong>{emailVerifyState.maskedEmail}</strong>. Once verified, you will be signed out to log in with your new email.
                                </p>
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        6-Digit Verification Code
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        autoFocus
                                        value={emailVerifyCode}
                                        onChange={(e) => setEmailVerifyCode(e.target.value)}
                                        placeholder="123456"
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm font-mono tracking-widest text-center text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="submit"
                                        disabled={savingInfo}
                                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                                    >
                                        {savingInfo ? 'Verifying...' : 'Authorize Email Change'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEmailVerifyState(null);
                                            setEmailVerifyCode('');
                                        }}
                                        className="px-4 py-2.5 rounded-xl bg-background border border-card-border text-xs font-semibold text-foreground/70 cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        Display Name
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        Login Email
                                    </label>
                                    <input
                                        type="email"
                                        required
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                {emailChanged && (
                                    <div>
                                        <label className="block text-xs font-bold text-amber-400 uppercase tracking-wider mb-1.5">
                                            Current Password (Required to change email)
                                        </label>
                                        <input
                                            type="password"
                                            required
                                            value={emailPassword}
                                            onChange={(e) => setEmailPassword(e.target.value)}
                                            placeholder="Confirm current password"
                                            className="w-full px-3.5 py-2.5 bg-background border border-amber-500/40 rounded-xl text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                        />
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    disabled={savingInfo}
                                    className="w-full py-2.5 rounded-xl bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                                >
                                    {savingInfo ? 'Saving...' : 'Save Account Details'}
                                </button>
                            </>
                        )}
                    </form>

                    {/* Change Password */}
                    <form onSubmit={handleChangePassword} className="bg-card-bg border border-card-border rounded-2xl p-6 space-y-4">
                        <div className="flex items-center gap-2.5 border-b border-card-border pb-3">
                            <Lock className="w-4 h-4 text-primary-glow" />
                            <h3 className="text-sm font-bold text-foreground">Change Password</h3>
                        </div>

                        {passwordVerifyState ? (
                            <div className="space-y-4">
                                <p className="text-xs text-foreground/70 leading-relaxed">
                                    We sent a 6-digit verification code to <strong>{passwordVerifyState.maskedEmail}</strong>. Enter it below to confirm your password change.
                                </p>
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        6-Digit Verification Code
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        autoFocus
                                        value={passwordVerifyCode}
                                        onChange={(e) => setPasswordVerifyCode(e.target.value)}
                                        placeholder="123456"
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm font-mono tracking-widest text-center text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="submit"
                                        disabled={savingPassword}
                                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                                    >
                                        {savingPassword ? 'Verifying...' : 'Confirm Password Change'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPasswordVerifyState(null);
                                            setPasswordVerifyCode('');
                                        }}
                                        className="px-4 py-2.5 rounded-xl bg-background border border-card-border text-xs font-semibold text-foreground/70 cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        Current Password
                                    </label>
                                    <input
                                        type="password"
                                        required
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        New Password (min. 8 characters)
                                    </label>
                                    <input
                                        type="password"
                                        required
                                        minLength={8}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-1.5">
                                        Confirm New Password
                                    </label>
                                    <input
                                        type="password"
                                        required
                                        minLength={8}
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-background border border-card-border rounded-xl text-sm text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                </div>

                                <button
                                    type="submit"
                                    disabled={savingPassword}
                                    className="w-full py-2.5 rounded-xl bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                                >
                                    {savingPassword ? 'Sending Verification...' : 'Update Password'}
                                </button>
                            </>
                        )}
                    </form>
                </div>

                {/* Google Authenticator (Optional 2FA) */}
                <div className="bg-card-bg border border-card-border rounded-2xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-card-border pb-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <Smartphone className="w-4 h-4 text-primary-glow shrink-0" />
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <h3 className="text-sm font-bold text-foreground">
                                        <span className="sm:hidden">Google Authenticator</span>
                                        <span className="hidden sm:inline">Google Authenticator (2FA — Optional)</span>
                                    </h3>
                                    <MobileInfoTooltip text="Add a 6-digit authenticator app check when signing in with your password." />
                                </div>
                                <p className="hidden sm:block text-xs text-foreground/55">
                                    Add a 6-digit authenticator app check when signing in with your password.
                                </p>
                            </div>
                        </div>
                        <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                                profile.twoFactorEnabled
                                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                    : 'bg-foreground/5 text-foreground/50 border-card-border'
                            }`}
                        >
                            {profile.twoFactorEnabled ? 'Active' : 'Off'}
                        </span>
                    </div>

                    {!profile.twoFactorEnabled && !totpSetup && (
                        <button
                            type="button"
                            disabled={totpBusy}
                            onClick={handleStartTotpSetup}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                            <ShieldCheck className="w-4 h-4" />
                            <span>{totpBusy ? 'Preparing QR...' : 'Set Up Google Authenticator'}</span>
                        </button>
                    )}

                    {totpSetup && (
                        <form onSubmit={handleEnableTotp} className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6 items-center pt-2">
                            <div className="p-2 bg-white rounded-xl mx-auto md:mx-0">
                                <img src={totpSetup.qrDataUrl} alt="Google Authenticator QR" className="w-44 h-44" />
                            </div>
                            <div className="space-y-3">
                                <p className="text-xs text-foreground/75 leading-relaxed">
                                    1. Scan this QR code with <strong>Google Authenticator</strong> (or Authy / 1Password).<br />
                                    2. Or enter this secret key manually:{' '}
                                    <code className="px-2 py-0.5 rounded bg-background border border-card-border font-mono text-primary-glow select-all">
                                        {totpSetup.secret}
                                    </code>
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        type="text"
                                        required
                                        value={totpCode}
                                        onChange={(e) => setTotpCode(e.target.value)}
                                        placeholder="Enter 6-digit code"
                                        className="px-3.5 py-2 bg-background border border-card-border rounded-xl text-sm font-mono tracking-widest text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                    <button
                                        type="submit"
                                        disabled={totpBusy}
                                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                    >
                                        {totpBusy ? 'Verifying...' : 'Verify & Activate'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setTotpSetup(null)}
                                        className="px-3 py-2 rounded-xl bg-background border border-card-border text-xs font-semibold text-foreground/70 cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        </form>
                    )}

                    {profile.twoFactorEnabled && (
                        <div className="space-y-3">
                            <p className="text-xs text-foreground/65">
                                Remaining backup recovery codes: <strong>{profile.recoveryCodesRemaining ?? 0}</strong>
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowRegenCodes((v) => !v);
                                        setShowDisable2fa(false);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-background border border-card-border hover:border-primary-glow/50 text-xs font-semibold text-foreground cursor-pointer"
                                >
                                    <RefreshCw className="w-3.5 h-3.5 text-primary-glow" />
                                    <span>Regenerate Recovery Codes</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowDisable2fa((v) => !v);
                                        setShowRegenCodes(false);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-xs font-semibold cursor-pointer"
                                >
                                    <span>Disable 2FA</span>
                                </button>
                            </div>

                            {showRegenCodes && (
                                <form onSubmit={handleRegenerateRecovery} className="flex flex-wrap items-center gap-2 pt-2">
                                    <input
                                        type="password"
                                        required
                                        value={regenPassword}
                                        onChange={(e) => setRegenPassword(e.target.value)}
                                        placeholder="Enter current password"
                                        className="px-3.5 py-2 bg-background border border-card-border rounded-xl text-xs text-foreground focus:outline-none focus:border-primary-glow"
                                    />
                                    <button
                                        type="submit"
                                        disabled={totpBusy}
                                        className="px-4 py-2 rounded-xl bg-primary-glow text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                    >
                                        Generate New Codes
                                    </button>
                                </form>
                            )}

                            {showDisable2fa && (
                                <form onSubmit={handleDisableTotp} className="flex flex-wrap items-center gap-2 pt-2">
                                    <input
                                        type="password"
                                        required
                                        value={disable2faPassword}
                                        onChange={(e) => setDisable2faPassword(e.target.value)}
                                        placeholder="Enter current password to disable"
                                        className="px-3.5 py-2 bg-background border border-red-500/30 rounded-xl text-xs text-foreground focus:outline-none focus:border-red-400"
                                    />
                                    <button
                                        type="submit"
                                        disabled={totpBusy}
                                        className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                    >
                                        Confirm Disable
                                    </button>
                                </form>
                            )}
                        </div>
                    )}

                    {recoveryCodes && recoveryCodes.length > 0 && (
                        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-amber-300">
                                    Save these one-time recovery codes now (shown only once):
                                </p>
                                <button
                                    type="button"
                                    onClick={copyRecoveryCodes}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[11px] font-bold cursor-pointer"
                                >
                                    <Copy className="w-3 h-3" />
                                    <span>Copy All</span>
                                </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs text-foreground">
                                {recoveryCodes.map((rc) => (
                                    <div key={rc} className="px-2.5 py-1.5 rounded-lg bg-background/80 border border-card-border text-center">
                                        {rc}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Passkeys (Optional) */}
                <div className="bg-card-bg border border-card-border rounded-2xl p-6 space-y-4">
                    <div className="flex items-center gap-2.5 border-b border-card-border pb-3">
                        <Fingerprint className="w-4 h-4 text-primary-glow shrink-0" />
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <h3 className="text-sm font-bold text-foreground">
                                    <span className="sm:hidden">Passkeys</span>
                                    <span className="hidden sm:inline">Passkeys (Optional — Face ID / Touch ID / Windows Hello)</span>
                                </h3>
                                <MobileInfoTooltip text="Register a device passkey for fast biometric sign-in without typing your password." />
                            </div>
                            <p className="hidden sm:block text-xs text-foreground/55">
                                Register a device passkey for fast biometric sign-in without typing your password.
                            </p>
                        </div>
                    </div>

                    {!isPasskeySupported() ? (
                        <p className="text-xs text-amber-400">
                            Passkeys require a modern browser over HTTPS (or localhost).
                        </p>
                    ) : (
                        <form onSubmit={handleAddPasskey} className="flex flex-wrap items-center gap-2">
                            <input
                                type="text"
                                value={passkeyName}
                                onChange={(e) => setPasskeyName(e.target.value)}
                                placeholder="Device label (e.g. Windows Hello, iPhone)"
                                className="flex-1 min-w-[200px] px-3.5 py-2 bg-background border border-card-border rounded-xl text-xs text-foreground focus:outline-none focus:border-primary-glow"
                            />
                            <button
                                type="submit"
                                disabled={addingPasskey}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>{addingPasskey ? 'Waiting for Device...' : 'Add Passkey'}</span>
                            </button>
                        </form>
                    )}

                    {profile.passkeys?.length > 0 && (
                        <div className="divide-y divide-card-border/60 border border-card-border rounded-xl overflow-hidden">
                            {profile.passkeys.map((pk) => (
                                <div key={pk.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-background/40">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <Fingerprint className="w-4 h-4 text-primary-glow shrink-0" />
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-foreground truncate">{pk.name}</p>
                                            <p className="text-[11px] text-foreground/50">
                                                Added {pk.createdAt ? new Date(pk.createdAt).toLocaleDateString() : 'recently'}
                                                {pk.lastUsedAt ? ` · Last used ${new Date(pk.lastUsedAt).toLocaleDateString()}` : ''}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleDeletePasskey(pk.id)}
                                        className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                                        title="Remove passkey"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Email OTP Fallback & Active Sessions */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-card-bg border border-card-border rounded-2xl p-6 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <h3 className="text-sm font-bold text-foreground">
                                    <span className="sm:hidden">Email Verification</span>
                                    <span className="hidden sm:inline">Email Verification Code (Optional)</span>
                                </h3>
                                <MobileInfoTooltip
                                    text={
                                        profile.smtpConfigured
                                            ? 'Send a 6-digit login code to your email as an extra or backup 2FA method.'
                                            : 'Configure SMTP in Team & Email Settings to enable Email OTP.'
                                    }
                                />
                            </div>
                            <p className="hidden sm:block text-xs text-foreground/55 mt-0.5">
                                {profile.smtpConfigured
                                    ? 'Send a 6-digit login code to your email as an extra or backup 2FA method.'
                                    : 'Configure SMTP in Team & Email Settings to enable Email OTP.'}
                            </p>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(profile.emailOtpEnabled)}
                            disabled={togglingEmailOtp || (!profile.emailOtpEnabled && !profile.smtpConfigured)}
                            onClick={handleToggleEmailOtp}
                            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-40 ${
                                profile.emailOtpEnabled ? 'bg-primary-glow border-primary-glow' : 'bg-card-header-bg border-card-border'
                            }`}
                        >
                            <span
                                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                                    profile.emailOtpEnabled ? 'translate-x-6' : 'translate-x-1'
                                }`}
                            />
                        </button>
                    </div>

                    <div className="bg-card-bg border border-card-border rounded-2xl p-6 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <h3 className="text-sm font-bold text-foreground">
                                    <span className="sm:hidden">Sessions</span>
                                    <span className="hidden sm:inline">Active Sessions</span>
                                </h3>
                                <MobileInfoTooltip text="Sign out all other browsers and devices using your account." />
                            </div>
                            <p className="hidden sm:block text-xs text-foreground/55 mt-0.5">
                                Sign out all other browsers and devices using your account.
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={revokingSessions}
                            onClick={handleSignOutAll}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                        >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>{revokingSessions ? 'Signing out...' : 'Sign Out Others'}</span>
                        </button>
                    </div>
                </div>
            </div>
            <AvatarCropModal
                file={pendingAvatarFile}
                uploading={uploadingAvatar}
                onCancel={() => setPendingAvatarFile(null)}
                onConfirm={handleUploadCroppedAvatar}
            />
        </AdminLayout>
    );
}
