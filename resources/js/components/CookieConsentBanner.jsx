import React, { useState, useEffect } from 'react';
import { Link } from '@inertiajs/react';
import { Cookie } from 'lucide-react';

const STORAGE_KEY = 'png101_cookie_consent';

function applyGoogleConsent(granted) {
    try {
        window.dataLayer = window.dataLayer || [];
        window.gtag = window.gtag || function () {
            window.dataLayer.push(arguments);
        };
        const state = granted ? 'granted' : 'denied';
        window.gtag('consent', 'update', {
            ad_storage: state,
            ad_user_data: state,
            ad_personalization: state,
            analytics_storage: state,
        });
    } catch {
        // Ignore if gtag/dataLayer is unavailable
    }
}

export default function CookieConsentBanner({ enabled = true }) {
    const [visible, setVisible] = useState(false);
    const [closing, setClosing] = useState(false);

    useEffect(() => {
        if (!enabled || typeof window === 'undefined') {
            setVisible(false);
            return;
        }
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (!saved) {
                const timer = window.setTimeout(() => setVisible(true), 350);
                return () => window.clearTimeout(timer);
            }
        } catch {
            // If storage is blocked, don't nag endlessly
        }
    }, [enabled]);

    const handleChoice = (choice) => {
        try {
            localStorage.setItem(STORAGE_KEY, choice);
        } catch {
            // Ignore storage errors
        }
        applyGoogleConsent(choice === 'accepted');
        setClosing(true);
        window.setTimeout(() => {
            setVisible(false);
            setClosing(false);
        }, 200);
    };

    if (!enabled || !visible) {
        return null;
    }

    return (
        <div
            role="dialog"
            aria-label="Cookie consent"
            aria-live="polite"
            className={`fixed z-[60] inset-x-3 bottom-[92px] md:bottom-5 md:inset-x-6 pointer-events-none transition-all duration-200 ease-out ${
                closing ? 'opacity-0 translate-y-3' : 'opacity-100 translate-y-0'
            }`}
        >
            <div className="pointer-events-auto max-w-3xl mx-auto rounded-2xl bg-card-bg/95 backdrop-blur-xl border border-card-border shadow-2xl shadow-black/30 px-4 py-3.5 sm:px-5 sm:py-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-5">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-primary-glow/15 border border-primary-glow/25 text-primary-glow flex items-center justify-center shrink-0 mt-0.5">
                            <Cookie className="w-4 h-4" />
                        </div>
                        <p className="text-xs sm:text-[13px] leading-relaxed text-foreground/80">
                            We use cookies for analytics and to support free high-resolution PNG downloads. You can accept or decline non-essential cookies anytime.{' '}
                            <Link
                                href="/privacy"
                                className="text-primary-glow font-medium hover:underline whitespace-nowrap"
                            >
                                Privacy Policy
                            </Link>
                        </p>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => handleChoice('declined')}
                            className="px-3.5 py-2 rounded-xl border border-card-border bg-background/70 text-xs sm:text-[13px] font-semibold text-foreground/75 hover:text-foreground hover:border-foreground/25 transition-colors cursor-pointer"
                        >
                            Decline
                        </button>
                        <button
                            type="button"
                            onClick={() => handleChoice('accepted')}
                            className="px-4 py-2 rounded-xl bg-primary-glow text-white text-xs sm:text-[13px] font-semibold hover:opacity-90 transition-opacity shadow-sm shadow-primary-glow/25 cursor-pointer"
                        >
                            Accept
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
