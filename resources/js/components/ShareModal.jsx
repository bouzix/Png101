import React, { useEffect, useState } from 'react';
import { Check, Link2, Mail, Share2, X } from 'lucide-react';
import { toast } from 'sonner';

export default function ShareModal({
    isOpen,
    onClose,
    url,
    title = '',
    description = '',
    mediaUrl = '',
    heading = 'Share Collection',
}) {
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const resolvedUrl =
        url || (typeof window !== 'undefined' ? window.location.href : '');
    const shareText = description || title || 'Check out this PNG collection!';
    const encodedUrl = encodeURIComponent(resolvedUrl);
    const encodedText = encodeURIComponent(shareText);
    const encodedTitle = encodeURIComponent(title || shareText);
    const encodedMedia = mediaUrl ? encodeURIComponent(mediaUrl) : '';

    const handleCopyLink = async () => {
        if (!resolvedUrl || typeof navigator === 'undefined') return;
        try {
            await navigator.clipboard.writeText(resolvedUrl);
            setCopied(true);
            toast.success('Link copied to clipboard!');
            setTimeout(() => setCopied(false), 2500);
        } catch {
            toast.error('Could not copy link');
        }
    };

    const handleNativeShare = async () => {
        if (typeof navigator === 'undefined' || !navigator.share) return;
        try {
            await navigator.share({
                title: title || undefined,
                text: shareText,
                url: resolvedUrl,
            });
        } catch {
            // User cancelled native share sheet
        }
    };

    const platforms = [
        {
            id: 'whatsapp',
            label: 'WhatsApp',
            href: `https://wa.me/?text=${encodeURIComponent(`${shareText} ${resolvedUrl}`)}`,
            bgClass: 'bg-[#25D366] text-white hover:brightness-110',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .12 5.35.12 11.94c0 2.1.55 4.16 1.6 5.97L0 24l6.26-1.64a11.9 11.9 0 0 0 5.8 1.48h.01c6.59 0 11.94-5.35 11.94-11.94 0-3.19-1.24-6.19-3.49-8.42ZM12.07 21.82h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.71.97.99-3.62-.24-.37a9.86 9.86 0 0 1-1.52-5.27c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.9-9.92 9.9Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
                </svg>
            ),
        },
        {
            id: 'x',
            label: 'X',
            href: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedText}`,
            bgClass: 'bg-slate-900 dark:bg-black text-white border border-white/15 hover:brightness-125',
            icon: (
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
            ),
        },
        {
            id: 'facebook',
            label: 'Facebook',
            href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
            bgClass: 'bg-[#1877F2] text-white hover:brightness-110',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                    <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0Z" />
                </svg>
            ),
        },
        {
            id: 'pinterest',
            label: 'Pinterest',
            href: `https://pinterest.com/pin/create/button/?url=${encodedUrl}&description=${encodedText}${encodedMedia ? `&media=${encodedMedia}` : ''}`,
            bgClass: 'bg-[#E60023] text-white hover:brightness-110',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                    <path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 0 1 .083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.631-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12 0-6.628-5.373-12-12-12Z" />
                </svg>
            ),
        },
        {
            id: 'reddit',
            label: 'Reddit',
            href: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`,
            bgClass: 'bg-[#FF4500] text-white hover:brightness-110',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                    <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0Zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701ZM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249Zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249Zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095Z" />
                </svg>
            ),
        },
        {
            id: 'telegram',
            label: 'Telegram',
            href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
            bgClass: 'bg-[#26A5E4] text-white hover:brightness-110',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0Zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635Z" />
                </svg>
            ),
        },
        {
            id: 'linkedin',
            label: 'LinkedIn',
            href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
            bgClass: 'bg-[#0A66C2] text-white hover:brightness-110',
            icon: (
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065Zm1.782 13.019H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
                </svg>
            ),
        },
        {
            id: 'email',
            label: 'Email',
            href: `mailto:?subject=${encodedTitle}&body=${encodeURIComponent(`${shareText}\n\n${resolvedUrl}`)}`,
            bgClass: 'bg-slate-600 text-white hover:bg-slate-500',
            icon: <Mail className="w-5 h-5" />,
        },
    ];

    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label={heading}
        >
            <div
                className="w-full max-w-lg rounded-2xl bg-card-bg border border-card-border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-card-border">
                    <h2 className="text-base font-bold text-foreground">{heading}</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close share modal"
                        className="p-1.5 rounded-lg text-foreground/60 hover:text-foreground hover:bg-card-header-bg transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Circular Share Targets (YouTube-style row) */}
                <div className="px-5 pt-4 pb-4">
                    <div className="flex items-start gap-3.5 overflow-x-auto pt-1 pb-2 scrollbar-thin">
                        {/* First Circle: Copy Link */}
                        <button
                            type="button"
                            onClick={handleCopyLink}
                            className="flex flex-col items-center gap-2 shrink-0 w-14 group cursor-pointer"
                        >
                            <span
                                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group-hover:scale-105 ${
                                    copied
                                        ? 'bg-emerald-500 text-white'
                                        : 'bg-card-header-bg border border-card-border text-foreground group-hover:border-primary-glow group-hover:text-primary-glow'
                                }`}
                            >
                                {copied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                            </span>
                            <span className="text-[11px] font-medium text-foreground/75 text-center leading-tight">
                                {copied ? 'Copied' : 'Copy link'}
                            </span>
                        </button>

                        {platforms.map((p) => (
                            <a
                                key={p.id}
                                href={p.href}
                                target={p.id === 'email' ? undefined : '_blank'}
                                rel={p.id === 'email' ? undefined : 'noopener noreferrer'}
                                className="flex flex-col items-center gap-2 shrink-0 w-14 group"
                            >
                                <span
                                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group-hover:scale-105 ${p.bgClass}`}
                                >
                                    {p.icon}
                                </span>
                                <span className="text-[11px] font-medium text-foreground/75 text-center leading-tight">
                                    {p.label}
                                </span>
                            </a>
                        ))}

                        {canNativeShare && (
                            <button
                                type="button"
                                onClick={handleNativeShare}
                                className="flex flex-col items-center gap-2 shrink-0 w-14 group cursor-pointer"
                            >
                                <span className="w-10 h-10 rounded-full flex items-center justify-center bg-card-header-bg border border-card-border text-foreground group-hover:border-primary-glow group-hover:text-primary-glow transition-all shadow-sm group-hover:scale-105">
                                    <Share2 className="w-4 h-4" />
                                </span>
                                <span className="text-[11px] font-medium text-foreground/75 text-center leading-tight">
                                    More
                                </span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Direct URL Copy Bar */}
                <div className="px-5 pb-5">
                    <div className="flex items-center gap-2 p-1.5 pl-3 rounded-xl bg-background border border-card-border">
                        <input
                            type="text"
                            readOnly
                            value={resolvedUrl}
                            onFocus={(e) => e.target.select()}
                            aria-label="Share URL"
                            className="flex-1 min-w-0 bg-transparent text-xs text-foreground/80 font-mono focus:outline-none truncate"
                        />
                        <button
                            type="button"
                            onClick={handleCopyLink}
                            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                                copied
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-primary-glow hover:bg-blue-600 text-white'
                            }`}
                        >
                            {copied ? 'Copied!' : 'Copy'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
