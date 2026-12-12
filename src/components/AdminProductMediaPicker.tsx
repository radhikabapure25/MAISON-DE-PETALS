import React, { useMemo, useState } from 'react';
import { Check, Image as ImageIcon, Link2, Plus, Star, Trash2 } from 'lucide-react';
import {
  STUDIO_IMAGE_PRESETS,
  validateSafeImageUrl,
} from '../domain/addressAndMedia';
import type { ProductCategory } from '../domain/types';

interface AdminProductMediaPickerProps {
  idPrefix: string;
  primaryImageUrl: string;
  galleryImages: string[];
  onChange: (next: { primaryImageUrl: string; galleryImages: string[] }) => void;
}

const FILTER_CATEGORIES: Array<'ALL' | ProductCategory> = [
  'ALL',
  'Bouquets',
  'Crochet',
  'Ceramics & Candles',
  'Hampers',
  'Keepsakes',
];

export function AdminProductMediaPicker({
  idPrefix,
  primaryImageUrl,
  galleryImages,
  onChange,
}: AdminProductMediaPickerProps) {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ProductCategory>('ALL');
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const normalizedGallery = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const addUnique = (url: string) => {
      const trimmed = url.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      out.push(trimmed);
    };
    if (primaryImageUrl.trim()) addUnique(primaryImageUrl);
    for (const g of galleryImages) {
      if (out.length >= 5) break;
      addUnique(g);
    }
    return out;
  }, [primaryImageUrl, galleryImages]);

  const filteredPresets = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? STUDIO_IMAGE_PRESETS
        : STUDIO_IMAGE_PRESETS.filter((p) => p.category === categoryFilter),
    [categoryFilter]
  );

  const handleSetPrimary = (url: string) => {
    setUrlError(null);
    const rest = normalizedGallery.filter((u) => u !== url);
    const nextGallery = [url, ...rest].slice(0, 5);
    onChange({
      primaryImageUrl: url,
      galleryImages: nextGallery,
    });
  };

  const handleToggleInGallery = (url: string) => {
    setUrlError(null);
    if (normalizedGallery.includes(url)) {
      // Remove from gallery (never leave empty primary if another exists)
      const remaining = normalizedGallery.filter((u) => u !== url);
      if (remaining.length === 0) return;
      onChange({
        primaryImageUrl: primaryImageUrl === url ? remaining[0] : primaryImageUrl,
        galleryImages: remaining,
      });
      return;
    }
    if (normalizedGallery.length >= 5) {
      setUrlError('Gallery supports up to 5 photos. Remove one before adding another.');
      return;
    }
    const nextPrimary = primaryImageUrl.trim() || url;
    const nextGallery = normalizedGallery.length === 0 ? [url] : [...normalizedGallery, url];
    onChange({
      primaryImageUrl: nextPrimary,
      galleryImages: nextGallery.slice(0, 5),
    });
  };

  const handleRemoveGalleryPhoto = (url: string) => {
    setUrlError(null);
    const remaining = normalizedGallery.filter((u) => u !== url);
    if (remaining.length === 0) {
      onChange({ primaryImageUrl: '', galleryImages: [] });
      return;
    }
    onChange({
      primaryImageUrl: primaryImageUrl === url ? remaining[0] : primaryImageUrl,
      galleryImages: remaining,
    });
  };

  const handleAddCustomUrl = (asPrimary: boolean) => {
    const trimmed = customUrlInput.trim();
    const check = validateSafeImageUrl(trimmed);
    if (!check.valid) {
      setUrlError(check.error || 'Enter a valid HTTPS image URL (e.g., https://...).');
      return;
    }
    if (!asPrimary && !normalizedGallery.includes(trimmed) && normalizedGallery.length >= 5) {
      setUrlError('Gallery supports up to 5 photos. Remove one first or replace primary.');
      return;
    }
    setUrlError(null);
    const rest = normalizedGallery.filter((u) => u !== trimmed);
    if (asPrimary) {
      onChange({
        primaryImageUrl: trimmed,
        galleryImages: [trimmed, ...rest].slice(0, 5),
      });
    } else {
      const nextPrimary = primaryImageUrl.trim() || trimmed;
      onChange({
        primaryImageUrl: nextPrimary,
        galleryImages: [nextPrimary, ...rest.filter((u) => u !== nextPrimary), trimmed].slice(0, 5),
      });
    }
    setCustomUrlInput('');
  };

  return (
    <div className="space-y-3.5 rounded-xl bg-[#FAF5F0]/80 dark:bg-[#1B1513] border border-[#E8DDD3] dark:border-[#3A2E29] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
          <ImageIcon className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
          Product Images &amp; Visual Gallery Picker ({normalizedGallery.length}/5 selected)
        </p>
        <span className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
          Click any studio photo to set cover or add to gallery
        </span>
      </div>

      {/* Selected Gallery Strip (Primary + up to 4 extra photos) */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE]">
          Active Product Photos (Star = Primary Storefront Cover):
        </p>
        {normalizedGallery.length === 0 ? (
          <div className="p-3 rounded-lg border border-dashed border-[#DFCFC2] dark:border-[#4A3A33] text-xs text-[#786259] dark:text-[#C9B7AE]">
            No photos selected yet — pick from the Studio Library below or paste an HTTPS photo URL.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {normalizedGallery.map((url, idx) => {
              const isPrimary = url === primaryImageUrl || (idx === 0 && !primaryImageUrl);
              return (
                <div
                  key={`${idPrefix}-sel-${url}`}
                  className={`relative w-20 rounded-xl overflow-hidden border bg-[#FFFDFB] dark:bg-[#241C19] ${
                    isPrimary
                      ? 'border-[#8B6D62] ring-2 ring-[#8B6D62]'
                      : 'border-[#E8DDD3] dark:border-[#3D312C]'
                  }`}
                >
                  <img
                    src={url}
                    alt={isPrimary ? 'Primary cover photo' : `Gallery photo ${idx + 1}`}
                    className="w-20 h-20 object-cover"
                  />
                  {isPrimary && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[9px] font-semibold uppercase rounded bg-[#4A3731]/90 text-white">
                      Cover
                    </span>
                  )}
                  <div className="flex items-center justify-between bg-[#FFFDFB] dark:bg-[#211A17] px-1.5 py-1 border-t border-[#E8DDD3] dark:border-[#3D312C]">
                    <button
                      type="button"
                      disabled={isPrimary}
                      onClick={() => handleSetPrimary(url)}
                      title="Set as primary cover photo"
                      aria-label={`Set photo ${idx + 1} as primary cover`}
                      className="text-[10px] font-medium text-[#8B6D62] dark:text-[#D6B8AA] disabled:opacity-40 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Star className="w-3 h-3" />
                      {isPrimary ? 'Main' : 'Main'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveGalleryPhoto(url)}
                      title="Remove photo"
                      aria-label={`Remove photo ${idx + 1}`}
                      className="text-rose-600 dark:text-rose-400 hover:opacity-80 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom HTTPS Photo URL Input */}
      <div className="space-y-1.5">
        <label htmlFor={`${idPrefix}-custom-url`} className="block text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE]">
          Add Custom HTTPS Photo URL (validated safe for Cloud Firestore):
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Link2 className="w-3.5 h-3.5 text-[#8B6D62] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id={`${idPrefix}-custom-url`}
              type="url"
              value={customUrlInput}
              onChange={(e) => {
                setCustomUrlInput(e.target.value);
                setUrlError(null);
              }}
              placeholder="https://images.example.com/your-product-photo.jpg"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FFFDFB] dark:bg-[#241C19] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleAddCustomUrl(true)}
              className="px-3 py-1.5 text-[11px] font-semibold bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-lg hover:opacity-90 cursor-pointer"
            >
              Set as Cover
            </button>
            <button
              type="button"
              onClick={() => handleAddCustomUrl(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-lg hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add to Gallery
            </button>
          </div>
        </div>
        {urlError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{urlError}</p>}
      </div>

      {/* Category-Filtered Visual Studio Photo Library (all 20 studio photos) */}
      <div className="space-y-2 pt-1 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
            Maison de Petals Studio Photo Library (20 Photos)
          </span>
          <div className="flex flex-wrap gap-1">
            {FILTER_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-0.5 text-[10.5px] font-medium rounded-full border cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                    : 'bg-[#FFFDFB] dark:bg-[#241C19] text-[#786259] dark:text-[#C9B7AE] border-[#E8DDD3] dark:border-[#3D312C]'
                }`}
              >
                {cat === 'ALL' ? 'All' : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 max-h-56 overflow-y-auto pr-1">
          {filteredPresets.map((preset) => {
            const isPrimary = primaryImageUrl === preset.url;
            const inGallery = normalizedGallery.includes(preset.url);
            return (
              <div
                key={`${idPrefix}-preset-${preset.id}`}
                className={`rounded-xl overflow-hidden border bg-[#FFFDFB] dark:bg-[#241C19] flex flex-col ${
                  isPrimary
                    ? 'border-[#8B6D62] ring-2 ring-[#8B6D62]'
                    : inGallery
                    ? 'border-emerald-500 ring-1 ring-emerald-500'
                    : 'border-[#E8DDD3] dark:border-[#3D312C]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSetPrimary(preset.url)}
                  title={`Set "${preset.label}" as primary cover`}
                  className="relative aspect-square w-full overflow-hidden cursor-pointer group"
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  {isPrimary && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[9px] font-semibold bg-[#4A3731]/90 text-white rounded">
                      Cover
                    </span>
                  )}
                </button>
                <div className="p-1.5 space-y-1">
                  <p className="text-[10px] font-medium text-[#4A3731] dark:text-[#F9F2EC] truncate">
                    {preset.label}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleInGallery(preset.url)}
                    className={`w-full py-0.5 text-[9.5px] font-semibold rounded inline-flex items-center justify-center gap-0.5 cursor-pointer ${
                      inGallery
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-[#FAF5F0] dark:bg-[#2B221E] text-[#786259] dark:text-[#C9B7AE] border border-[#E8DDD3] dark:border-[#3D312C] hover:border-[#8B6D62]'
                    }`}
                  >
                    {inGallery ? (
                      <>
                        <Check className="w-2.5 h-2.5" />
                        Selected
                      </>
                    ) : (
                      <>
                        <Plus className="w-2.5 h-2.5" />
                        Gallery
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
