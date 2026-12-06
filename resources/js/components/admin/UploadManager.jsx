import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { resolveFloatingPosition, getSwapDirectionForSibling } from '@/lib/floatingCollision';
import {
    Loader2,
    CheckCircle2,
    AlertTriangle,
    Minimize2,
    X,
    Square,
    Image as ImageIcon,
    Pencil,
} from 'lucide-react';

function AnimatedCheckIcon({ className = 'w-7 h-7', strokeColor = '#10b981' }) {
    return (
        <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
            <g
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <circle className="upload-check-circle" cx="12" cy="12" r="11" />
                <polyline className="upload-check-mark" points="7 12.5 10 15.5 17 8.5" />
            </g>
        </svg>
    );
}

const UploadManagerContext = createContext(null);

const INITIAL_JOB = {
    active: false,
    status: 'idle', // 'idle' | 'running' | 'completed'
    mode: 'staging', // 'staging' | 'publishing'
    total: 0,
    completed: 0,
    succeeded: 0,
    failed: 0,
    currentFileName: '',
    currentPreview: null,
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR_BYTES = [0x49, 0x48, 0x44, 0x52];
const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);
const AUTO_RETRY_DELAYS_MS = [900, 2200];
const DEFAULT_CONCURRENCY = 3;
const MIN_CONCURRENCY = 1;
const THROTTLE_COOLDOWN_MS = 1200;
const RECOVERY_SUCCESS_STREAK = 4;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${bytes} B`;
}

function isPngFile(file) {
    if (!file) return false;
    if (file.type === 'image/png') return true;
    return String(file.name || '').toLowerCase().endsWith('.png');
}

/**
 * Client-side pre-flight check: format, non-empty size, server limit, and PNG header + IHDR bytes.
 */
async function inspectPngFile(file, uploadLimits) {
    if (!isPngFile(file)) {
        const ext = String(file?.name || '').includes('.')
            ? `.${file.name.split('.').pop()}`
            : 'unknown';
        return {
            ok: false,
            failureCategory: 'format',
            reason: `Unsupported format (${file?.type || ext}). Only PNG (.png) images are allowed.`,
        };
    }

    if (!file.size || file.size <= 0) {
        return {
            ok: false,
            failureCategory: 'corrupt',
            reason: 'File is empty (0 bytes) and cannot be uploaded.',
        };
    }

    const maxBytes = uploadLimits?.effectiveMaxBytes || 0;
    if (maxBytes > 0 && file.size > maxBytes) {
        const limitLabel = uploadLimits?.effectiveMaxLabel || formatBytes(maxBytes);
        return {
            ok: false,
            failureCategory: 'size',
            reason: `File is ${formatBytes(file.size)}, which exceeds the server upload limit (${limitLabel}).`,
        };
    }

    if (typeof file.slice === 'function' && typeof Blob.prototype.arrayBuffer === 'function') {
        try {
            const headerBuffer = await file.slice(0, 24).arrayBuffer();
            const bytes = new Uint8Array(headerBuffer);

            if (bytes.length < 24) {
                return {
                    ok: false,
                    failureCategory: 'corrupt',
                    reason: 'File is too short or truncated to be a valid PNG image.',
                };
            }

            const sigMatches = PNG_SIGNATURE.every((val, i) => bytes[i] === val);
            if (!sigMatches) {
                return {
                    ok: false,
                    failureCategory: 'corrupt',
                    reason: 'Invalid PNG signature — this file may be a renamed JPG/WebP or corrupted.',
                };
            }

            const ihdrMatches = IHDR_BYTES.every((val, i) => bytes[12 + i] === val);
            if (!ihdrMatches) {
                return {
                    ok: false,
                    failureCategory: 'corrupt',
                    reason: 'Corrupted PNG header (missing IHDR chunk).',
                };
            }

            const view = new DataView(headerBuffer);
            const width = view.getUint32(16, false);
            const height = view.getUint32(20, false);
            if (width === 0 || height === 0) {
                return {
                    ok: false,
                    failureCategory: 'corrupt',
                    reason: 'Corrupted PNG dimensions reported in file header.',
                };
            }
        } catch {
            return {
                ok: false,
                failureCategory: 'corrupt',
                reason: 'Could not read PNG file bytes from disk.',
            };
        }
    }

    return { ok: true };
}

function makePreviewUrl(file) {
    if (!file || typeof URL === 'undefined') return null;
    try {
        return URL.createObjectURL(file);
    } catch {
        return null;
    }
}

function revokePreviewUrl(url) {
    if (!url || typeof url !== 'string' || !url.startsWith('blob:')) return;
    try {
        URL.revokeObjectURL(url);
    } catch {
        // Ignore
    }
}

function extractHttpError(status, data, fallback) {
    const serverMsg = data?.error || data?.message;
    if (typeof serverMsg === 'string' && serverMsg.trim() !== '') {
        return serverMsg.trim();
    }
    if (status === 413) return 'File is too large for server upload limit (HTTP 413).';
    if (status === 429) return 'Server rate limit reached while uploading (HTTP 429).';
    if (status === 403) return 'Permission denied — missing upload permission (HTTP 403).';
    if (status === 401) return 'Session expired — please sign in again (HTTP 401).';
    if (status >= 500) return `Server error while processing PNG (HTTP ${status}).`;
    return `${fallback} (HTTP ${status})`;
}

function isTransientFailure(status, isNetworkError) {
    if (isNetworkError) return true;
    return TRANSIENT_STATUS_CODES.has(status);
}

function classifyFailureCategory(status, isNetworkError) {
    if (isNetworkError) return 'network';
    if (status === 413) return 'size';
    if (status === 401 || status === 403) return 'auth';
    if (isTransientFailure(status, false)) return 'transient';
    return 'server';
}

export function UploadManagerProvider({ children, initialUploadLimits = null }) {
    const [job, setJob] = useState(INITIAL_JOB);
    const [isMinimized, setIsMinimized] = useState(false);
    const [failedUploads, setFailedUploads] = useState([]);
    const [uploadLimits, setUploadLimits] = useState(initialUploadLimits);
    const [stopConfirmOpen, setStopConfirmOpen] = useState(false);
    const [lastStagedItems, setLastStagedItems] = useState([]);
    const [batchAiErrors, setBatchAiErrors] = useState([]);

    const queueRef = useRef([]);
    const processingRef = useRef(false);
    const cancelledRef = useRef(false);
    const abortControllerRef = useRef(null);
    const modeRef = useRef('staging');
    const listenersRef = useRef(new Set());
    const failedUploadsRef = useRef([]);
    const uploadLimitsRef = useRef(initialUploadLimits);
    const recentStagedItemsRef = useRef([]);

    // Adaptive concurrency state for batch runs
    const concurrencyRef = useRef(DEFAULT_CONCURRENCY);
    const successStreakRef = useRef(0);
    const throttleUntilRef = useRef(0);

    useEffect(() => {
        failedUploadsRef.current = failedUploads;
    }, [failedUploads]);

    useEffect(() => {
        uploadLimitsRef.current = uploadLimits;
    }, [uploadLimits]);

    const subscribe = useCallback((callbacks) => {
        listenersRef.current.add(callbacks);
        return () => {
            listenersRef.current.delete(callbacks);
        };
    }, []);

    const notifyStaged = useCallback((stagedItem) => {
        listenersRef.current.forEach((cb) => {
            if (typeof cb?.onStaged === 'function') {
                cb.onStaged(stagedItem);
            }
        });
    }, []);

    const notifyPublished = useCallback((publishedId) => {
        listenersRef.current.forEach((cb) => {
            if (typeof cb?.onPublished === 'function') {
                cb.onPublished(publishedId);
            }
        });
    }, []);

    const notifyBatchAiProcessed = useCallback((imageId, updatedImage) => {
        listenersRef.current.forEach((cb) => {
            if (typeof cb?.onBatchAiProcessed === 'function') {
                cb.onBatchAiProcessed(imageId, updatedImage);
            }
        });
    }, []);

    const recordFailedItem = useCallback((entry) => {
        setFailedUploads((prev) => [entry, ...prev]);
    }, []);

    // Warn before full browser tab close/reload only while requests are actively running
    useEffect(() => {
        if (job.status !== 'running') return;
        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [job.status]);

    const performSingleAttempt = useCallback(
        async (item) => {
            if (cancelledRef.current) {
                return { ok: false, aborted: true, status: 0, isNetworkError: false, reason: 'Upload stopped.' };
            }

            const signal = abortControllerRef.current?.signal;

            if (item.kind === 'staging') {
                const formData = new FormData();
                formData.append('file', item.file);
                if (Array.isArray(item.aiHints) && item.aiHints.length > 0) {
                    formData.append('aiHints', JSON.stringify(item.aiHints));
                }

                try {
                    const res = await fetch('/api/upload', {
                        method: 'POST',
                        body: formData,
                        signal,
                    });

                    if (res.ok) {
                        const data = await res.json();
                        const stagedObj = {
                            id: data.image.id,
                            file: item.file,
                            preview: data.image.path,
                            name: data.image.name,
                            tags: [],
                            aiHints: Array.isArray(data.image.aiHints) ? data.image.aiHints : (item.aiHints || []),
                            altText: '',
                            description: '',
                            categoryIds: [],
                            hasMetadata: false,
                            isSelected: false,
                            luminance: data.image.luminance || null,
                            contrastBgDark: data.image.contrastBgDark || null,
                            contrastBgLight: data.image.contrastBgLight || null,
                        };
                        recentStagedItemsRef.current.push(stagedObj);
                        notifyStaged(stagedObj);
                        return { ok: true, serverPreview: data.image?.path || null };
                    }

                    const errBody = await res.json().catch(() => null);
                    return {
                        ok: false,
                        status: res.status,
                        isNetworkError: false,
                        reason: extractHttpError(res.status, errBody, 'Upload rejected by server'),
                    };
                } catch (err) {
                    if (err?.name === 'AbortError' || cancelledRef.current) {
                        return { ok: false, aborted: true, status: 0, isNetworkError: false, reason: 'Upload stopped.' };
                    }
                    return {
                        ok: false,
                        status: 0,
                        isNetworkError: true,
                        reason: err?.message
                            ? `Network error: ${err.message}`
                            : 'Network connection failed or timed out.',
                    };
                }
            }

            if (item.kind === 'publishing') {
                try {
                    const res = await fetch('/api/images/update', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: item.id, status: 'published' }),
                        signal,
                    });

                    if (res.ok) {
                        notifyPublished(item.id);
                        return { ok: true, serverPreview: item.preview || null };
                    }

                    const errBody = await res.json().catch(() => null);
                    return {
                        ok: false,
                        status: res.status,
                        isNetworkError: false,
                        reason: extractHttpError(res.status, errBody, 'Failed to publish image'),
                    };
                } catch (err) {
                    if (err?.name === 'AbortError' || cancelledRef.current) {
                        return { ok: false, aborted: true, status: 0, isNetworkError: false, reason: 'Upload stopped.' };
                    }
                    return {
                        ok: false,
                        status: 0,
                        isNetworkError: true,
                        reason: err?.message
                            ? `Network error: ${err.message}`
                            : 'Network connection failed while publishing.',
                    };
                }
            }

            return { ok: false, status: 0, isNetworkError: false, reason: 'Unsupported upload task.' };
        },
        [notifyPublished, notifyStaged]
    );

    const runItemWithAutoRetry = useCallback(
        async (item) => {
            const displayName = item.name || item.file?.name || 'Untitled PNG';
            const liveObjectUrl =
                item.kind === 'staging' && item.file ? makePreviewUrl(item.file) : null;
            const activeThumb = liveObjectUrl || item.preview || null;

            setJob((prev) => ({
                ...prev,
                currentFileName: displayName,
                currentPreview: activeThumb || prev.currentPreview,
            }));

            let attempt = 0;
            let lastResult = null;

            while (attempt <= AUTO_RETRY_DELAYS_MS.length) {
                if (cancelledRef.current) {
                    if (liveObjectUrl) revokePreviewUrl(liveObjectUrl);
                    return { ok: false, aborted: true };
                }

                lastResult = await performSingleAttempt(item);
                if (lastResult.aborted || cancelledRef.current) {
                    if (liveObjectUrl) revokePreviewUrl(liveObjectUrl);
                    return { ok: false, aborted: true };
                }
                if (lastResult.ok) {
                    if (liveObjectUrl) revokePreviewUrl(liveObjectUrl);
                    return {
                        ok: true,
                        autoRetriesUsed: attempt,
                        serverPreview: lastResult.serverPreview || null,
                    };
                }

                const transient = isTransientFailure(lastResult.status, lastResult.isNetworkError);
                if (transient) {
                    // Throttle concurrency smoothly so shared hosting isn't overwhelmed
                    concurrencyRef.current = MIN_CONCURRENCY;
                    successStreakRef.current = 0;
                    throttleUntilRef.current = Date.now() + THROTTLE_COOLDOWN_MS;
                }

                if (!transient || attempt >= AUTO_RETRY_DELAYS_MS.length) {
                    break;
                }

                await sleep(AUTO_RETRY_DELAYS_MS[attempt]);
                attempt += 1;
            }

            const failedThumb =
                item.kind === 'staging'
                    ? liveObjectUrl || makePreviewUrl(item.file)
                    : item.preview || null;

            const failureCategory = classifyFailureCategory(
                lastResult?.status || 0,
                Boolean(lastResult?.isNetworkError)
            );
            const autoSuffix =
                attempt > 0 ? ` (after ${attempt} automatic ${attempt === 1 ? 'retry' : 'retries'})` : '';

            return {
                ok: false,
                autoRetriesUsed: attempt,
                failedEntry: {
                    id: `fail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    kind: item.kind,
                    file: item.file || null,
                    itemId: item.id || null,
                    name: displayName,
                    size: item.file?.size || 0,
                    previewUrl: failedThumb,
                    reason: `${lastResult?.reason || 'Unknown upload error.'}${autoSuffix}`,
                    failureCategory,
                    attempts: (item.attempts || 0) + attempt + 1,
                    autoRetried: attempt,
                    canRetry: item.kind === 'staging' ? Boolean(item.file) : Boolean(item.id),
                },
            };
        },
        [performSingleAttempt]
    );

    const processQueue = useCallback(async () => {
        if (processingRef.current) return;
        processingRef.current = true;

        concurrencyRef.current = DEFAULT_CONCURRENCY;
        successStreakRef.current = 0;
        throttleUntilRef.current = 0;

        const activeMode = modeRef.current;
        let batchSucceeded = 0;
        let batchFailed = 0;
        let batchAutoRecovered = 0;

        const inFlight = new Set();

        const launchWorker = (item) => {
            const p = runItemWithAutoRetry(item)
                .then((outcome) => {
                    if (outcome.aborted || cancelledRef.current) {
                        return;
                    }

                    if (outcome.ok) {
                        batchSucceeded += 1;
                        if (outcome.autoRetriesUsed > 0) {
                            batchAutoRecovered += 1;
                        }
                        successStreakRef.current += 1;
                        if (
                            successStreakRef.current >= RECOVERY_SUCCESS_STREAK &&
                            concurrencyRef.current < DEFAULT_CONCURRENCY
                        ) {
                            concurrencyRef.current += 1;
                            successStreakRef.current = 0;
                        }
                    } else {
                        batchFailed += 1;
                        successStreakRef.current = 0;
                        recordFailedItem(outcome.failedEntry);
                    }

                    setJob((prev) => ({
                        ...prev,
                        completed: prev.completed + 1,
                        succeeded: prev.succeeded + (outcome.ok ? 1 : 0),
                        failed: prev.failed + (outcome.ok ? 0 : 1),
                        currentPreview: outcome.serverPreview || prev.currentPreview,
                    }));
                })
                .finally(() => {
                    inFlight.delete(p);
                });

            inFlight.add(p);
        };

        while ((!cancelledRef.current && queueRef.current.length > 0) || inFlight.size > 0) {
            while (!cancelledRef.current && queueRef.current.length > 0 && inFlight.size < concurrencyRef.current) {
                const now = Date.now();
                if (throttleUntilRef.current > now) {
                    if (inFlight.size === 0) {
                        await sleep(Math.min(THROTTLE_COOLDOWN_MS, throttleUntilRef.current - now));
                    } else {
                        break;
                    }
                }
                if (cancelledRef.current) break;
                const nextItem = queueRef.current.shift();
                if (nextItem) {
                    launchWorker(nextItem);
                }
            }

            if (inFlight.size > 0) {
                await Promise.race(inFlight);
            }
        }

        processingRef.current = false;
        abortControllerRef.current = null;

        if (cancelledRef.current) {
            cancelledRef.current = false;
            queueRef.current = [];
            setStopConfirmOpen(false);
            setJob(INITIAL_JOB);
            setIsMinimized(false);
            toast.info('Upload stopped.');
            return;
        }

        if (activeMode === 'staging') {
            setLastStagedItems([...recentStagedItemsRef.current]);
        }

        setJob((prev) => ({
            ...prev,
            status: 'completed',
        }));

        if (batchFailed === 0) {
            const recoveredNote =
                batchAutoRecovered > 0
                    ? ` (${batchAutoRecovered} auto-recovered)`
                    : '';
            if (activeMode === 'staging') {
                toast.success(
                    batchSucceeded === 1
                        ? `Image uploaded successfully${recoveredNote}`
                        : `Successfully uploaded all ${batchSucceeded} images!${recoveredNote}`
                );
            } else {
                toast.success(`Successfully published ${batchSucceeded} images!${recoveredNote}`);
            }
        } else {
            const verb = activeMode === 'staging' ? 'Uploaded' : 'Published';
            toast.warning(`${verb} ${batchSucceeded} images. ${batchFailed} failed.`);
        }
    }, [recordFailedItem, runItemWithAutoRetry]);

    const startStagingUpload = useCallback(
        async (files, attemptMap = null, options = {}) => {
            if (!files || files.length === 0) return;
            const startMinimized = Boolean(options?.startMinimized);
            const aiHints = Array.isArray(options?.aiHints)
                ? options.aiHints.map((h) => String(h || '').trim()).filter(Boolean)
                : [];

            const limits = uploadLimitsRef.current;
            const inspections = await Promise.all(
                files.map((file, idx) =>
                    inspectPngFile(file, limits).then((check) => ({
                        file,
                        attempts: attemptMap ? attemptMap[idx] || 0 : 0,
                        check,
                    }))
                )
            );

            const validItems = [];
            const invalidEntries = [];

            inspections.forEach(({ file, attempts, check }) => {
                if (check.ok) {
                    validItems.push({
                        kind: 'staging',
                        file,
                        name: file.name,
                        attempts,
                        aiHints,
                    });
                } else {
                    const previewUrl = String(file?.type || '').startsWith('image/')
                        ? makePreviewUrl(file)
                        : null;
                    invalidEntries.push({
                        id: `fail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                        kind: 'staging',
                        file: null,
                        itemId: null,
                        name: file?.name || 'Invalid file',
                        size: file?.size || 0,
                        previewUrl,
                        reason: check.reason,
                        failureCategory: check.failureCategory || 'format',
                        attempts: attempts + 1,
                        autoRetried: 0,
                        canRetry: false,
                    });
                }
            });

            if (invalidEntries.length > 0) {
                setFailedUploads((prev) => [...invalidEntries, ...prev]);
                toast.error(
                    invalidEntries.length === 1
                        ? `"${invalidEntries[0].name}" failed pre-flight check — see Failed Uploads.`
                        : `${invalidEntries.length} files failed pre-flight checks — see Failed Uploads.`
                );
            }

            if (validItems.length === 0) return;

            if (processingRef.current && modeRef.current === 'staging') {
                queueRef.current.push(...validItems);
                setJob((prev) => ({
                    ...prev,
                    active: true,
                    status: 'running',
                    total: prev.total + validItems.length,
                }));
                toast.info(`Added ${validItems.length} more files to upload queue`);
                return;
            }

            cancelledRef.current = false;
            abortControllerRef.current = new AbortController();
            modeRef.current = 'staging';
            queueRef.current = validItems;
            recentStagedItemsRef.current = [];
            setLastStagedItems([]);

            setJob({
                active: true,
                status: 'running',
                mode: 'staging',
                total: validItems.length,
                completed: 0,
                succeeded: 0,
                failed: 0,
                currentFileName: validItems[0].name,
                currentPreview: null,
            });
            setIsMinimized(startMinimized);

            processQueue();
        },
        [processQueue]
    );

    const startPublishingBatch = useCallback(
        (items) => {
            if (!items || items.length === 0) return;

            const queuedItems = items.map((item) => ({
                kind: 'publishing',
                id: item.id,
                name: item.name,
                preview: item.preview,
                attempts: item.attempts || 0,
            }));

            if (processingRef.current && modeRef.current === 'publishing') {
                queueRef.current.push(...queuedItems);
                setJob((prev) => ({
                    ...prev,
                    active: true,
                    status: 'running',
                    total: prev.total + queuedItems.length,
                }));
                return;
            }

            cancelledRef.current = false;
            abortControllerRef.current = new AbortController();
            modeRef.current = 'publishing';
            queueRef.current = queuedItems;

            setJob({
                active: true,
                status: 'running',
                mode: 'publishing',
                total: queuedItems.length,
                completed: 0,
                succeeded: 0,
                failed: 0,
                currentFileName: queuedItems[0].name,
                currentPreview: queuedItems[0].preview || null,
            });
            setIsMinimized(false);

            processQueue();
        },
        [processQueue]
    );

    const removeFailedUpload = useCallback((failedId) => {
        setFailedUploads((prev) => {
            const target = prev.find((f) => f.id === failedId);
            if (target?.previewUrl) {
                revokePreviewUrl(target.previewUrl);
            }
            return prev.filter((f) => f.id !== failedId);
        });
    }, []);

    const clearFailedUploads = useCallback(() => {
        setFailedUploads((prev) => {
            prev.forEach((f) => {
                if (f.previewUrl) revokePreviewUrl(f.previewUrl);
            });
            return [];
        });
    }, []);

    const retryFailedUpload = useCallback(
        (failedId) => {
            const target = failedUploadsRef.current.find((f) => f.id === failedId);
            if (!target || !target.canRetry) return;

            removeFailedUpload(failedId);

            if (target.kind === 'staging' && target.file) {
                startStagingUpload([target.file], [target.attempts]);
            } else if (target.kind === 'publishing' && target.itemId) {
                startPublishingBatch([
                    {
                        id: target.itemId,
                        name: target.name,
                        preview: target.previewUrl,
                        attempts: target.attempts,
                    },
                ]);
            }
        },
        [removeFailedUpload, startPublishingBatch, startStagingUpload]
    );

    const replaceFailedUpload = useCallback(
        (failedId, newFile) => {
            if (!failedId || !newFile) return;
            removeFailedUpload(failedId);
            startStagingUpload([newFile]);
        },
        [removeFailedUpload, startStagingUpload]
    );

    const retryAllFailedUploads = useCallback(() => {
        const retryableStaging = failedUploadsRef.current.filter(
            (f) => f.canRetry && f.kind === 'staging' && f.file
        );
        const retryablePublishing = failedUploadsRef.current.filter(
            (f) => f.canRetry && f.kind === 'publishing' && f.itemId
        );

        if (retryableStaging.length === 0 && retryablePublishing.length === 0) {
            toast.info('No retryable failed files remain.');
            return;
        }

        const retryIds = new Set([
            ...retryableStaging.map((f) => f.id),
            ...retryablePublishing.map((f) => f.id),
        ]);

        setFailedUploads((prev) => {
            prev.forEach((f) => {
                if (retryIds.has(f.id) && f.previewUrl) {
                    revokePreviewUrl(f.previewUrl);
                }
            });
            return prev.filter((f) => !retryIds.has(f.id));
        });

        if (retryableStaging.length > 0) {
            startStagingUpload(
                retryableStaging.map((f) => f.file),
                retryableStaging.map((f) => f.attempts)
            );
        } else if (retryablePublishing.length > 0) {
            startPublishingBatch(
                retryablePublishing.map((f) => ({
                    id: f.itemId,
                    name: f.name,
                    preview: f.previewUrl,
                    attempts: f.attempts,
                }))
            );
        }
    }, [startPublishingBatch, startStagingUpload]);

    const dismissJob = useCallback(() => {
        if (processingRef.current) return;
        setJob(INITIAL_JOB);
        setIsMinimized(false);
    }, []);

    const stopUpload = useCallback(() => {
        setStopConfirmOpen(false);
        if (!processingRef.current) {
            setJob(INITIAL_JOB);
            setIsMinimized(false);
            return;
        }
        cancelledRef.current = true;
        queueRef.current = [];
        try {
            abortControllerRef.current?.abort();
        } catch {
            // Ignore abort errors
        }
    }, []);

    const requestStopUpload = useCallback(() => {
        if (!processingRef.current) return;
        setStopConfirmOpen(true);
    }, []);

    const startUpdateBatch = useCallback((total, firstName = 'Updating...', firstPreview = null) => {
        if (processingRef.current) return;
        modeRef.current = 'updating';
        setJob({
            active: true,
            status: 'running',
            mode: 'updating',
            total: Math.max(1, Number(total) || 1),
            completed: 0,
            succeeded: 0,
            failed: 0,
            currentFileName: firstName,
            currentPreview: firstPreview,
        });
        setIsMinimized(false);
    }, []);

    const stepUpdateBatch = useCallback(({ completed, succeeded, failed, currentFileName, currentPreview }) => {
        setJob((prev) => ({
            ...prev,
            completed,
            succeeded,
            failed,
            ...(currentFileName !== undefined ? { currentFileName } : {}),
            ...(currentPreview !== undefined ? { currentPreview } : {}),
        }));
    }, []);

    const completeUpdateBatch = useCallback(({ succeeded, failed }) => {
        setJob((prev) => ({
            ...prev,
            status: 'completed',
            completed: prev.total,
            succeeded,
            failed,
        }));
    }, []);

    const startDeleteBatch = useCallback((total, firstName = 'Deleting...', firstPreview = null) => {
        if (processingRef.current) return;
        modeRef.current = 'deleting';
        setJob({
            active: true,
            status: 'running',
            mode: 'deleting',
            total: Math.max(1, Number(total) || 1),
            completed: 0,
            succeeded: 0,
            failed: 0,
            currentFileName: firstName,
            currentPreview: firstPreview,
        });
        setIsMinimized(false);
    }, []);

    const stepDeleteBatch = useCallback(({ completed, succeeded, failed, currentFileName, currentPreview }) => {
        setJob((prev) => ({
            ...prev,
            completed,
            succeeded,
            failed,
            ...(currentFileName !== undefined ? { currentFileName } : {}),
            ...(currentPreview !== undefined ? { currentPreview } : {}),
        }));
    }, []);

    const completeDeleteBatch = useCallback(({ succeeded, failed }) => {
        setJob((prev) => ({
            ...prev,
            status: 'completed',
            completed: prev.total,
            succeeded,
            failed,
        }));
    }, []);

    const startBatchAiJob = useCallback(
        async (items = [], apiKeys = [], settings = {}) => {
            if (processingRef.current) {
                toast.info('Another background batch is already running.');
                return false;
            }
            if (!Array.isArray(items) || items.length === 0) {
                toast.info('No draft images selected for Batch AI.');
                return false;
            }
            if (!Array.isArray(apiKeys) || apiKeys.length === 0) {
                toast.error('No API keys found in vault. Add API keys in Settings > API Keys first.');
                return false;
            }

            const rpmLimit = Math.max(1, Number(settings?.rpmPerKey) || 5);
            const rpdLimit = Math.max(0, Number(settings?.rpdPerKey) || 0);
            const batchMode =
                settings?.mode === 'continuous'
                    ? 'continuous'
                    : settings?.mode === 'sequential'
                    ? 'sequential'
                    : 'single';
            const isContinuous = batchMode === 'continuous';
            const isSequential = batchMode === 'sequential';
            const cooldownSec = Math.max(10, Number(settings?.cooldownSeconds) || 62);

            const workQueue = (
                isContinuous || isSequential ? items : items.slice(0, apiKeys.length * rpmLimit)
            ).map((it) => ({
                ...it,
                retries: 0,
            }));

            if (workQueue.length === 0) return false;

            setBatchAiErrors([]);
            processingRef.current = true;
            cancelledRef.current = false;
            modeRef.current = 'batch_ai';
            const controller = new AbortController();
            abortControllerRef.current = controller;

            const keyStates = apiKeys.map((k) => ({
                id: k.id,
                name: k.name || `Key #${k.id}`,
                usedToday: 0,
                usedThisWave: 0,
                cooldownUntil: 0,
                dailyExhausted: false,
                invalid: false,
            }));
            let rrCursor = 0;

            const pickAvailableKey = () => {
                const now = Date.now();
                // Reset any key whose minute window / cooldown has elapsed
                keyStates.forEach((ks) => {
                    if (ks.cooldownUntil > 0 && now >= ks.cooldownUntil) {
                        ks.usedThisWave = 0;
                        ks.cooldownUntil = 0;
                    }
                });

                if (isSequential) {
                    // Sequential mode: stick to the first non-exhausted key until it hits RPM (rotates for 60s) or RPD (exhausted)
                    for (let i = 0; i < keyStates.length; i++) {
                        const ks = keyStates[i];
                        if (
                            !ks.invalid &&
                            !ks.dailyExhausted &&
                            ks.usedThisWave < rpmLimit &&
                            (rpdLimit === 0 || ks.usedToday < rpdLimit) &&
                            now >= ks.cooldownUntil
                        ) {
                            return ks;
                        }
                    }
                    return null;
                }

                for (let offset = 0; offset < keyStates.length; offset++) {
                    const idx = (rrCursor + offset) % keyStates.length;
                    const ks = keyStates[idx];
                    if (
                        !ks.invalid &&
                        !ks.dailyExhausted &&
                        ks.usedThisWave < rpmLimit &&
                        (rpdLimit === 0 || ks.usedToday < rpdLimit) &&
                        now >= ks.cooldownUntil
                    ) {
                        rrCursor = (idx + 1) % keyStates.length;
                        return ks;
                    }
                }
                return null;
            };

            const recordBatchError = (item, keyState, status, errorType, message) => {
                setBatchAiErrors((prev) => [
                    ...prev,
                    {
                        id: `${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                        imageId: item.id,
                        imageName: item.name || `Image #${item.id}`,
                        apiKeyName: keyState?.name || 'Unknown Key',
                        httpStatus: status,
                        errorType: errorType || 'other',
                        message: message || 'Unknown error',
                        timestamp: new Date().toLocaleTimeString(),
                    },
                ]);
            };

            const total = workQueue.length;
            let completed = 0;
            let succeeded = 0;
            let failed = 0;

            setJob({
                active: true,
                status: 'running',
                mode: 'batch_ai',
                total,
                completed: 0,
                succeeded: 0,
                failed: 0,
                currentFileName: workQueue[0]?.name || 'Starting Batch AI...',
                currentPreview: workQueue[0]?.preview || null,
                cooldownRemaining: 0,
            });
            setIsMinimized(false);

            const pending = [...workQueue];
            let activeWorkers = 0;

            const waitWithCountdown = async (seconds) => {
                for (let rem = seconds; rem > 0; rem--) {
                    if (cancelledRef.current) return;
                    setJob((prev) => ({
                        ...prev,
                        cooldownRemaining: rem,
                        currentFileName: `Waiting ${rem}s for rate-limit reset...`,
                    }));
                    await new Promise((r) => setTimeout(r, 1000));
                }
                setJob((prev) => ({ ...prev, cooldownRemaining: 0 }));
            };

            try {
                while (pending.length > 0 && !cancelledRef.current) {
                    const anyUsableKey = keyStates.some(
                        (k) => !k.invalid && !k.dailyExhausted && (rpdLimit === 0 || k.usedToday < rpdLimit)
                    );
                    if (!anyUsableKey) {
                        toast.error('All API keys reached their daily limit or are invalid.');
                        break;
                    }

                    const batchPromises = [];
                    const maxConcurrency = isSequential ? 1 : Math.min(3, pending.length);

                    while (activeWorkers + batchPromises.length < maxConcurrency && pending.length > 0) {
                        const keyState = pickAvailableKey();
                        if (!keyState) break;

                        const item = pending.shift();
                        keyState.usedThisWave += 1;
                        keyState.usedToday += 1;
                        if (keyState.usedThisWave >= rpmLimit && keyState.cooldownUntil === 0) {
                            keyState.cooldownUntil = Date.now() + cooldownSec * 1000;
                        }

                        const p = (async () => {
                            activeWorkers += 1;
                            setJob((prev) => ({
                                ...prev,
                                currentFileName: item.name || `Image #${item.id}`,
                                currentPreview: item.preview || prev.currentPreview,
                            }));

                            try {
                                const res = await fetch('/api/images/batch-ai-process', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        imageId: item.id,
                                        apiKeyId: keyState.id,
                                    }),
                                    signal: controller.signal,
                                });
                                const data = await res.json().catch(() => ({}));

                                if (res.ok && data?.success) {
                                    succeeded += 1;
                                    completed += 1;
                                    notifyBatchAiProcessed(item.id, data.image);
                                } else {
                                    const errType = data?.errorType || 'other';
                                    const errMsg = data?.error || data?.message || `HTTP ${res.status} error`;
                                    recordBatchError(item, keyState, res.status, errType, errMsg);

                                    const maxKeyRetries = Math.max(2, keyStates.length + 1);
                                    if (errType === 'rate_limit_minute' || errType === 'busy') {
                                        const waitSec = Math.max(10, Number(data?.retrySeconds) || cooldownSec);
                                        keyState.cooldownUntil = Date.now() + waitSec * 1000;
                                        keyState.usedThisWave = rpmLimit;
                                        if (item.retries < maxKeyRetries && !cancelledRef.current) {
                                            item.retries += 1;
                                            pending.unshift(item);
                                        } else {
                                            failed += 1;
                                            completed += 1;
                                        }
                                    } else if (errType === 'rate_limit_day' || errType === 'quota_exceeded') {
                                        keyState.dailyExhausted = true;
                                        if (item.retries < maxKeyRetries && !cancelledRef.current) {
                                            item.retries += 1;
                                            pending.unshift(item);
                                        } else {
                                            failed += 1;
                                            completed += 1;
                                        }
                                    } else if (errType === 'invalid_key' || errType === 'unavailable_model') {
                                        keyState.invalid = true;
                                        if (item.retries < maxKeyRetries && !cancelledRef.current) {
                                            item.retries += 1;
                                            pending.unshift(item);
                                        } else {
                                            failed += 1;
                                            completed += 1;
                                        }
                                    } else {
                                        failed += 1;
                                        completed += 1;
                                    }
                                }
                            } catch (err) {
                                if (err?.name !== 'AbortError') {
                                    recordBatchError(item, keyState, 0, 'network', err?.message || 'Network or request failure');
                                    failed += 1;
                                    completed += 1;
                                }
                            } finally {
                                activeWorkers -= 1;
                                setJob((prev) => ({
                                    ...prev,
                                    completed,
                                    succeeded,
                                    failed,
                                }));
                            }
                        })();

                        batchPromises.push(p);
                    }

                    if (batchPromises.length > 0) {
                        await Promise.all(batchPromises);
                        continue;
                    }

                    // No key available right now
                    if (!isContinuous && !isSequential) {
                        break;
                    }

                    // In sequential mode, if keys are only cooling down, wait for earliest cooldown; in continuous mode wait full cooldownSec
                    let waitSec = cooldownSec;
                    if (isSequential) {
                        const now = Date.now();
                        const cooling = keyStates
                            .filter((k) => !k.invalid && !k.dailyExhausted && k.cooldownUntil > now)
                            .map((k) => Math.ceil((k.cooldownUntil - now) / 1000));
                        if (cooling.length === 0) break;
                        waitSec = Math.max(5, Math.min(...cooling));
                    }

                    await waitWithCountdown(waitSec);
                    const now = Date.now();
                    keyStates.forEach((ks) => {
                        if (now >= ks.cooldownUntil) {
                            ks.usedThisWave = 0;
                            ks.cooldownUntil = 0;
                        }
                    });
                }
            } finally {
                processingRef.current = false;
                abortControllerRef.current = null;
                const finalDone = completed;
                setJob((prev) => ({
                    ...prev,
                    status: 'completed',
                    completed: prev.total > 0 ? Math.max(finalDone, prev.total) : prev.total,
                    succeeded,
                    failed,
                    cooldownRemaining: 0,
                }));

                if (cancelledRef.current) {
                    toast.info(`Batch AI stopped (${succeeded} enriched).`);
                } else if (succeeded > 0 && failed === 0) {
                    toast.success(`Batch AI complete: ${succeeded} ${succeeded === 1 ? 'image' : 'images'} enriched and saved as drafts.`);
                } else if (succeeded > 0) {
                    toast.warning(`Batch AI finished: ${succeeded} enriched, ${failed} failed.`);
                } else if (failed > 0) {
                    toast.error(`Batch AI failed for ${failed} ${failed === 1 ? 'image' : 'images'}. Check Error Log.`);
                }
            }

            return true;
        },
        [notifyBatchAiProcessed]
    );

    const startThumbRegenJob = useCallback(async () => {
        if (processingRef.current) {
            toast.info('Another background batch is already running.');
            return false;
        }

        processingRef.current = true;
        cancelledRef.current = false;
        modeRef.current = 'thumbs';
        const controller = new AbortController();
        abortControllerRef.current = controller;

        let offset = 0;
        let total = 0;
        let completed = 0;
        let generated = 0;
        let skipped = 0;

        setJob({
            active: true,
            status: 'running',
            mode: 'thumbs',
            total: 1,
            completed: 0,
            succeeded: 0,
            failed: 0,
            currentFileName: 'Regenerating 400px thumbnails...',
            currentPreview: null,
            cooldownRemaining: 0,
        });
        setIsMinimized(false);

        try {
            while (!cancelledRef.current) {
                const res = await fetch('/api/images/regenerate-thumbs', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ offset, limit: 20 }),
                    signal: controller.signal,
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data?.success) {
                    toast.error(data?.error || 'Failed to regenerate thumbnails.');
                    break;
                }

                total = Number(data.total || 0);
                completed += Number(data.processed || 0);
                generated += Number(data.generated || 0);
                skipped += Number(data.skipped || 0);
                offset = Number(data.nextOffset || offset + 20);

                setJob((prev) => ({
                    ...prev,
                    total: Math.max(1, total),
                    completed: Math.min(Math.max(1, total), completed),
                    succeeded: generated,
                    failed: skipped,
                    currentFileName: `Regenerating 400px thumbnails...`,
                    currentPreview: data.lastPreview || prev.currentPreview,
                }));

                if (data.done || total === 0) break;
            }
        } catch (err) {
            if (err?.name !== 'AbortError') {
                toast.error('An error occurred while regenerating thumbnails.');
            }
        } finally {
            processingRef.current = false;
            abortControllerRef.current = null;
            setJob((prev) => ({
                ...prev,
                status: 'completed',
                total: Math.max(1, total || prev.total),
                completed: cancelledRef.current ? completed : Math.max(1, total || prev.total),
                succeeded: generated,
                failed: skipped,
            }));

            if (cancelledRef.current) {
                toast.info(`Thumbnail regeneration stopped (${generated} regenerated).`);
            } else if (total > 0) {
                toast.success(`Regenerated ${generated} WebP thumbnail${generated === 1 ? '' : 's'} at 400px.`);
            } else {
                toast.info('No images found in catalog.');
            }
        }

        return true;
    }, []);

    return (
        <UploadManagerContext.Provider
            value={{
                job,
                isMinimized,
                setIsMinimized,
                lastStagedItems,
                failedUploads,
                batchAiErrors,
                clearBatchAiErrors: () => setBatchAiErrors([]),
                uploadLimits,
                setUploadLimits,
                startStagingUpload,
                startPublishingBatch,
                startUpdateBatch,
                stepUpdateBatch,
                completeUpdateBatch,
                startDeleteBatch,
                stepDeleteBatch,
                completeDeleteBatch,
                startBatchAiJob,
                startThumbRegenJob,
                retryFailedUpload,
                replaceFailedUpload,
                retryAllFailedUploads,
                removeFailedUpload,
                clearFailedUploads,
                dismissJob,
                requestStopUpload,
                stopUpload,
                stopConfirmOpen,
                setStopConfirmOpen,
                subscribe,
            }}
        >
            {children}
        </UploadManagerContext.Provider>
    );
}

export function useUploadManager() {
    const ctx = useContext(UploadManagerContext);
    if (!ctx) {
        throw new Error('useUploadManager must be used within UploadManagerProvider');
    }
    return ctx;
}

export function FloatingUploadTracker() {
    const {
        job,
        isMinimized,
        setIsMinimized,
        lastStagedItems,
        dismissJob,
        requestStopUpload,
        stopUpload,
        stopConfirmOpen,
        setStopConfirmOpen,
    } = useUploadManager();

    const containerRef = useRef(null);
    const dragRef = useRef(null);
    const homePosRef = useRef(null);
    const dragSideRef = useRef(null);
    const suppressClickRef = useRef(false);
    const closeTimerRef = useRef(null);
    const remainingMsRef = useRef(0);
    const totalMsRef = useRef(4500);
    const [pos, setPos] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isHovered, setIsHovered] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const [countdownProgress, setCountdownProgress] = useState(100);
    const [safeMinY, setSafeMinY] = useState(16);
    const [isMobileViewport, setIsMobileViewport] = useState(
        () => typeof window !== 'undefined' && window.innerWidth < 640
    );

    const triggerSmoothClose = useCallback(() => {
        if (closeTimerRef.current) return;
        setIsClosing(true);
        closeTimerRef.current = window.setTimeout(() => {
            closeTimerRef.current = null;
            dismissJob();
            setIsClosing(false);
        }, 280);
    }, [dismissJob]);

    // Reset closing state when a new job becomes active or running
    useEffect(() => {
        if (!job.active || job.status === 'running') {
            if (closeTimerRef.current) {
                window.clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
            }
            setIsClosing(false);
            setCountdownProgress(100);
            const dur = job.mode === 'staging' ? 5500 : 4500;
            totalMsRef.current = dur;
            remainingMsRef.current = dur;
        }
    }, [job.active, job.status, job.mode]);

    // Initialize reverse countdown when job reaches completed
    useEffect(() => {
        if (job.active && job.status === 'completed') {
            const dur = job.mode === 'staging' ? 5500 : 4500;
            totalMsRef.current = dur;
            remainingMsRef.current = dur;
            setCountdownProgress(100);
        }
    }, [job.active, job.status, job.mode]);

    // Reverse countdown loop (pauses while hovered or dragging)
    useEffect(() => {
        if (!job.active || job.status !== 'completed' || isHovered || isDragging || isClosing) {
            return;
        }

        let rafId = null;
        let lastTs = performance.now();

        const tick = (now) => {
            const dt = now - lastTs;
            lastTs = now;
            remainingMsRef.current = Math.max(0, remainingMsRef.current - dt);
            const pct = (remainingMsRef.current / Math.max(1, totalMsRef.current)) * 100;
            setCountdownProgress(pct);

            if (remainingMsRef.current <= 0) {
                triggerSmoothClose();
                return;
            }
            rafId = window.requestAnimationFrame(tick);
        };

        rafId = window.requestAnimationFrame(tick);
        return () => {
            if (rafId !== null) window.cancelAnimationFrame(rafId);
        };
    }, [job.active, job.status, isHovered, isDragging, isClosing, triggerSmoothClose]);

    useEffect(() => {
        return () => {
            if (closeTimerRef.current) {
                window.clearTimeout(closeTimerRef.current);
            }
        };
    }, []);

    const getBounds = useCallback((minimized) => {
        if (typeof window === 'undefined') {
            return {
                margin: 12,
                width: minimized ? 64 : 344,
                height: minimized ? 64 : 88,
                vw: 1024,
                vh: 768,
                minY: 16,
                maxY: 680,
            };
        }
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const margin = vw < 640 ? 12 : 20;
        const width = minimized ? 64 : vw < 640 ? vw - 24 : Math.min(344, vw - 24);
        const height = minimized ? 64 : 88;

        let minY = vw < 640 ? 16 : 20;
        const stickies = document.querySelectorAll('.sticky');
        stickies.forEach((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            if (rect.top <= 28 && rect.bottom > 0 && rect.top < vh / 2) {
                const style = window.getComputedStyle(el);
                if (style.position === 'sticky' || style.position === '-webkit-sticky') {
                    minY = Math.max(minY, Math.ceil(rect.bottom) + 10);
                }
            }
        });

        let maxY = vh - height - margin;
        const mobileNav = document.querySelector('.mobile-pill-nav');
        if (mobileNav) {
            const navRect = mobileNav.getBoundingClientRect();
            if (navRect.width > 0 && navRect.height > 0 && navRect.top > vh / 2) {
                maxY = Math.min(maxY, Math.floor(navRect.top) - 12 - height);
            }
        }
        const mobileSheet = document.querySelector('[data-testid="admin-mobile-sheet"]');
        if (mobileSheet) {
            const sheetRect = mobileSheet.getBoundingClientRect();
            if (sheetRect.width > 0 && sheetRect.height > 0) {
                maxY = Math.min(maxY, Math.floor(sheetRect.top) - 12 - height);
            }
        }
        maxY = Math.max(minY, maxY);

        return { margin, width, height, vw, vh, minY, maxY };
    }, []);

    // Reset custom position when job is dismissed/inactive
    useEffect(() => {
        if (!job.active) {
            homePosRef.current = null;
            setPos(null);
            setIsDragging(false);
        }
    }, [job.active]);

    // Listen for live 50%-threshold swap requests from the Minimized Bulk Edit Dock
    useEffect(() => {
        if (!job.active) return;

        const handleSwap = (e) => {
            if (e.detail?.target !== 'upload' || isDragging) return;
            const { side, draggedRect } = e.detail;
            const { margin, width, height, vw, minY, maxY } = getBounds(isMinimized);
            const maxX = Math.max(margin, vw - width - margin);

            const rect = containerRef.current?.getBoundingClientRect();
            const currentX = homePosRef.current
                ? Math.min(Math.max(homePosRef.current.x, margin), maxX)
                : rect
                ? Math.min(Math.max(rect.left, margin), maxX)
                : maxX;

            const rawTargetY =
                side === 'above'
                    ? Math.floor(draggedRect.top) - 10 - height
                    : Math.ceil(draggedRect.bottom) + 10;
            const targetY = Math.min(Math.max(rawTargetY, minY), maxY);

            const nextPos = { x: currentX, y: targetY };
            homePosRef.current = nextPos;
            setPos(nextPos);
        };

        window.addEventListener('floating-widget-swap', handleSwap);
        return () => window.removeEventListener('floating-widget-swap', handleSwap);
    }, [job.active, isMinimized, isDragging, getBounds]);

    // Track sticky bars, mobile nav & open submenus on scroll, resize, DOM changes, or minimize/expand
    useEffect(() => {
        if (!job.active) return;

        let rafId = null;
        let settleTimer = null;
        const syncBounds = () => {
            const { margin, width, height, vw, minY, maxY } = getBounds(isMinimized);
            setSafeMinY((prev) => (prev === minY ? prev : minY));

            if (isDragging || !homePosRef.current) return;

            const maxX = Math.max(margin, vw - width - margin);
            const anchor = homePosRef.current;
            const resolved = resolveFloatingPosition({
                rawX: anchor.x,
                rawY: anchor.y,
                width,
                height,
                minX: margin,
                maxX,
                minY,
                maxY,
                otherSelector: '[data-bulk-dock="true"][aria-hidden="false"]',
            });
            const nextX = isMinimized
                ? resolved.x + width / 2 < vw / 2
                    ? margin
                    : maxX
                : resolved.x;
            setPos((prev) => {
                if (prev && prev.x === nextX && prev.y === resolved.y) return prev;
                return { x: nextX, y: resolved.y };
            });
        };

        const scheduleSync = () => {
            if (rafId === null) {
                rafId = window.requestAnimationFrame(() => {
                    rafId = null;
                    syncBounds();
                });
            }
            if (settleTimer !== null) window.clearTimeout(settleTimer);
            settleTimer = window.setTimeout(syncBounds, 230);
        };

        syncBounds();
        window.addEventListener('scroll', scheduleSync, { passive: true, capture: true });
        window.addEventListener('resize', scheduleSync);
        const observer = new MutationObserver(scheduleSync);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['style', 'class'],
        });

        return () => {
            if (rafId !== null) window.cancelAnimationFrame(rafId);
            if (settleTimer !== null) window.clearTimeout(settleTimer);
            window.removeEventListener('scroll', scheduleSync, { capture: true });
            window.removeEventListener('resize', scheduleSync);
            observer.disconnect();
        };
    }, [job.active, isMinimized, isDragging, getBounds]);

    const handlePointerDown = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        // Do not hijack clicks on action buttons (Stop, Minimize, Close)
        if (e.target.closest('button[data-no-drag="true"]')) return;
        if (!containerRef.current) return;

        const rect = containerRef.current.getBoundingClientRect();
        const otherEl = document.querySelector('[data-bulk-dock="true"][aria-hidden="false"]');
        if (otherEl) {
            const otherRect = otherEl.getBoundingClientRect();
            dragSideRef.current =
                rect.top + rect.height / 2 <= otherRect.top + otherRect.height / 2
                    ? 'above'
                    : 'below';
        } else {
            dragSideRef.current = null;
        }

        dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origX: rect.left,
            origY: rect.top,
            hasMoved: false,
        };
        suppressClickRef.current = false;
    };

    useEffect(() => {
        const handlePointerMove = (e) => {
            const d = dragRef.current;
            if (!d || e.pointerId !== d.pointerId) return;

            const dx = e.clientX - d.startX;
            const dy = e.clientY - d.startY;
            if (!d.hasMoved && Math.hypot(dx, dy) > 5) {
                d.hasMoved = true;
                suppressClickRef.current = true;
                setIsDragging(true);
            }
            if (!d.hasMoved) return;

            const { margin, width, height, vw, minY, maxY } = getBounds(isMinimized);
            const maxX = Math.max(margin, vw - width - margin);
            const nextX = Math.min(Math.max(d.origX + dx, margin), maxX);
            const nextY = Math.min(Math.max(d.origY + dy, minY), maxY);
            setPos({ x: nextX, y: nextY });

            const otherEl = document.querySelector('[data-bulk-dock="true"][aria-hidden="false"]');
            const draggedRect = { left: nextX, right: nextX + width, top: nextY, bottom: nextY + height, width, height };
            if (otherEl && !dragSideRef.current) {
                const otherRect = otherEl.getBoundingClientRect();
                dragSideRef.current =
                    nextY + height / 2 <= otherRect.top + otherRect.height / 2 ? 'above' : 'below';
            }
            const swapDir = getSwapDirectionForSibling({
                draggedRect,
                otherEl,
                currentDragSide: dragSideRef.current,
            });
            if (swapDir) {
                dragSideRef.current = swapDir === 'above' ? 'below' : 'above';
                window.dispatchEvent(
                    new CustomEvent('floating-widget-swap', {
                        detail: { target: 'bulk', side: swapDir, draggedRect },
                    })
                );
            }
        };

        const handlePointerUp = (e) => {
            const d = dragRef.current;
            if (!d || e.pointerId !== d.pointerId) return;
            dragRef.current = null;
            dragSideRef.current = null;
            setIsDragging(false);

            if (d.hasMoved) {
                const { margin, width, height, vw, minY, maxY } = getBounds(isMinimized);
                const dx = e.clientX - d.startX;
                const dy = e.clientY - d.startY;
                const maxX = Math.max(margin, vw - width - margin);
                const rawX = d.origX + dx;
                const rawY = d.origY + dy;
                const targetX = isMinimized
                    ? Math.min(Math.max(rawX, margin), maxX) + width / 2 < vw / 2
                        ? margin
                        : maxX
                    : rawX;

                const finalPos = resolveFloatingPosition({
                    rawX: targetX,
                    rawY,
                    width,
                    height,
                    minX: margin,
                    maxX,
                    minY,
                    maxY,
                    otherSelector: '[data-bulk-dock="true"][aria-hidden="false"]',
                });
                homePosRef.current = finalPos;
                setPos(finalPos);

                // Prevent click event on minimized button right after drag release
                setTimeout(() => {
                    suppressClickRef.current = false;
                }, 80);
            }
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
        window.addEventListener('pointercancel', handlePointerUp);
        return () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
            window.removeEventListener('pointercancel', handlePointerUp);
        };
    }, [isMinimized, getBounds]);

    const confirmModal = stopConfirmOpen ? (
        <div
            className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
            onClick={() => setStopConfirmOpen(false)}
        >
            <div
                className="w-full max-w-sm rounded-2xl bg-card-bg border border-card-border shadow-2xl p-5 space-y-4 animate-in zoom-in-95 duration-150"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 shrink-0">
                        <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-foreground">Stop Uploading?</h3>
                        <p className="text-xs text-foreground/65 mt-1 leading-relaxed">
                            Are you sure you want to stop the current upload? Any remaining files in the queue will be cancelled.
                        </p>
                    </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={() => setStopConfirmOpen(false)}
                        className="h-8 px-3.5 rounded-lg bg-card-header-bg border border-card-border text-xs font-bold text-foreground/80 hover:text-foreground cursor-pointer transition-colors"
                    >
                        Keep Uploading
                    </button>
                    <button
                        type="button"
                        onClick={stopUpload}
                        className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors"
                    >
                        Yes, Stop Upload
                    </button>
                </div>
            </div>
        </div>
    ) : null;

    if (!job.active) return confirmModal;

    const percent = job.total > 0 ? Math.min(100, Math.round((job.completed / job.total) * 100)) : 0;
    const isRunning = job.status === 'running';
    const isCompleted = job.status === 'completed';
    const hasErrors = job.failed > 0;
    const allFailed = isCompleted && job.succeeded === 0 && job.failed > 0;

    // Circular progress ring math (r = 25 -> circumference = ~157.08)
    // While running: fills forward (0 -> 100%). When completed: drains in reverse (100% -> 0%).
    const radius = 25;
    const circumference = 2 * Math.PI * radius;
    const displayRingPercent = isCompleted ? countdownProgress : percent;
    const strokeDashoffset = circumference - (displayRingPercent / 100) * circumference;

    const ringColor = isRunning
        ? job.mode === 'deleting'
            ? '#f43f5e'
            : job.mode === 'batch_ai'
            ? '#8b5cf6'
            : '#3b82f6'
        : hasErrors
            ? '#f59e0b'
            : '#10b981';

    const titleText = isRunning
        ? job.currentFileName ||
          (job.mode === 'staging'
              ? 'Uploading...'
              : job.mode === 'updating'
              ? 'Updating...'
              : job.mode === 'deleting'
              ? 'Deleting...'
              : job.mode === 'batch_ai'
              ? 'AI Generating...'
              : job.mode === 'thumbs'
              ? 'Regenerating 400px thumbnails...'
              : 'Publishing...')
        : job.mode === 'staging'
            ? 'Upload complete'
            : job.mode === 'updating'
            ? 'Updates saved'
            : job.mode === 'deleting'
            ? 'Deletion complete'
            : job.mode === 'batch_ai'
            ? 'Batch AI complete'
            : job.mode === 'thumbs'
            ? 'Thumbnails regenerated'
            : 'Publishing complete';

    const countSummary = isRunning
        ? `${job.completed} / ${job.total} ${
              job.mode === 'staging'
                  ? 'uploading'
                  : job.mode === 'updating'
                  ? 'updating'
                  : job.mode === 'deleting'
                  ? 'deleting'
                  : job.mode === 'batch_ai'
                  ? 'AI generating'
                  : job.mode === 'thumbs'
                  ? 'regenerating'
                  : 'publishing'
          }${job.failed > 0 ? ` · ${job.failed} failed` : ''}`
        : job.mode === 'updating'
        ? `${job.succeeded} updated${job.failed > 0 ? ` · ${job.failed} failed` : ''}`
        : job.mode === 'deleting'
        ? `${job.succeeded} deleted${job.failed > 0 ? ` · ${job.failed} failed` : ''}`
        : job.mode === 'batch_ai'
        ? `${job.succeeded} enriched${job.failed > 0 ? ` · ${job.failed} failed` : ''}`
        : job.mode === 'thumbs'
        ? `${job.succeeded} regenerated${job.failed > 0 ? ` · ${job.failed} skipped` : ''}`
        : job.mode === 'publishing'
        ? `${job.succeeded} published${job.failed > 0 ? ` · ${job.failed} failed` : ''}`
        : `${job.succeeded} uploaded${job.failed > 0 ? ` · ${job.failed} failed` : ''}`;

    const handleOpenBulkEditForStaged = (e) => {
        e.stopPropagation();
        if (lastStagedItems.length > 0) {
            window.dispatchEvent(
                new CustomEvent('png101:open-bulk-edit-staged', {
                    detail: { items: lastStagedItems },
                })
            );
        }
        triggerSmoothClose();
    };

    const canAddMetadata =
        job.mode === 'staging' && isCompleted && job.succeeded > 0 && lastStagedItems.length > 0;

    return (
        <>
            {confirmModal}
            <div
                ref={containerRef}
                data-upload-tracker="true"
                onPointerDown={handlePointerDown}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                className={`fixed z-[60] select-none touch-none ${pos ? '' : 'right-3 sm:top-auto sm:bottom-5 sm:right-5'
                    } ${isClosing ? 'opacity-0 scale-90 translate-y-2 pointer-events-none' : 'opacity-100 scale-100 translate-y-0'}`}
                style={{
                    ...(pos
                        ? { left: `${pos.x}px`, top: `${pos.y}px` }
                        : isMobileViewport
                            ? { top: `${safeMinY}px` }
                            : {}),
                    width: isMinimized
                        ? '64px'
                        : isMobileViewport
                        ? 'calc(100vw - 24px)'
                        : '344px',
                    height: isMinimized ? '64px' : '88px',
                    borderRadius: isMinimized ? '9999px' : '16px',
                    transformOrigin: 'center center',
                    transition: isDragging
                        ? 'none'
                        : 'left 280ms cubic-bezier(0.22, 1, 0.36, 1), top 280ms cubic-bezier(0.22, 1, 0.36, 1), width 340ms cubic-bezier(0.22, 1, 0.36, 1), height 340ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 300ms ease',
                }}
            >
                {isMinimized && isRunning && (
                    <button
                        type="button"
                        data-no-drag="true"
                        onClick={(e) => {
                            e.stopPropagation();
                            requestStopUpload();
                        }}
                        title="Stop upload"
                        aria-label="Stop upload"
                        className="absolute -top-1.5 -right-1.5 z-20 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white border border-white/25 shadow-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110 active:scale-95"
                    >
                        <Square className="w-2.5 h-2.5 fill-current" />
                    </button>
                )}
                <div
                    className={`relative w-full h-full overflow-hidden border backdrop-blur-xl shadow-2xl ${isMinimized
                            ? 'rounded-full bg-slate-900/95 border-white/15 shadow-blue-500/20 hover:scale-105 active:scale-95 cursor-grab active:cursor-grabbing'
                            : 'rounded-2xl bg-card-bg/95 border-card-border shadow-black/45 cursor-grab active:cursor-grabbing'
                        }`}
                    style={{
                        transition:
                            'transform 200ms ease, border-radius 340ms cubic-bezier(0.22, 1, 0.36, 1), background-color 250ms ease',
                    }}
                    onClick={
                        isMinimized
                            ? () => {
                                if (suppressClickRef.current) return;
                                setIsMinimized(false);
                            }
                            : undefined
                    }
                    title={isMinimized ? `Click to expand (${percent}% · ${job.completed}/${job.total})` : undefined}
                    role={isMinimized ? 'button' : undefined}
                    aria-label={isMinimized ? `Expand upload progress (${percent}%)` : undefined}
                >
                    {/* Minimized Circular Progress Ring */}
                    <div
                        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ${isMinimized
                                ? 'opacity-100 scale-100 delay-75'
                                : 'opacity-0 scale-50 pointer-events-none'
                            }`}
                    >
                        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                            <circle
                                cx="32"
                                cy="32"
                                r={radius}
                                fill="none"
                                stroke="rgba(148, 163, 184, 0.22)"
                                strokeWidth="4.5"
                            />
                            <circle
                                cx="32"
                                cy="32"
                                r={radius}
                                fill="none"
                                stroke={ringColor}
                                strokeWidth="4.5"
                                strokeLinecap="round"
                                strokeDasharray={circumference}
                                strokeDashoffset={strokeDashoffset}
                                style={{
                                    transition: isCompleted
                                        ? 'stroke 250ms ease'
                                        : 'stroke-dashoffset 280ms ease-out, stroke 250ms ease',
                                }}
                            />
                        </svg>
                        {isCompleted ? (
                            allFailed ? (
                                <AlertTriangle className="absolute w-6 h-6 text-amber-400" />
                            ) : (
                                <AnimatedCheckIcon className="absolute w-7 h-7" strokeColor="#10b981" />
                            )
                        ) : (
                            <span className="absolute text-xs font-extrabold text-white tabular-nums">
                                {percent}%
                            </span>
                        )}
                    </div>

                    {/* Compact Rectangular Popup View */}
                    <div
                        className={`w-full h-full px-3 py-2.5 flex items-center gap-3 transition-all duration-300 ${isMinimized
                                ? 'opacity-0 scale-90 pointer-events-none'
                                : 'opacity-100 scale-100 delay-75'
                            }`}
                    >
                        {/* Small Image Thumbnail or Animated Completion Checkmark */}
                        <div
                            className={`relative w-14 h-14 rounded-xl border flex items-center justify-center overflow-hidden flex-shrink-0 transition-colors ${
                                isCompleted && !allFailed
                                    ? 'bg-emerald-500/10 border-emerald-500/30'
                                    : allFailed
                                    ? 'bg-amber-500/10 border-amber-500/30'
                                    : 'bg-background/80 border-card-border'
                            }`}
                        >
                            {isCompleted ? (
                                allFailed ? (
                                    <AlertTriangle className="w-7 h-7 text-amber-400" />
                                ) : (
                                    <AnimatedCheckIcon className="w-8 h-8" strokeColor="#10b981" />
                                )
                            ) : (
                                <>
                                    {job.currentPreview ? (
                                        <img
                                            src={job.currentPreview}
                                            alt={job.currentFileName || 'Uploading preview'}
                                            className="w-full h-full object-contain p-1"
                                        />
                                    ) : (
                                        <ImageIcon className="w-6 h-6 text-foreground/35" />
                                    )}
                                    <div className="absolute bottom-0.5 right-0.5 rounded-full bg-background/90 p-0.5 border border-card-border">
                                        <Loader2 className="w-3 h-3 text-primary-glow animate-spin" />
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Right Column: Name + Progress Bar + Counts */}
                        <div className="flex-1 min-w-0 h-14 flex flex-col justify-between">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-foreground truncate">
                                    {titleText}
                                </span>

                                <div className="flex items-center gap-0.5 flex-shrink-0">
                                    {isRunning && (job.mode === 'staging' || job.mode === 'publishing' || job.mode === 'batch_ai' || job.mode === 'thumbs') && (
                                        <button
                                            type="button"
                                            data-no-drag="true"
                                            onClick={requestStopUpload}
                                            className="p-1 rounded-md text-rose-500/80 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                                            title="Stop upload"
                                            aria-label="Stop upload"
                                        >
                                            <Square className="w-3 h-3 fill-current" />
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        data-no-drag="true"
                                        onClick={() => setIsMinimized(true)}
                                        className="p-1 rounded-md text-foreground/60 hover:text-foreground hover:bg-foreground/10 cursor-pointer transition-colors"
                                        title="Minimize"
                                    >
                                        <Minimize2 className="w-3.5 h-3.5" />
                                    </button>
                                    {!isRunning && (
                                        <button
                                            type="button"
                                            data-no-drag="true"
                                            onClick={triggerSmoothClose}
                                            className="p-1 rounded-md text-foreground/60 hover:text-foreground hover:bg-foreground/10 cursor-pointer transition-colors"
                                            title="Close"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="w-full h-2 bg-background border border-card-border rounded-full overflow-hidden">
                                <div
                                    className={`h-full rounded-full ${
                                        isRunning
                                            ? job.mode === 'deleting'
                                                ? 'bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 transition-all duration-300 ease-out'
                                                : job.mode === 'batch_ai'
                                                ? 'bg-gradient-to-r from-purple-600 via-violet-500 to-indigo-500 transition-all duration-300 ease-out'
                                                : 'bg-gradient-to-r from-blue-600 via-primary-glow to-purple-500 transition-all duration-300 ease-out'
                                            : hasErrors
                                            ? 'bg-amber-500'
                                            : 'bg-emerald-500'
                                    }`}
                                    style={{ width: `${isCompleted ? countdownProgress : percent}%` }}
                                />
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-foreground/65 tabular-nums">
                                <span className="truncate">{countSummary}</span>
                                {canAddMetadata ? (
                                    <button
                                        type="button"
                                        data-no-drag="true"
                                        onClick={handleOpenBulkEditForStaged}
                                        className="h-5 px-2 rounded-md bg-primary-glow hover:bg-blue-500 text-white text-[10px] font-bold shadow-sm inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                                        title="Open Bulk Editor to add metadata"
                                    >
                                        <Pencil className="w-2.5 h-2.5" />
                                        <span>Add Metadata</span>
                                    </button>
                                ) : (
                                    <span
                                        className={`font-mono font-bold flex-shrink-0 ${
                                            isCompleted
                                                ? hasErrors
                                                    ? 'text-amber-400'
                                                    : 'text-emerald-400'
                                                : 'text-primary-glow'
                                        }`}
                                    >
                                        {isCompleted
                                            ? `${Math.ceil((countdownProgress / 100) * (totalMsRef.current / 1000))}s`
                                            : `${percent}%`}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
