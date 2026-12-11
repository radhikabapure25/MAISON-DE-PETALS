import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildCssFilterString,
  buildCssTransformString,
  buildWarmthOverlayRgba,
  clampAdjustments,
  createVariationFilename,
  CURATED_PRODUCT_VARIATIONS,
  DEFAULT_IMAGE_ADJUSTMENTS,
  generateProductVariationBatch,
  isModifiedAdjustments,
  type GeneratedProductVariation,
  type GiftFrameStyle,
  type ImageAdjustments,
  type ProductVariationRecipe,
} from '../domain/imageVariations';

interface ProductImageStudioProps {
  productId: string;
  productTitle: string;
  galleryImages: string[];
  onSelectVariationNote?: (variationLabel: string) => void;
}

const FRAME_OPTIONS: Array<{ id: GiftFrameStyle; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'gold-mat', label: 'Gold Mat' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'botanical-seal', label: 'Wax Seal' },
];

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load product image for canvas rendering.'));
    img.src = src;
  });
}

async function renderAdjustedCanvasDataUrl(
  imageSrc: string,
  adjustments: ImageAdjustments,
  captionLabel: string,
  width = 800,
  height = 600
): Promise<string> {
  const img = await loadHtmlImage(imageSrc);
  const safe = clampAdjustments(adjustments);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // Base warm ivory studio surface
  ctx.fillStyle = '#FAF5F0';
  ctx.fillRect(0, 0, width, height);

  // Frame inset geometry
  let padTop = 0;
  let padSide = 0;
  let padBottom = 0;
  if (safe.frameStyle === 'gold-mat') {
    padTop = Math.round(height * 0.065);
    padSide = Math.round(width * 0.055);
    padBottom = Math.round(height * 0.095);
  } else if (safe.frameStyle === 'polaroid') {
    padTop = Math.round(height * 0.05);
    padSide = Math.round(width * 0.055);
    padBottom = Math.round(height * 0.16);
  } else if (safe.frameStyle === 'botanical-seal') {
    padTop = Math.round(height * 0.045);
    padSide = Math.round(width * 0.045);
    padBottom = Math.round(height * 0.045);
  }

  const drawX = padSide;
  const drawY = padTop;
  const drawW = width - padSide * 2;
  const drawH = height - padTop - padBottom;

  ctx.save();
  ctx.beginPath();
  ctx.rect(drawX, drawY, drawW, drawH);
  ctx.clip();

  // Compute object-fit dimensions
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const isRotatedQuarter = safe.rotateDeg === 90 || safe.rotateDeg === 270;
  const effectiveW = isRotatedQuarter ? naturalH : naturalW;
  const effectiveH = isRotatedQuarter ? naturalW : naturalH;

  const scaleToFit =
    safe.fitMode === 'contain'
      ? Math.min(drawW / effectiveW, drawH / effectiveH)
      : Math.max(drawW / effectiveW, drawH / effectiveH);

  const targetW = naturalW * scaleToFit;
  const targetH = naturalH * scaleToFit;

  const centerX = drawX + drawW / 2 + safe.panX * (width / 400);
  const centerY = drawY + drawH / 2 + safe.panY * (height / 300);

  ctx.translate(centerX, centerY);
  ctx.scale(safe.flipX ? -safe.zoom : safe.zoom, safe.zoom);
  ctx.rotate((safe.rotateDeg * Math.PI) / 180);
  ctx.filter = buildCssFilterString(safe);
  ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
  ctx.filter = 'none';
  ctx.restore();

  // Warmth / coolness color-grade wash
  const warmthRgba = buildWarmthOverlayRgba(safe.warmth);
  if (warmthRgba) {
    ctx.save();
    ctx.fillStyle = warmthRgba;
    ctx.fillRect(drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  // Soft boutique radial vignette
  if (safe.vignette > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      drawX + drawW / 2,
      drawY + drawH / 2,
      Math.min(drawW, drawH) * 0.3,
      drawX + drawW / 2,
      drawY + drawH / 2,
      Math.max(drawW, drawH) * 0.72
    );
    grad.addColorStop(0, 'rgba(28, 20, 18, 0)');
    grad.addColorStop(1, `rgba(28, 20, 18, ${(safe.vignette / 100).toFixed(2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  // Keepsake frame finishing details
  if (safe.frameStyle === 'gold-mat') {
    ctx.strokeStyle = '#C8A56C';
    ctx.lineWidth = Math.max(1.5, width / 420);
    ctx.strokeRect(drawX - 4, drawY - 4, drawW + 8, drawH + 8);
    ctx.strokeStyle = 'rgba(200, 165, 108, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(10, 10, width - 20, height - 20);
    ctx.fillStyle = '#786259';
    ctx.font = `600 ${Math.round(height * 0.024)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `MAISON DE PETALS  ·  ${captionLabel.toUpperCase()}`,
      width / 2,
      height - Math.round(padBottom * 0.36)
    );
  } else if (safe.frameStyle === 'polaroid') {
    ctx.strokeStyle = '#E8DDD3';
    ctx.lineWidth = 1;
    ctx.strokeRect(drawX, drawY, drawW, drawH);
    ctx.fillStyle = '#4A3731';
    ctx.font = `italic ${Math.round(height * 0.032)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `${captionLabel} — Maison de Petals`,
      width / 2,
      height - Math.round(padBottom * 0.42)
    );
  } else if (safe.frameStyle === 'botanical-seal') {
    ctx.strokeStyle = '#D9C8BC';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(drawX, drawY, drawW, drawH);
    // Wax-seal medallion in bottom-right corner
    const sealR = Math.round(Math.min(width, height) * 0.055);
    const sealX = drawX + drawW - sealR * 1.45;
    const sealY = drawY + drawH - sealR * 1.45;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sealX, sealY, sealR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(139, 109, 98, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(246, 236, 228, 0.85)';
    ctx.stroke();
    ctx.fillStyle = '#FFFDFB';
    ctx.font = `600 ${Math.round(sealR * 0.72)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', sealX, sealY + 1);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

export function ProductImageStudio({
  productId,
  productTitle,
  galleryImages,
  onSelectVariationNote,
}: ProductImageStudioProps) {
  const safeGallery = galleryImages.length > 0 ? galleryImages : [''];

  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(DEFAULT_IMAGE_ADJUSTMENTS);
  const [activeLabel, setActiveLabel] = useState<string>('Original Studio');
  const [activeVariationId, setActiveVariationId] = useState<string>('original-studio');
  const [generatedVariations, setGeneratedVariations] = useState<GeneratedProductVariation[]>([]);
  const [variationSeed, setVariationSeed] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [studioTab, setStudioTab] = useState<'variations' | 'controls'>('variations');
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Drag-to-pan refs when zoomed > 1x
  const draggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  // Reset studio cleanly when switching to a different product
  useEffect(() => {
    setActiveGalleryIdx(0);
    setAdjustments(DEFAULT_IMAGE_ADJUSTMENTS);
    setActiveLabel('Original Studio');
    setActiveVariationId('original-studio');
    setGeneratedVariations([]);
    setVariationSeed(0);
    setCompareOriginal(false);
    setLightboxOpen(false);
    setStatusMessage(null);
  }, [productId]);

  const activeImageSrc = safeGallery[activeGalleryIdx] ?? safeGallery[0];
  const isEdited = isModifiedAdjustments(adjustments);

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  const updateAdj = useCallback(
    (patch: Partial<ImageAdjustments>, customLabel?: string) => {
      setAdjustments((prev) => clampAdjustments({ ...prev, ...patch }));
      if (customLabel) {
        setActiveLabel(customLabel);
        setActiveVariationId('custom-edit');
      } else {
        setActiveLabel('Custom Studio Edit');
        setActiveVariationId('custom-edit');
      }
      setCompareOriginal(false);
    },
    []
  );

  const applyPreset = useCallback((recipe: ProductVariationRecipe) => {
    setAdjustments(clampAdjustments(recipe.adjustments));
    setActiveLabel(recipe.label);
    setActiveVariationId(recipe.id);
    setCompareOriginal(false);
  }, []);

  const handleReset = useCallback(() => {
    setAdjustments(DEFAULT_IMAGE_ADJUSTMENTS);
    setActiveLabel('Original Studio');
    setActiveVariationId('original-studio');
    setCompareOriginal(false);
    showToast('Reset image controls to Original Studio.');
  }, [showToast]);

  const handlePrevImage = useCallback(() => {
    if (safeGallery.length > 1) {
      setActiveGalleryIdx((i) => (i - 1 + safeGallery.length) % safeGallery.length);
    } else if (generatedVariations.length > 0) {
      const idx = generatedVariations.findIndex((v) => v.id === activeVariationId);
      const nextIdx = idx <= 0 ? generatedVariations.length - 1 : idx - 1;
      const target = generatedVariations[nextIdx];
      if (target) {
        setAdjustments(clampAdjustments(target.adjustments));
        setActiveLabel(target.label);
        setActiveVariationId(target.id);
      }
    }
  }, [safeGallery.length, generatedVariations, activeVariationId]);

  const handleNextImage = useCallback(() => {
    if (safeGallery.length > 1) {
      setActiveGalleryIdx((i) => (i + 1) % safeGallery.length);
    } else if (generatedVariations.length > 0) {
      const idx = generatedVariations.findIndex((v) => v.id === activeVariationId);
      const nextIdx = (idx + 1) % generatedVariations.length;
      const target = generatedVariations[nextIdx];
      if (target) {
        setAdjustments(clampAdjustments(target.adjustments));
        setActiveLabel(target.label);
        setActiveVariationId(target.id);
      }
    }
  }, [safeGallery.length, generatedVariations, activeVariationId]);

  // Keyboard navigation in lightbox
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxOpen(false);
      } else if (e.key === 'ArrowLeft') {
        handlePrevImage();
      } else if (e.key === 'ArrowRight') {
        handleNextImage();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, handlePrevImage, handleNextImage]);

  // Generate 4 real canvas-rendered variations of the exact same product
  const handleGenerateVariations = async () => {
    if (!activeImageSrc) return;
    setGenerating(true);
    setStatusMessage(null);
    try {
      const batchRecipes = generateProductVariationBatch(variationSeed, 4, 0);
      const rendered: GeneratedProductVariation[] = [];
      for (const recipe of batchRecipes) {
        const dataUrl = await renderAdjustedCanvasDataUrl(
          activeImageSrc,
          recipe.adjustments,
          recipe.label,
          440,
          330
        );
        rendered.push({
          id: recipe.id,
          label: recipe.label,
          subtitle: recipe.subtitle,
          swatchHex: recipe.swatchHex,
          dataUrl,
          adjustments: recipe.adjustments,
          createdAtIso: new Date().toISOString(),
        });
      }
      setGeneratedVariations((prev) => [...rendered, ...prev].slice(0, 8));
      setVariationSeed((s) => s + 1);
      if (rendered[0]) {
        setAdjustments(clampAdjustments(rendered[0].adjustments));
        setActiveLabel(rendered[0].label);
        setActiveVariationId(rendered[0].id);
        setCompareOriginal(false);
      }
      showToast(`Generated ${rendered.length} studio variations of ${productTitle}.`);
    } catch {
      showToast('Could not render variations for this image source.');
    } finally {
      setGenerating(false);
    }
  };

  // Save current manual slider settings as a variation in the strip
  const handleSaveCustomVariation = async () => {
    if (!activeImageSrc) return;
    setGenerating(true);
    try {
      const customNum = generatedVariations.length + 1;
      const label = `Custom Studio #${customNum}`;
      const dataUrl = await renderAdjustedCanvasDataUrl(
        activeImageSrc,
        adjustments,
        label,
        440,
        330
      );
      const saved: GeneratedProductVariation = {
        id: `custom-${Date.now()}`,
        label,
        subtitle: `B${adjustments.brightness} · C${adjustments.contrast} · Hue ${adjustments.hueRotate}°`,
        swatchHex: '#8B6D62',
        dataUrl,
        adjustments: clampAdjustments(adjustments),
        createdAtIso: new Date().toISOString(),
      };
      setGeneratedVariations((prev) => [saved, ...prev].slice(0, 8));
      setActiveLabel(saved.label);
      setActiveVariationId(saved.id);
      setStudioTab('variations');
      showToast(`Saved "${label}" to your product variation strip.`);
    } catch {
      showToast('Could not save custom variation.');
    } finally {
      setGenerating(false);
    }
  };

  // Download full-resolution PNG of the currently viewed variation/edit
  const handleDownloadPng = async () => {
    if (!activeImageSrc) return;
    setExporting(true);
    try {
      const dataUrl = await renderAdjustedCanvasDataUrl(
        activeImageSrc,
        compareOriginal ? DEFAULT_IMAGE_ADJUSTMENTS : adjustments,
        compareOriginal ? 'Original Studio' : activeLabel,
        1000,
        750
      );
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = createVariationFilename(
        productTitle,
        compareOriginal ? 'original' : activeLabel
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast(`Downloaded PNG (${compareOriginal ? 'Original' : activeLabel}).`);
    } catch {
      showToast('Could not export PNG for this image.');
    } finally {
      setExporting(false);
    }
  };

  // Pointer drag handlers for pan when zoomed
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (adjustments.zoom <= 1 || compareOriginal) return;
    draggingRef.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: adjustments.panX,
      panY: adjustments.panY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setAdjustments((prev) =>
      clampAdjustments({
        ...prev,
        panX: dragStartRef.current.panX + dx,
        panY: dragStartRef.current.panY + dy,
      })
    );
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const displayAdj = compareOriginal ? DEFAULT_IMAGE_ADJUSTMENTS : adjustments;
  const warmthOverlay = buildWarmthOverlayRgba(displayAdj.warmth);
  const canNavigate = safeGallery.length > 1 || generatedVariations.length > 1;

  const renderInteractiveStage = (isFullscreen: boolean) => (
    <div
      className={`relative overflow-hidden select-none bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] ${
        isFullscreen ? 'w-full max-w-4xl aspect-[4/3] rounded-2xl' : 'aspect-[4/3] rounded-2xl'
      } ${displayAdj.zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Frame Padding Shell */}
      <div
        className={`w-full h-full transition-all duration-200 ${
          displayAdj.frameStyle === 'gold-mat'
            ? 'p-4 pb-7 bg-[#FAF5F0]'
            : displayAdj.frameStyle === 'polaroid'
            ? 'p-3.5 pb-10 bg-[#FFFDFB]'
            : displayAdj.frameStyle === 'botanical-seal'
            ? 'p-3 bg-[#F6EFE8]'
            : 'p-0'
        }`}
      >
        <div
          className={`relative w-full h-full overflow-hidden ${
            displayAdj.frameStyle === 'gold-mat'
              ? 'ring-2 ring-[#C8A56C] ring-offset-2 ring-offset-[#FAF5F0]'
              : displayAdj.frameStyle === 'polaroid' || displayAdj.frameStyle === 'botanical-seal'
              ? 'border border-[#E4D5C7]'
              : ''
          }`}
        >
          <img
            src={activeImageSrc}
            alt={`${productTitle} — ${compareOriginal ? 'Original Studio' : activeLabel}`}
            referrerPolicy="no-referrer"
            draggable={false}
            style={{
              filter: buildCssFilterString(displayAdj),
              transform: buildCssTransformString(displayAdj),
            }}
            className={`w-full h-full transition-transform duration-150 ${
              displayAdj.fitMode === 'contain' ? 'object-contain' : 'object-cover'
            }`}
          />

          {/* Warmth / Coolness Studio Wash */}
          {warmthOverlay && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{ backgroundColor: warmthOverlay }}
            />
          )}

          {/* Boutique Radial Vignette */}
          {displayAdj.vignette > 0 && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle, rgba(28,20,18,0) 42%, rgba(28,20,18,${(
                  displayAdj.vignette / 100
                ).toFixed(2)}) 100%)`,
              }}
            />
          )}

          {/* Wax-Seal Medallion for Botanical Seal Frame */}
          {displayAdj.frameStyle === 'botanical-seal' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3 right-3 w-8 h-8 rounded-full bg-[#8B6D62]/90 border-2 border-[#F6ECE4]/90 text-[#FFFDFB] font-display text-xs font-semibold flex items-center justify-center shadow-sm"
            >
              M
            </div>
          )}
        </div>
      </div>

      {/* Frame Footer Caption */}
      {displayAdj.frameStyle === 'gold-mat' && (
        <p className="pointer-events-none absolute bottom-1.5 inset-x-0 text-center font-display text-[9px] tracking-[0.2em] uppercase text-[#786259]">
          Maison de Petals · {compareOriginal ? 'Original' : activeLabel}
        </p>
      )}
      {displayAdj.frameStyle === 'polaroid' && (
        <p className="pointer-events-none absolute bottom-2.5 inset-x-0 text-center font-display italic text-xs text-[#4A3731]">
          {compareOriginal ? 'Original Studio' : activeLabel} — Maison de Petals
        </p>
      )}

      {/* Top Overlay Bar: Active Edition Badge & Direct Image Controls */}
      <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 pointer-events-none">
        <span className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1412]/75 text-[#FFFDFB] text-[10.5px] font-medium backdrop-blur-xs max-w-[55%] truncate">
          <Sparkles className="w-3 h-3 text-[#E5C9BC] shrink-0" />
          <span className="truncate">
            {compareOriginal ? 'Comparing Original' : activeLabel}
          </span>
        </span>

        <div className="pointer-events-auto flex items-center gap-1 bg-[#1C1412]/75 text-[#FFFDFB] rounded-full px-1.5 py-1 backdrop-blur-xs">
          <button
            type="button"
            onClick={() => updateAdj({ zoom: adjustments.zoom - 0.25 }, activeLabel)}
            disabled={adjustments.zoom <= 1}
            aria-label="Zoom out image"
            title="Zoom out"
            className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] font-mono tabular-nums px-0.5 min-w-[32px] text-center">
            {Math.round(displayAdj.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => updateAdj({ zoom: adjustments.zoom + 0.25 }, activeLabel)}
            disabled={adjustments.zoom >= 2.6}
            aria-label="Zoom in image"
            title="Zoom in"
            className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateAdj({ rotateDeg: adjustments.rotateDeg + 90 }, activeLabel)}
            aria-label="Rotate image 90 degrees"
            title="Rotate 90°"
            className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateAdj({ flipX: !adjustments.flipX }, activeLabel)}
            aria-label="Flip image horizontally"
            title="Flip horizontally"
            className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
          {isEdited && (
            <button
              type="button"
              onClick={() => setCompareOriginal((v) => !v)}
              aria-label="Compare original and edited image"
              title={compareOriginal ? 'Show edited variation' : 'Compare with original'}
              className={`p-1 rounded-full cursor-pointer ${
                compareOriginal ? 'bg-[#E5C9BC] text-[#1C1412]' : 'hover:bg-white/15'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setLightboxOpen((o) => !o)}
            aria-label={isFullscreen ? 'Exit fullscreen viewer' : 'Open fullscreen viewer'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Prev / Next Navigation Arrows */}
      {canNavigate && (
        <>
          <button
            type="button"
            onClick={handlePrevImage}
            aria-label="Previous product view"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#1C1412]/70 text-white hover:bg-[#1C1412]/90 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNextImage}
            aria-label="Next product view"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#1C1412]/70 text-white hover:bg-[#1C1412]/90 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

    </div>
  );

  return (
    <div className="space-y-3" aria-label="Product Image Studio and Variations">
      {renderInteractiveStage(false)}

      {/* Gallery Thumbnails + Unobstructed Quick Actions (Reset & Download PNG) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Product photo gallery">
          {safeGallery.length > 1 &&
            safeGallery.map((imgSrc, idx) => (
              <button
                key={`${productId}-src-${idx}`}
                type="button"
                onClick={() => setActiveGalleryIdx(idx)}
                aria-label={`View studio photo ${idx + 1} of ${safeGallery.length}`}
                className={`w-12 h-9 rounded-lg overflow-hidden border-2 transition-all bg-[#FFFDFB] dark:bg-[#191311] cursor-pointer ${
                  activeGalleryIdx === idx
                    ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <img
                  src={imgSrc}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
        </div>

        <div className="flex items-center gap-1.5">
          {isEdited && (
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset image adjustments"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFDFB] dark:bg-[#1E1714] border border-[#E8DDD3] dark:border-[#3D312C] text-[#4A3731] dark:text-[#F9F2EC] text-[11px] font-medium hover:bg-[#EDE2D8] dark:hover:bg-[#332824] whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={exporting}
            aria-label="Download current product variation as PNG"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#8B6D62] text-white text-[11px] font-semibold hover:bg-[#73584E] disabled:opacity-60 whitespace-nowrap shadow-xs cursor-pointer"
          >
            <Download className="w-3 h-3" />
            {exporting ? 'Saving…' : 'Download PNG'}
          </button>
        </div>
      </div>

      {/* Studio Control Bar: Switch Between Variations & Fine Image Controls */}
      <div className="bg-[#FFFDFB] dark:bg-[#1E1714] border border-[#E8DDD3] dark:border-[#3D312C] rounded-2xl p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-[#F4ECE4] dark:bg-[#2B221E] rounded-full p-0.5 border border-[#E8DDD3] dark:border-[#3D312C]">
            <button
              type="button"
              onClick={() => setStudioTab('variations')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap transition-colors cursor-pointer ${
                studioTab === 'variations'
                  ? 'bg-[#8B6D62] text-white'
                  : 'text-[#6A554D] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              Variations
              {generatedVariations.length > 0 && (
                <span className="font-mono text-[10px]">({generatedVariations.length})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('controls')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap transition-colors cursor-pointer ${
                studioTab === 'controls'
                  ? 'bg-[#8B6D62] text-white'
                  : 'text-[#6A554D] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              Image Controls
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateVariations()}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-full hover:bg-[#3A2A25] dark:hover:bg-[#73584E] disabled:opacity-60 whitespace-nowrap transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 shrink-0 ${generating ? 'animate-spin' : ''}`} />
            {generating
              ? 'Generating…'
              : generatedVariations.length > 0
              ? 'Generate 4 More'
              : 'Generate 4 Variations'}
          </button>
        </div>

        {/* TAB 1: SAME-PRODUCT VARIATIONS */}
        {studioTab === 'variations' && (
          <div className="space-y-2.5">
            {/* Curated 1-Click Studio Editions */}
            <div>
              <p className="text-[10.5px] font-medium text-[#786259] dark:text-[#C9B7AE] mb-1.5">
                Quick Colorway &amp; Lighting Editions
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CURATED_PRODUCT_VARIATIONS.map((preset) => {
                  const selected = activeVariationId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] font-medium rounded-full border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                          : 'bg-[#FAF5F0] dark:bg-[#2A211D] text-[#4A3731] dark:text-[#F9F2EC] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#352924]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: preset.swatchHex }}
                      />
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Generated Batch Variations Grid */}
            {generatedVariations.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-[#EFE5DC] dark:border-[#332824]">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                    Generated Variations ({generatedVariations.length})
                  </span>
                  {onSelectVariationNote && activeVariationId !== 'original-studio' && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectVariationNote(activeLabel);
                        showToast(`Added "${activeLabel}" colorway note to your gift request.`);
                      }}
                      className="text-[#8B6D62] dark:text-[#E5C9BC] font-semibold hover:underline cursor-pointer"
                    >
                      Request this look →
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {generatedVariations.map((variation) => {
                    const isSelected = activeVariationId === variation.id;
                    return (
                      <button
                        key={variation.id}
                        type="button"
                        onClick={() => {
                          setAdjustments(clampAdjustments(variation.adjustments));
                          setActiveLabel(variation.label);
                          setActiveVariationId(variation.id);
                          setCompareOriginal(false);
                        }}
                        className={`group text-left rounded-xl overflow-hidden border transition-all bg-[#FAF5F0] dark:bg-[#261E1A] cursor-pointer ${
                          isSelected
                            ? 'border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]/40'
                            : 'border-[#E8DDD3] dark:border-[#3D312C] hover:border-[#B69B8F]'
                        }`}
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-[#F4ECE4] dark:bg-[#191311]">
                          <img
                            src={variation.dataUrl}
                            alt={`${productTitle} — ${variation.label} variation`}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                          />
                        </div>
                        <div className="px-2 py-1.5 flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0 border border-black/15"
                            style={{ backgroundColor: variation.swatchHex }}
                          />
                          <span className="text-[10.5px] font-medium text-[#4A3731] dark:text-[#F9F2EC] truncate">
                            {variation.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FINE IMAGE CONTROLS */}
        {studioTab === 'controls' && (
          <div className="space-y-2.5 text-[11px]">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <label className="space-y-0.5">
                <div className="flex justify-between text-[#6A554D] dark:text-[#C9B7AE]">
                  <span>Brightness</span>
                  <span className="font-mono tabular-nums">{adjustments.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={70}
                  max={135}
                  value={adjustments.brightness}
                  onChange={(e) => updateAdj({ brightness: Number(e.target.value) })}
                  className="w-full accent-[#8B6D62] cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#6A554D] dark:text-[#C9B7AE]">
                  <span>Contrast</span>
                  <span className="font-mono tabular-nums">{adjustments.contrast}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={140}
                  value={adjustments.contrast}
                  onChange={(e) => updateAdj({ contrast: Number(e.target.value) })}
                  className="w-full accent-[#8B6D62] cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#6A554D] dark:text-[#C9B7AE]">
                  <span>Saturation</span>
                  <span className="font-mono tabular-nums">{adjustments.saturate}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={170}
                  value={adjustments.saturate}
                  onChange={(e) => updateAdj({ saturate: Number(e.target.value) })}
                  className="w-full accent-[#8B6D62] cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#6A554D] dark:text-[#C9B7AE]">
                  <span>Color Hue</span>
                  <span className="font-mono tabular-nums">{adjustments.hueRotate}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={adjustments.hueRotate}
                  onChange={(e) => updateAdj({ hueRotate: Number(e.target.value) })}
                  className="w-full accent-[#8B6D62] cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#6A554D] dark:text-[#C9B7AE]">
                  <span>Warmth</span>
                  <span className="font-mono tabular-nums">
                    {adjustments.warmth > 0 ? `+${adjustments.warmth}` : adjustments.warmth}
                  </span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={35}
                  value={adjustments.warmth}
                  onChange={(e) => updateAdj({ warmth: Number(e.target.value) })}
                  className="w-full accent-[#8B6D62] cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#6A554D] dark:text-[#C9B7AE]">
                  <span>Vignette</span>
                  <span className="font-mono tabular-nums">{adjustments.vignette}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={45}
                  value={adjustments.vignette}
                  onChange={(e) => updateAdj({ vignette: Number(e.target.value) })}
                  className="w-full accent-[#8B6D62] cursor-pointer"
                />
              </label>
            </div>

            {/* Frame & Fit Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EFE5DC] dark:border-[#332824]">
              <div className="flex flex-wrap items-center gap-1">
                {FRAME_OPTIONS.map((frame) => (
                  <button
                    key={frame.id}
                    type="button"
                    onClick={() => updateAdj({ frameStyle: frame.id })}
                    className={`px-2 py-1 text-[10.5px] font-medium rounded-full border cursor-pointer ${
                      adjustments.frameStyle === frame.id
                        ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white border-[#4A3731] dark:border-[#8B6D62]'
                        : 'bg-[#FAF5F0] dark:bg-[#2A211D] text-[#6A554D] dark:text-[#C9B7AE] border-[#E8DDD3] dark:border-[#3D312C]'
                    }`}
                  >
                    {frame.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  updateAdj({
                    fitMode: adjustments.fitMode === 'cover' ? 'contain' : 'cover',
                  })
                }
                className="px-2.5 py-1 text-[10.5px] font-medium rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2A211D] text-[#4A3731] dark:text-[#F9F2EC] cursor-pointer"
              >
                Fit: {adjustments.fitMode === 'cover' ? 'Fill' : 'Full'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[10.5px] font-medium text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Sliders
              </button>

              <button
                type="button"
                onClick={() => void handleSaveCustomVariation()}
                disabled={generating}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Save Edit as Variation
              </button>
            </div>
          </div>
        )}

        {statusMessage && (
          <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400 font-medium">
            {statusMessage}
          </p>
        )}
      </div>

      {/* Fullscreen Lightbox Overlay */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-[70] bg-[#140F0D]/90 flex flex-col items-center justify-center p-4 gap-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Fullscreen image viewer for ${productTitle}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-[#FFFDFB]">
            <div>
              <p className="font-display text-lg font-semibold">{productTitle}</p>
              <p className="text-xs text-[#D6C5BC]">
                {compareOriginal ? 'Original Studio' : activeLabel} · Drag to pan when zoomed
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close fullscreen image viewer"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {renderInteractiveStage(true)}
        </div>
      )}
    </div>
  );
}
