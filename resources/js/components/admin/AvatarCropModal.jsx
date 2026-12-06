import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Check, Loader2 } from 'lucide-react';

const STAGE_SIZE = 280;
const CROP_SIZE = 224;
const OUTPUT_SIZE = 512;

export default function AvatarCropModal({ file, uploading = false, onCancel, onConfirm }) {
    const [imageUrl, setImageUrl] = useState(null);
    const [imgNatural, setImgNatural] = useState({ width: 0, height: 0 });
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);

    const imgRef = useRef(null);
    const dragStartRef = useRef({ pointerX: 0, pointerY: 0, offsetX: 0, offsetY: 0 });

    useEffect(() => {
        if (!file) {
            setImageUrl(null);
            return undefined;
        }
        const url = URL.createObjectURL(file);
        setImageUrl(url);
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setImgNatural({ width: 0, height: 0 });
        return () => URL.revokeObjectURL(url);
    }, [file]);

    if (!file || !imageUrl) return null;

    // Base scale so the image covers the CROP_SIZE circle at zoom = 1
    const baseScale =
        imgNatural.width > 0 && imgNatural.height > 0
            ? Math.max(CROP_SIZE / imgNatural.width, CROP_SIZE / imgNatural.height)
            : 1;

    const effectiveScale = baseScale * zoom;
    const displayW = imgNatural.width * effectiveScale;
    const displayH = imgNatural.height * effectiveScale;

    const clampOffset = (x, y, nextZoom = zoom) => {
        if (!imgNatural.width || !imgNatural.height) return { x: 0, y: 0 };
        const scale = baseScale * nextZoom;
        const maxX = Math.max(0, (imgNatural.width * scale - CROP_SIZE) / 2);
        const maxY = Math.max(0, (imgNatural.height * scale - CROP_SIZE) / 2);
        return {
            x: Math.max(-maxX, Math.min(maxX, x)),
            y: Math.max(-maxY, Math.min(maxY, y)),
        };
    };

    const handleZoomChange = (nextZoom) => {
        const clampedZoom = Math.max(1, Math.min(3, Number(nextZoom) || 1));
        setZoom(clampedZoom);
        setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
    };

    const handlePointerDown = (e) => {
        if (uploading) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setDragging(true);
        dragStartRef.current = {
            pointerX: e.clientX,
            pointerY: e.clientY,
            offsetX: offset.x,
            offsetY: offset.y,
        };
    };

    const handlePointerMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - dragStartRef.current.pointerX;
        const dy = e.clientY - dragStartRef.current.pointerY;
        setOffset(clampOffset(dragStartRef.current.offsetX + dx, dragStartRef.current.offsetY + dy));
    };

    const handlePointerUp = () => {
        setDragging(false);
    };

    const handleWheel = (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        handleZoomChange(Number((zoom + delta).toFixed(2)));
    };

    const handleConfirmCrop = async () => {
        const imgEl = imgRef.current;
        if (!imgEl || !imgNatural.width || !imgNatural.height) return;

        const canvas = document.createElement('canvas');
        canvas.width = OUTPUT_SIZE;
        canvas.height = OUTPUT_SIZE;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const ratio = OUTPUT_SIZE / CROP_SIZE;
        const drawW = displayW * ratio;
        const drawH = displayH * ratio;
        const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
        const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

        ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

        canvas.toBlob(
            (blob) => {
                if (!blob) return;
                const croppedFile = new File([blob], 'avatar.png', { type: 'image/png' });
                onConfirm(croppedFile);
            },
            'image/png',
            0.95
        );
    };

    return (
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => !uploading && onCancel()}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm rounded-2xl bg-card-bg border border-card-border shadow-2xl overflow-hidden"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-card-border flex items-center justify-between gap-3">
                    <div>
                        <h3 className="text-sm font-bold text-foreground">Crop Profile Photo</h3>
                        <p className="text-[11px] text-foreground/55">Drag to reposition and zoom to fit</p>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={uploading}
                        className="p-1.5 rounded-lg text-foreground/50 hover:text-foreground hover:bg-foreground/5 transition-colors cursor-pointer disabled:opacity-40"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Crop Stage */}
                <div className="p-5 flex flex-col items-center gap-4">
                    <div
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        onWheel={handleWheel}
                        style={{ width: STAGE_SIZE, height: STAGE_SIZE }}
                        className="relative rounded-2xl bg-slate-950 overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing border border-card-border"
                    >
                        <img
                            ref={imgRef}
                            src={imageUrl}
                            alt="Crop preview"
                            draggable={false}
                            onLoad={(e) => {
                                setImgNatural({
                                    width: e.currentTarget.naturalWidth,
                                    height: e.currentTarget.naturalHeight,
                                });
                            }}
                            style={{
                                width: displayW || 'auto',
                                height: displayH || 'auto',
                                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                            }}
                            className="absolute top-1/2 left-1/2 max-w-none pointer-events-none select-none"
                        />

                        {/* Circular Crop Mask */}
                        <div
                            style={{
                                width: CROP_SIZE,
                                height: CROP_SIZE,
                                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
                            }}
                            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/90 pointer-events-none"
                        />
                    </div>

                    {/* Zoom Controls */}
                    <div className="w-full flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => handleZoomChange(Number((zoom - 0.15).toFixed(2)))}
                            disabled={uploading || zoom <= 1}
                            aria-label="Zoom out"
                            className="p-1.5 rounded-lg bg-background border border-card-border text-foreground/70 hover:text-foreground disabled:opacity-40 cursor-pointer"
                        >
                            <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <input
                            type="range"
                            min={1}
                            max={3}
                            step={0.01}
                            value={zoom}
                            onChange={(e) => handleZoomChange(e.target.value)}
                            disabled={uploading}
                            aria-label="Zoom level"
                            className="flex-1 accent-primary-glow cursor-pointer"
                        />
                        <button
                            type="button"
                            onClick={() => handleZoomChange(Number((zoom + 0.15).toFixed(2)))}
                            disabled={uploading || zoom >= 3}
                            aria-label="Zoom in"
                            className="p-1.5 rounded-lg bg-background border border-card-border text-foreground/70 hover:text-foreground disabled:opacity-40 cursor-pointer"
                        >
                            <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setZoom(1);
                                setOffset({ x: 0, y: 0 });
                            }}
                            disabled={uploading || (zoom === 1 && offset.x === 0 && offset.y === 0)}
                            title="Reset zoom and position"
                            aria-label="Reset zoom and position"
                            className="p-1.5 rounded-lg bg-background border border-card-border text-foreground/70 hover:text-foreground disabled:opacity-40 cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-card-border bg-background/40 grid grid-cols-2 sm:flex sm:justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={uploading}
                        className="px-4 py-2 rounded-xl border border-card-border text-xs font-semibold text-foreground/75 hover:text-foreground transition-colors cursor-pointer disabled:opacity-40"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirmCrop}
                        disabled={uploading || !imgNatural.width}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary-glow hover:bg-blue-600 text-white text-xs font-bold shadow-md shadow-primary-glow/20 transition-colors cursor-pointer disabled:opacity-50"
                    >
                        {uploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <Check className="w-3.5 h-3.5" />
                        )}
                        <span>{uploading ? 'Saving...' : 'Save Photo'}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
