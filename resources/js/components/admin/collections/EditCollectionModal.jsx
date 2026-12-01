import React, { useState, useEffect, useRef } from 'react';
import {
    X,
    Star,
    Trash2,
    Plus,
    Loader2,
    Pin,
    Image as ImageIcon,
    ExternalLink,
    Layers,
    Palette,
    Upload,
    RotateCcw,
    Share2,
    ChevronDown,
    Check,
    Eye,
} from 'lucide-react';
import { toast } from 'sonner';
import AssetPickerModal from './AssetPickerModal';
import HeroBannerCustomizer from './HeroBannerCustomizer';
import StudioSelect from '../../ui/StudioSelect';

export default function EditCollectionModal({
    isOpen,
    collectionId,
    onClose,
    onSuccess,
}) {
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [collection, setCollection] = useState(null);
    const [images, setImages] = useState([]);
    const [totalImages, setTotalImages] = useState(0);

    const [name, setName] = useState('');
    const [slug, setSlug] = useState('');
    const [description, setDescription] = useState('');
    const [status, setStatus] = useState('published');
    const [isFeatured, setIsFeatured] = useState(false);
    const [tags, setTags] = useState([]);
    const [tagInput, setTagInput] = useState('');
    const [ruleMatchMode, setRuleMatchMode] = useState('any');

    const [heroImagePath, setHeroImagePath] = useState('');
    const [heroBgColor, setHeroBgColor] = useState('');
    const [heroTextColor, setHeroTextColor] = useState('');
    const [coverImagePath, setCoverImagePath] = useState('');
    const [cardBgImagePath, setCardBgImagePath] = useState('');
    const [cardBgColor, setCardBgColor] = useState('');
    const [cardTextColor, setCardTextColor] = useState('');
    const [trendingCardImagePath, setTrendingCardImagePath] = useState('');
    const [pickerTargetField, setPickerTargetField] = useState(null);

    const [isAssetPickerOpen, setIsAssetPickerOpen] = useState(false);
    const [settingsExpandedMobile, setSettingsExpandedMobile] = useState(false);
    const [selectedAssetIds, setSelectedAssetIds] = useState([]);
    const [bulkWorking, setBulkWorking] = useState(false);

    useEffect(() => {
        if (isOpen && collectionId) {
            setSettingsExpandedMobile(false);
            setSelectedAssetIds([]);
            fetchCollectionDetail();
        }
    }, [isOpen, collectionId]);

    const fetchCollectionDetail = async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/collections/${collectionId}?admin=1&limit=60`, { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                setCollection(data.collection);
                setImages(data.images || []);
                setTotalImages(data.total || 0);

                setName(data.collection.name);
                setSlug(data.collection.slug);
                setDescription(data.collection.description || '');
                setStatus(data.collection.status);
                setIsFeatured(Boolean(data.collection.isFeatured));
                setTags(Array.isArray(data.collection.tagRules) ? data.collection.tagRules : []);
                setRuleMatchMode(data.collection.ruleMatchMode || 'any');
                setHeroImagePath(data.collection.heroImagePath || '');
                setHeroBgColor(data.collection.heroBgColor || '');
                setHeroTextColor(data.collection.heroTextColor || '');
                setCoverImagePath(data.collection.customThumbnailPath || '');
                setCardBgImagePath(data.collection.cardBgImagePath || '');
                setCardBgColor(data.collection.cardBgColor || '');
                setCardTextColor(data.collection.cardTextColor || '');
                setTrendingCardImagePath(data.collection.trendingCardImagePath || '');
            } else {
                toast.error('Failed to load collection details');
                onClose();
            }
        } catch (e) {
            console.error('Error fetching collection:', e);
            toast.error('Error loading collection');
            onClose();
        } finally {
            setLoading(false);
        }
    };

    const addTag = (raw) => {
        const clean = raw.trim().toLowerCase();
        if (clean && !tags.includes(clean)) {
            setTags((prev) => [...prev, clean]);
        }
        setTagInput('');
    };

    const removeTag = (t) => {
        setTags((prev) => prev.filter((item) => item !== t));
    };

    const handlePickCatalogHero = async (ids) => {
        if (!Array.isArray(ids) || ids.length === 0) return;
        const targetId = ids[ids.length - 1];
        const field = pickerTargetField || 'heroImagePath';
        const applyPath = (path) => {
            if (!path) return;
            if (field === 'cardBgImagePath') setCardBgImagePath(path);
            else if (field === 'coverImagePath') setCoverImagePath(path);
            else if (field === 'trendingCardImagePath') setTrendingCardImagePath(path);
            else setHeroImagePath(path);
        };

        const foundInCol = images.find((img) => img.id === targetId);
        if (foundInCol?.path) {
            applyPath(foundInCol.path);
            return;
        }
        try {
            const res = await fetch('/api/images?status=published');
            if (res.ok) {
                const list = await res.json();
                const match = Array.isArray(list) ? list.find((i) => i.id === targetId) : null;
                if (match?.path) {
                    applyPath(match.path);
                }
            }
        } catch {
            // Ignore
        }
    };

    const handleSaveGeneral = async (e) => {
        e.preventDefault();
        if (!collectionId) return;

        setSaving(true);
        try {
            const res = await fetch(`/api/collections/${collectionId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: name.trim(),
                    slug: slug.trim(),
                    description: description.trim() || null,
                    status,
                    isFeatured,
                    tagRules: tags,
                    ruleMatchMode,
                    coverImagePath: coverImagePath.trim() || null,
                    heroImagePath: heroImagePath.trim() || null,
                    heroBgColor: heroBgColor.trim() || null,
                    heroTextColor: heroTextColor.trim() || null,
                    cardBgImagePath: cardBgImagePath.trim() || null,
                    cardBgColor: cardBgColor.trim() || null,
                    cardTextColor: cardTextColor.trim() || null,
                    trendingCardImagePath: trendingCardImagePath.trim() || null,
                }),
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.error || 'Failed to update collection');
            }

            toast.success('Collection updated successfully');
            onSuccess();
            fetchCollectionDetail();
        } catch (e) {
            toast.error(e.message || 'Failed to update collection');
        } finally {
            setSaving(false);
        }
    };

    const handleSetCover = async (imageId) => {
        if (!collectionId) return;
        try {
            const res = await fetch(`/api/collections/${collectionId}/images`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'set_cover', imageId }),
            });
            if (res.ok) {
                toast.success('Cover image updated');
                fetchCollectionDetail();
                onSuccess?.();
            }
        } catch {
            toast.error('Failed to set cover image');
        }
    };

    const handleTogglePin = async (image) => {
        if (!collectionId) return;
        const newPinned = !image.isPinned;
        try {
            const res = await fetch(`/api/collections/${collectionId}/images`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'update',
                    imageId: image.id,
                    isPinned: newPinned,
                }),
            });
            if (res.ok) {
                toast.success(newPinned ? 'Image pinned to top' : 'Image unpinned');
                fetchCollectionDetail();
                onSuccess?.();
            }
        } catch {
            toast.error('Failed to toggle pin');
        }
    };

    const handleRemoveImage = async (imageId) => {
        if (!collectionId) return;
        try {
            const res = await fetch(`/api/collections/${collectionId}/images?imageId=${imageId}`, {
                method: 'DELETE',
            });
            if (res.ok) {
                toast.success('Image removed from collection');
                fetchCollectionDetail();
                onSuccess?.();
            }
        } catch {
            toast.error('Failed to remove image');
        }
    };

    const handleAddImages = async (newImageIds) => {
        if (!collectionId || newImageIds.length === 0) return;
        try {
            const res = await fetch(`/api/collections/${collectionId}/images`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'add', imageIds: newImageIds }),
            });
            if (res.ok) {
                toast.success(`Added ${newImageIds.length} ${newImageIds.length === 1 ? 'image' : 'images'} to collection`);
                fetchCollectionDetail();
                onSuccess?.();
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to add images');
            }
        } catch {
            toast.error('Failed to add images');
        }
    };

    const toggleAssetSelection = (imageId) => {
        setSelectedAssetIds((prev) =>
            prev.includes(imageId)
                ? prev.filter((id) => id !== imageId)
                : [...prev, imageId]
        );
    };

    const toggleSelectAllAssets = () => {
        if (images.length === 0) return;
        if (selectedAssetIds.length === images.length) {
            setSelectedAssetIds([]);
        } else {
            setSelectedAssetIds(images.map((img) => img.id));
        }
    };

    const handleBulkPin = async (isPinned) => {
        if (!collectionId || selectedAssetIds.length === 0) return;
        setBulkWorking(true);
        try {
            const res = await fetch(`/api/collections/${collectionId}/images`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'bulk_pin',
                    imageIds: selectedAssetIds,
                    isPinned,
                }),
            });
            if (res.ok) {
                toast.success(
                    isPinned
                        ? `Pinned ${selectedAssetIds.length} ${selectedAssetIds.length === 1 ? 'asset' : 'assets'}`
                        : `Unpinned ${selectedAssetIds.length} ${selectedAssetIds.length === 1 ? 'asset' : 'assets'}`
                );
                setSelectedAssetIds([]);
                fetchCollectionDetail();
                onSuccess?.();
            } else {
                toast.error('Failed to update selected assets');
            }
        } catch {
            toast.error('Failed to update selected assets');
        } finally {
            setBulkWorking(false);
        }
    };

    const handleBulkRemove = async () => {
        if (!collectionId || selectedAssetIds.length === 0) return;
        setBulkWorking(true);
        try {
            const res = await fetch(`/api/collections/${collectionId}/images`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'bulk_remove',
                    imageIds: selectedAssetIds,
                }),
            });
            if (res.ok) {
                toast.success(
                    `Removed ${selectedAssetIds.length} ${selectedAssetIds.length === 1 ? 'asset' : 'assets'} from collection`
                );
                setSelectedAssetIds([]);
                fetchCollectionDetail();
                onSuccess?.();
            } else {
                toast.error('Failed to remove selected assets');
            }
        } catch {
            toast.error('Failed to remove selected assets');
        } finally {
            setBulkWorking(false);
        }
    };

    if (!isOpen || !collectionId) return null;

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
            <div className="bg-card-bg border border-card-border rounded-none sm:rounded-2xl shadow-2xl w-full h-[100dvh] sm:h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                <div className="p-4 sm:p-6 border-b border-card-border bg-card-header-bg flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2.5 rounded-xl bg-primary-glow/10 text-primary-glow border border-primary-glow/20 shrink-0">
                            <Layers className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className="text-base sm:text-lg font-bold text-foreground truncate">
                                    {collection?.name || 'Edit Collection'}
                                </h3>
                                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-primary-glow/10 text-primary-glow border border-primary-glow/30 shrink-0">
                                    <span className="sm:hidden">
                                        {collection?.type === 'smart_dynamic' ? 'smart' : collection?.type}
                                    </span>
                                    <span className="hidden sm:inline">{collection?.type}</span>
                                </span>
                            </div>
                            <p className="text-xs text-foreground/60 mt-0.5 flex items-center gap-1.5">
                                <span className="sm:hidden inline-flex items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1">
                                        {totalImages}
                                        <ImageIcon className="w-3.5 h-3.5" />
                                    </span>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-1">
                                        {collection?.viewsCount || 0}
                                        <Eye className="w-3.5 h-3.5" />
                                    </span>
                                </span>
                                <span className="hidden sm:inline">
                                    {totalImages} image{totalImages === 1 ? '' : 's'} in collection · {collection?.viewsCount || 0} views
                                </span>
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {collection?.slug && (
                            <a
                                href={`/collections/${collection.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                title="Public View"
                                aria-label="Public View"
                                className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl bg-card-bg hover:bg-white/5 border border-card-border hover:border-primary-glow/50 text-foreground text-xs font-semibold transition-all shadow-sm"
                            >
                                <ExternalLink className="w-3.5 h-3.5 text-primary-glow" />
                                <span className="hidden sm:inline">Public View</span>
                            </a>
                        )}
                        <button
                            onClick={onClose}
                            className="p-2 rounded-xl text-foreground/50 hover:text-foreground hover:bg-white/5 transition-colors cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-[372px_1fr] xl:grid-cols-[412px_1fr] gap-6">
                    <form
                        onSubmit={handleSaveGeneral}
                        className="p-4 lg:p-5 rounded-xl border border-card-border bg-card-header-bg/30 h-fit shadow-lg"
                    >
                        <button
                            type="button"
                            onClick={() => setSettingsExpandedMobile((prev) => !prev)}
                            aria-expanded={settingsExpandedMobile}
                            className={`w-full text-xs font-bold uppercase tracking-wider text-primary-glow flex items-center justify-between gap-2 cursor-pointer lg:cursor-default lg:pointer-events-none lg:border-b lg:border-card-border lg:pb-2 ${
                                settingsExpandedMobile ? 'border-b border-card-border pb-2' : ''
                            }`}
                        >
                            <span>Collection Settings</span>
                            <ChevronDown
                                className={`w-4 h-4 text-foreground/60 transition-transform duration-200 lg:hidden ${
                                    settingsExpandedMobile ? 'rotate-180' : ''
                                }`}
                            />
                        </button>

                        <div
                            className={`grid transition-all duration-300 ease-out ${
                                settingsExpandedMobile
                                    ? 'grid-rows-[1fr] opacity-100 mt-4'
                                    : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                            } lg:grid-rows-[1fr] lg:opacity-100 lg:mt-4 lg:pointer-events-auto`}
                        >
                            <div className="overflow-hidden space-y-4">

                        <div>
                            <label className="block text-xs font-bold text-foreground mb-1 uppercase tracking-wider">
                                Name
                            </label>
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                required
                                className="w-full bg-input-bg border border-input-border rounded-xl px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary-glow transition-all"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-foreground mb-1 uppercase tracking-wider">
                                URL Slug
                            </label>
                            <input
                                type="text"
                                value={slug}
                                onChange={(e) => setSlug(e.target.value)}
                                required
                                className="w-full bg-input-bg border border-input-border rounded-xl px-3 py-2 text-sm text-foreground font-mono focus:outline-none focus:border-primary-glow transition-all"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-foreground mb-1 uppercase tracking-wider">
                                Description
                            </label>
                            <textarea
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                rows={3}
                                className="w-full bg-input-bg border border-input-border rounded-xl px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary-glow resize-none"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-foreground mb-1 uppercase tracking-wider">
                                    Status
                                </label>
                                <StudioSelect
                                    aria-label="Collection status"
                                    value={status}
                                    onChange={(e) => setStatus(e.target.value)}
                                    className="w-full"
                                >
                                    <option value="published">Visible</option>
                                    <option value="draft">Draft</option>
                                </StudioSelect>
                            </div>

                            <div className="flex items-center gap-2 pt-6">
                                <input
                                    type="checkbox"
                                    id="editFeatured"
                                    checked={isFeatured}
                                    onChange={(e) => setIsFeatured(e.target.checked)}
                                    className="w-4 h-4 text-blue-600 rounded border-card-border focus:ring-primary-glow"
                                />
                                <label htmlFor="editFeatured" className="text-xs font-semibold text-foreground cursor-pointer">
                                    Featured Pack
                                </label>
                            </div>
                        </div>

                        {collection?.type === 'smart_dynamic' && (
                            <div className="pt-3 border-t border-card-border space-y-2">
                                <label className="block text-xs font-bold text-foreground uppercase tracking-wider">
                                    Smart Tag Rules
                                </label>
                                <div className="flex flex-wrap items-center gap-1.5 p-2 bg-input-bg border border-input-border rounded-xl focus-within:border-primary-glow">
                                    {tags.map((t) => (
                                        <span
                                            key={t}
                                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-tag-bg text-tag-text border border-tag-border text-xs font-semibold"
                                        >
                                            #{t}
                                            <button
                                                type="button"
                                                onClick={() => removeTag(t)}
                                                className="text-foreground/50 hover:text-red-400"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    ))}
                                    <input
                                        type="text"
                                        value={tagInput}
                                        onChange={(e) => setTagInput(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ',') {
                                                e.preventDefault();
                                                addTag(tagInput);
                                            }
                                        }}
                                        placeholder="Add tag..."
                                        className="flex-1 min-w-[80px] bg-transparent text-sm text-foreground focus:outline-none"
                                    />
                                </div>
                            </div>
                        )}

                        {/* Optional Hero Banner & Recommendation Card Customization */}
                        <HeroBannerCustomizer
                            collectionId={collectionId}
                            collectionName={name}
                            imageCount={totalImages}
                            heroImagePath={heroImagePath}
                            setHeroImagePath={setHeroImagePath}
                            heroBgColor={heroBgColor}
                            setHeroBgColor={setHeroBgColor}
                            heroTextColor={heroTextColor}
                            setHeroTextColor={setHeroTextColor}
                            coverImagePath={coverImagePath}
                            setCoverImagePath={setCoverImagePath}
                            fallbackThumbnailPath={images[0]?.path || collection?.coverImagePath || ''}
                            cardBgImagePath={cardBgImagePath}
                            setCardBgImagePath={setCardBgImagePath}
                            cardBgColor={cardBgColor}
                            setCardBgColor={setCardBgColor}
                            cardTextColor={cardTextColor}
                            setCardTextColor={setCardTextColor}
                            trendingCardImagePath={trendingCardImagePath}
                            setTrendingCardImagePath={setTrendingCardImagePath}
                            previewImages={images.slice(0, 4)}
                            onOpenLibraryPicker={(field) => setPickerTargetField(field || 'heroImagePath')}
                            onStudioHeroSaved={() => {
                                onSuccess?.();
                            }}
                        />

                        <button
                            type="submit"
                            disabled={saving}
                            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-all shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 hover:scale-[1.01]"
                        >
                            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Save Changes</span>
                        </button>
                            </div>
                        </div>
                    </form>

                    <div className="flex flex-col space-y-4 min-w-0">
                        <div className="p-4 rounded-xl border border-card-border bg-card-bg shadow-md">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h4 className="text-sm font-bold text-foreground">
                                        Collection Assets ({totalImages})
                                    </h4>
                                    <p className="hidden sm:block text-xs text-foreground/60 mt-0.5">
                                        Tap assets to select for bulk actions, or hover to star, pin, or remove
                                    </p>
                                </div>
                                <div
                                    className={`w-full sm:w-auto grid ${
                                        images.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
                                    } sm:flex items-center gap-2`}
                                >
                                    {images.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={toggleSelectAllAssets}
                                            className="w-full sm:w-auto px-3 py-2 rounded-xl bg-input-bg hover:bg-foreground/10 border border-input-border text-xs font-semibold text-foreground transition-colors cursor-pointer flex items-center justify-center"
                                        >
                                            {selectedAssetIds.length === images.length ? 'Deselect All' : 'Select All'}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setIsAssetPickerOpen(true)}
                                        className="w-full sm:w-auto px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-blue-600/20 flex items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.02]"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>Add Graphics</span>
                                    </button>
                                </div>
                            </div>

                            <div
                                className={`grid transition-all duration-300 ease-out ${
                                    selectedAssetIds.length > 0
                                        ? 'grid-rows-[1fr] opacity-100 mt-3 pt-3 border-t border-card-border'
                                        : 'grid-rows-[0fr] opacity-0 mt-0 pt-0 border-t border-transparent pointer-events-none'
                                }`}
                            >
                                <div className="overflow-hidden">
                                    <div className="flex flex-nowrap sm:flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                            <span className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg border border-transparent bg-primary-glow text-white text-xs leading-3.5 font-bold whitespace-nowrap">
                                                {selectedAssetIds.length} selected
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedAssetIds([])}
                                                title="Clear selection"
                                                aria-label="Clear selection"
                                                className="p-2 sm:p-0 rounded-lg sm:rounded-none bg-input-bg sm:bg-transparent border sm:border-0 border-input-border text-xs font-semibold text-foreground/70 hover:text-foreground inline-flex items-center justify-center cursor-pointer transition-colors"
                                            >
                                                <X className="w-3.5 h-3.5 sm:hidden" />
                                                <span className="hidden sm:inline">Clear</span>
                                            </button>
                                        </div>

                                        <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                                            {selectedAssetIds.length === 1 && (
                                                <button
                                                    type="button"
                                                    disabled={bulkWorking}
                                                    onClick={() => {
                                                        handleSetCover(selectedAssetIds[0]);
                                                        setSelectedAssetIds([]);
                                                    }}
                                                    title="Set Cover"
                                                    aria-label="Set Cover"
                                                    className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                                                >
                                                    <Star className="w-3.5 h-3.5 fill-current" />
                                                    <span className="hidden sm:inline">Set Cover</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                disabled={bulkWorking}
                                                onClick={() => handleBulkPin(true)}
                                                title="Pin selected"
                                                aria-label="Pin selected"
                                                className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-input-bg hover:bg-foreground/10 border border-input-border text-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                                            >
                                                <Pin className="w-3.5 h-3.5 text-primary-glow" />
                                                <span className="hidden sm:inline">Pin</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={bulkWorking}
                                                onClick={() => handleBulkPin(false)}
                                                title="Unpin selected"
                                                aria-label="Unpin selected"
                                                className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-input-bg hover:bg-foreground/10 border border-input-border text-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                                            >
                                                <Pin className="w-3.5 h-3.5 text-foreground/50" />
                                                <span className="hidden sm:inline">Unpin</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={bulkWorking}
                                                onClick={handleBulkRemove}
                                                title="Remove selected"
                                                aria-label="Remove selected"
                                                className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                                            >
                                                {bulkWorking ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : (
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                )}
                                                <span className="hidden sm:inline">Remove</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {loading ? (
                            <div className="py-24 flex flex-col items-center justify-center gap-2 text-foreground/50 bg-card-bg border border-card-border rounded-xl">
                                <Loader2 className="w-8 h-8 animate-spin text-primary-glow" />
                                <span className="text-xs font-medium">Loading collection assets...</span>
                            </div>
                        ) : images.length === 0 ? (
                            <div className="py-20 text-center text-foreground/50 border border-dashed border-card-border rounded-xl p-8 bg-card-bg">
                                <ImageIcon className="w-10 h-10 mx-auto mb-2 text-foreground/30" />
                                <p className="text-sm font-bold text-foreground">No graphics in this collection yet</p>
                                <p className="text-xs text-foreground/60 mt-1">
                                    {collection?.type === 'smart_dynamic'
                                        ? 'No published images currently match the specified tags'
                                        : 'Click "Add Graphics" above to populate this collection'}
                                </p>
                            </div>
                        ) : (
                            <div className="max-h-[68vh] overflow-y-auto p-1">
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3">
                                    {images.map((img) => {
                                        const isCover = collection?.coverImagePath === img.path;
                                        const isPinned = Boolean(img.isPinned);
                                        const isSelected = selectedAssetIds.includes(img.id);

                                        return (
                                            <div
                                                key={img.id}
                                                role="checkbox"
                                                aria-checked={isSelected}
                                                tabIndex={0}
                                                onClick={() => toggleAssetSelection(img.id)}
                                                onKeyDown={(e) => {
                                                    if (e.key === ' ' || e.key === 'Enter') {
                                                        e.preventDefault();
                                                        toggleAssetSelection(img.id);
                                                    }
                                                }}
                                                className={`group relative aspect-square rounded-xl overflow-hidden border bg-card-bg transition-all cursor-pointer select-none ${
                                                    isSelected
                                                        ? 'border-primary-glow ring-2 ring-primary-glow shadow-md'
                                                        : isCover
                                                        ? 'border-amber-500/80 ring-2 ring-amber-500/30'
                                                        : isPinned
                                                        ? 'border-primary-glow/70 ring-2 ring-primary-glow/20'
                                                        : 'border-card-border hover:border-primary-glow/50'
                                                }`}
                                            >
                                                <div
                                                    className="absolute inset-0 p-2.5 flex items-center justify-center"
                                                    style={{
                                                        backgroundImage:
                                                            'linear-gradient(45deg, #80808012 25%, transparent 25%), linear-gradient(-45deg, #80808012 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #80808012 75%), linear-gradient(-45deg, transparent 75%, #80808012 75%)',
                                                        backgroundSize: '10px 10px',
                                                        backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0px',
                                                    }}
                                                >
                                                    <img
                                                        src={img.path}
                                                        alt={img.name || img.filename}
                                                        className="max-w-full max-h-full object-contain pointer-events-none group-hover:scale-105 transition-transform"
                                                    />
                                                </div>

                                            <div className="absolute top-1.5 left-1.5 flex items-center gap-1 z-10">
                                                {isCover && (
                                                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[9px] font-bold shadow-md">
                                                        COVER
                                                    </span>
                                                )}
                                                {isPinned && (
                                                    <span className="p-1 rounded-md bg-primary-glow text-white shadow-md" title="Pinned to top">
                                                        <Pin className="w-2.5 h-2.5" />
                                                    </span>
                                                )}
                                            </div>

                                            <div className="absolute top-1.5 right-1.5 z-10">
                                                <span
                                                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shadow-sm ${
                                                        isSelected
                                                            ? 'bg-primary-glow border-primary-glow text-white opacity-100'
                                                            : 'bg-black/50 border-white/40 text-transparent opacity-80 sm:opacity-0 sm:group-hover:opacity-100'
                                                    }`}
                                                >
                                                    <Check className="w-3 h-3 stroke-[3]" />
                                                </span>
                                            </div>

                                            <div className="absolute inset-x-0 bottom-0 bg-black/85 backdrop-blur-sm p-1.5 flex items-center justify-around opacity-0 group-hover:opacity-100 transition-opacity z-10">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleSetCover(img.id);
                                                    }}
                                                    className={`p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer ${
                                                        isCover ? 'text-amber-400' : 'text-white/70 hover:text-amber-400'
                                                    }`}
                                                    title={isCover ? 'Current Cover' : 'Set as Cover Image'}
                                                >
                                                    <Star className="w-3.5 h-3.5 fill-current" />
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleTogglePin(img);
                                                    }}
                                                    className={`p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer ${
                                                        isPinned ? 'text-primary-glow' : 'text-white/70 hover:text-primary-glow'
                                                    }`}
                                                    title={isPinned ? 'Unpin from top' : 'Pin to top of collection'}
                                                >
                                                    <Pin className="w-3.5 h-3.5" />
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRemoveImage(img.id);
                                                    }}
                                                    className="p-1.5 rounded-lg hover:bg-white/20 text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                                                    title="Remove from collection"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <AssetPickerModal
                isOpen={isAssetPickerOpen}
                onClose={() => setIsAssetPickerOpen(false)}
                onConfirm={handleAddImages}
                title="Add Graphics to this Collection"
            />

            <AssetPickerModal
                isOpen={Boolean(pickerTargetField)}
                onClose={() => setPickerTargetField(null)}
                onConfirm={handlePickCatalogHero}
                title="Pick Image from Library"
            />
        </div>
    );
}

