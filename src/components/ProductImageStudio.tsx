import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Search, ShieldCheck, X } from 'lucide-react';
import { buildReadOnlyGallerySlides } from '../domain/orderTracking';
import type { Product } from '../domain/types';

interface ProductImageStudioProps {
  product: Product;
}

/**
 * Flipkart-style Read-Only Product Image Inspector.
 * - Vertical thumbnail rail (desktop) / horizontal strip (mobile)
 * - Smooth cursor-hover magnifier zoom on the main studio photograph
 * - Fullscreen read-only detail lightbox with Prev/Next arrows & keyboard navigation
 * - Strictly read-only: zero image editing, filters, rotation, flip, or variation tools
 */
export function ProductImageStudio({ product }: ProductImageStudioProps) {
  const slides = useMemo(() => buildReadOnlyGallerySlides(product), [product]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Read-only hover zoom state (Flipkart-style magnifier lens)
  const [isHoverZooming, setIsHoverZooming] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });

  useEffect(() => {
    setActiveIndex(0);
    setLightboxOpen(false);
    setIsHoverZooming(false);
  }, [product.id]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxOpen(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % slides.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxOpen, slides.length]);

  const activeSlide = slides[activeIndex] ?? slides[0];

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const stepSlide = (delta: number) => {
    setActiveIndex((prev) => (prev + delta + slides.length) % slides.length);
  };

  return (
    <div className="space-y-3 select-none">
      {/* Flipkart-style Gallery Layout: Vertical Thumbnails + Main Magnifier Stage */}
      <div className="flex flex-col-reverse sm:flex-row gap-3">
        {/* Thumbnail Strip */}
        <div
          role="listbox"
          aria-label="Product detail views"
          className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-x-visible pb-1 sm:pb-0 shrink-0"
        >
          {slides.map((slide, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                aria-label={`Inspect ${slide.label}`}
                onClick={() => setActiveIndex(idx)}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border-2 transition-all shrink-0 bg-[#FFFDFB] dark:bg-[#1C1614] cursor-pointer ${
                  isSelected
                    ? 'border-[#8B6D62] dark:border-[#D6B8AA] ring-2 ring-[#8B6D62]/25 shadow-xs'
                    : 'border-[#E8DDD3] dark:border-[#3D312C] opacity-80 hover:opacity-100 hover:border-[#C4A295]'
                }`}
              >
                <img
                  src={slide.imageUrl}
                  alt={`${product.title} — ${slide.label}`}
                  className={`w-full h-full ${slide.framingClass} pointer-events-none`}
                  draggable={false}
                />
              </button>
            );
          })}
        </div>

        {/* Main High-Resolution Read-Only Stage */}
        <div className="flex-1 min-w-0 space-y-2">
          <div
            onMouseEnter={() => setIsHoverZooming(true)}
            onMouseLeave={() => setIsHoverZooming(false)}
            onMouseMove={handlePointerMove}
            className="relative aspect-[4/4.3] w-full rounded-2xl overflow-hidden bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] group"
          >
            <img
              src={activeSlide.imageUrl}
              alt={`${product.title} — ${activeSlide.label}`}
              draggable={false}
              onClick={() => setLightboxOpen(true)}
              style={
                isHoverZooming
                  ? {
                      transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                      transform: 'scale(1.85)',
                    }
                  : undefined
              }
              className={`w-full h-full cursor-zoom-in transition-transform duration-150 ease-out ${
                isHoverZooming ? 'object-cover' : activeSlide.framingClass
              }`}
            />

            {/* Slide Counter & Expand Prompt */}
            <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-[#1C1412]/70 text-white text-[10px] font-medium backdrop-blur-xs pointer-events-none">
              {activeIndex + 1} / {slides.length} · {activeSlide.label}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxOpen(true);
              }}
              aria-label="Inspect full-screen image details"
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#1C1412]/75 text-white text-[11px] font-medium hover:bg-[#1C1412] transition-colors cursor-pointer"
            >
              <Expand className="w-3.5 h-3.5" />
              <span>Inspect</span>
            </button>

            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepSlide(-1);
                  }}
                  aria-label="Previous product photo"
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-[#FFFDFB]/90 dark:bg-[#211A17]/90 text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepSlide(1);
                  }}
                  aria-label="Next product photo"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-[#FFFDFB]/90 dark:bg-[#211A17]/90 text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Read-Only Detail Caption Bar */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-3.5 py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                {activeSlide.label}
              </span>
              <span className="text-[10px] text-[#786259] dark:text-[#C9B7AE] inline-flex items-center gap-1">
                <Search className="w-3 h-3" />
                Hover to zoom · Click to inspect
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#786259] dark:text-[#C9B7AE]">
              {activeSlide.detailCaption}
            </p>
          </div>
        </div>
      </div>

      {/* Fullscreen Read-Only Image Detail Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full detail gallery for ${product.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
          className="fixed inset-0 z-[70] bg-[#140F0D]/90 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
        >
          <div className="relative bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
            {/* Lightbox Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-[#4A3731] dark:text-[#F9F2EC] truncate">
                  {product.title}
                </p>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                  {activeSlide.label} ({activeIndex + 1} of {slides.length}) · Verified Studio Photo
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close full detail gallery"
                className="p-2 rounded-full text-[#786259] dark:text-[#C9B7AE] hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Lightbox Image Stage */}
            <div className="relative flex-1 bg-[#F4ECE4] dark:bg-[#161110] flex items-center justify-center overflow-hidden min-h-[320px] max-h-[62vh]">
              <img
                src={activeSlide.imageUrl}
                alt={`${product.title} — ${activeSlide.label}`}
                draggable={false}
                className={`max-h-[60vh] w-auto object-contain transition-transform duration-200 ${
                  activeSlide.framingClass.includes('scale-') ? 'scale-[1.12]' : ''
                }`}
              />
              {slides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepSlide(-1)}
                    aria-label="Previous image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#FFFDFB]/95 dark:bg-[#211A17]/95 text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] shadow-md hover:bg-white cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSlide(1)}
                    aria-label="Next image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#FFFDFB]/95 dark:bg-[#211A17]/95 text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] shadow-md hover:bg-white cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {/* Lightbox Caption & Thumbnail Selector */}
            <div className="px-5 py-4 border-t border-[#E8DDD3] dark:border-[#3A2E29] space-y-3">
              <p className="text-xs text-[#4A3731] dark:text-[#E5D7CE]">
                <strong className="text-[#8B6D62] dark:text-[#D6B8AA]">{activeSlide.label}:</strong>{' '}
                {activeSlide.detailCaption}
              </p>
              <div className="flex items-center gap-2 overflow-x-auto">
                {slides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`View ${slide.label}`}
                    className={`flex items-center gap-2 pr-3 pl-1 py-1 rounded-xl border text-left transition-colors shrink-0 cursor-pointer ${
                      idx === activeIndex
                        ? 'border-[#8B6D62] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC]'
                        : 'border-[#E8DDD3] dark:border-[#3D312C] text-[#786259] dark:text-[#C9B7AE] hover:border-[#C4A295]'
                    }`}
                  >
                    <img
                      src={slide.imageUrl}
                      alt=""
                      className={`w-10 h-10 rounded-lg ${slide.framingClass}`}
                      draggable={false}
                    />
                    <span className="text-[11px] font-medium whitespace-nowrap">{slide.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
