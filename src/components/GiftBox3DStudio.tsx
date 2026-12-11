import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  PackagePlus,
  Palette,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CLASSIC_LAVENDER_BOX_MAX_SLOTS,
  computeCompositeCartKey,
  evaluateGiftBoxCapacity,
  formatInr,
  GIFT_BOX_SLOT_POINTS,
} from '../domain/commerce';
import {
  GiftBoxStudioController,
  type BoxArtId,
  type BoxFinishId,
  type BoxShapeId,
  type CameraPresetId,
  type GiftBoxSceneItem,
  type RibbonFinishId,
} from '../three/giftBoxScene';
import type { CartLineItem, Product } from '../domain/types';

interface GiftBox3DStudioProps {
  products: Product[];
  onAddGiftBoxToCart: (items: CartLineItem[]) => void;
}

// Rigid keepsake box & satin ribbon are complimentary with curated gifts so 3D Studio & Bag totals match exactly
const BOX_WRAP_FEE_INR = 0;

const BOX_SHAPE_SUGGESTIONS: Array<{ id: BoxShapeId; label: string; hint: string }> = [
  { id: 'rectangle', label: 'Classic Rectangle', hint: 'Spacious hamper box' },
  { id: 'square', label: 'Square Keepsake', hint: 'Balanced boutique cube' },
  { id: 'round', label: 'Round Hatbox', hint: 'Festive floral cylinder' },
  { id: 'hexagon', label: 'Hexagon Artisan', hint: '6-sided craft box' },
  { id: 'heart', label: 'Heart Keepsake', hint: 'Sculpted romantic box' },
];

const BOX_ART_SUGGESTIONS: Array<{ id: BoxArtId; label: string; hint: string }> = [
  { id: 'botanical', label: 'Lavender Sprigs', hint: 'Hand-drawn botanicals' },
  { id: 'mandala', label: 'Jaipur Mandala', hint: 'Golden festive petals' },
  { id: 'constellation', label: 'Starry Night', hint: 'Delicate gold stars' },
  { id: 'floral-arch', label: 'Floral Arch', hint: 'Celebration arch motif' },
  { id: 'minimal-crest', label: 'Gold Crest', hint: 'Clean double border' },
];

const TITLE_SUBTITLE_SUGGESTIONS: Array<{ label: string; title: string; subtitle: string }> = [
  { label: 'Classic', title: 'MAISON DE PETALS', subtitle: 'The Art of Handmade' },
  { label: 'Birthday', title: 'Happy Birthday', subtitle: 'Handmade with love' },
  { label: 'With Love', title: 'With Love', subtitle: 'Little Things, Lovely Feelings' },
  { label: 'Wedding', title: 'Shubh Vivah', subtitle: 'Wedding Keepsake Edition' },
  { label: 'Thank You', title: 'Thank You', subtitle: 'Crafted just for you' },
];

const BOX_FINISHES: Array<{ id: BoxFinishId; label: string; swatch: string }> = [
  { id: 'ivory', label: 'Soft Cream', swatch: '#F6EEE4' },
  { id: 'blush-rose', label: 'Blush Pink', swatch: '#F3D7DF' },
  { id: 'baby-blue', label: 'Baby Blue', swatch: '#C2DFEE' },
  { id: 'lavender', label: 'Lavender', swatch: '#D9CDE8' },
];

const RIBBON_FINISHES: Array<{ id: RibbonFinishId; label: string; hex: string }> = [
  { id: 'deep-lavender', label: 'Cocoa', hex: '#8B6D62' },
  { id: 'blush', label: 'Blush', hex: '#C98C99' },
  { id: 'baby-blue', label: 'Blue', hex: '#6F9DB8' },
  { id: 'champagne', label: 'Gold', hex: '#C9AE84' },
];

export function GiftBox3DStudio({ products, onAddGiftBoxToCart }: GiftBox3DStudioProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GiftBoxStudioController | null>(null);

  const eligibleProducts = useMemo(
    () => products.filter((p) => p.active && p.giftBoxEligible),
    [products]
  );

  // Pre-seed a curated 3-item studio starter box (LARGE=3 + MEDIUM=2 + TINY=1 = 6/6 slots)
  const [selectedProducts, setSelectedProducts] = useState<Array<{ instanceId: string; product: Product }>>(() => {
    const bouquet = eligibleProducts.find((p) => p.model3DType === 'satin_bouquet');
    const mug = eligibleProducts.find((p) => p.model3DType === 'ceramic_mug');
    const daisy = eligibleProducts.find((p) => p.model3DType === 'crochet_daisy');
    const seeded: Array<{ instanceId: string; product: Product }> = [];
    if (bouquet) seeded.push({ instanceId: 'seed-1', product: bouquet });
    if (mug) seeded.push({ instanceId: 'seed-2', product: mug });
    if (daisy) seeded.push({ instanceId: 'seed-3', product: daisy });
    return seeded;
  });

  const [boxShape, setBoxShape] = useState<BoxShapeId>('rectangle');
  const [boxFinish, setBoxFinish] = useState<BoxFinishId>('ivory');
  const [ribbonFinish, setRibbonFinish] = useState<RibbonFinishId>('blush');
  const [boxArt, setBoxArt] = useState<BoxArtId>('botanical');
  const [boxTitle, setBoxTitle] = useState('MAISON DE PETALS');
  const [boxSubtitle, setBoxSubtitle] = useState('The Art of Handmade');
  const [lidOpen, setLidOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [designOpen, setDesignOpen] = useState(false);
  const [boxNote, setBoxNote] = useState('Little things, lovely feelings — handmade with love.');
  const [addedBanner, setAddedBanner] = useState(false);

  const capacity = useMemo(
    () =>
      evaluateGiftBoxCapacity(
        selectedProducts.map((entry) => entry.product.giftBoxSizeSlot),
        CLASSIC_LAVENDER_BOX_MAX_SLOTS
      ),
    [selectedProducts]
  );

  const sceneItems: GiftBoxSceneItem[] = useMemo(
    () =>
      selectedProducts.map((entry) => ({
        instanceId: entry.instanceId,
        modelType: entry.product.model3DType,
        label: entry.product.title,
      })),
    [selectedProducts]
  );

  const boxTotalInr = useMemo(
    () =>
      BOX_WRAP_FEE_INR +
      selectedProducts.reduce((sum, entry) => sum + entry.product.variants[0].priceInr, 0),
    [selectedProducts]
  );

  const activeShapeLabel =
    BOX_SHAPE_SUGGESTIONS.find((s) => s.id === boxShape)?.label ?? 'Classic Rectangle';
  const activeArtLabel =
    BOX_ART_SUGGESTIONS.find((a) => a.id === boxArt)?.label ?? 'Lavender Sprigs';

  // Mount WebGLRenderer once in an isolated ref container
  useEffect(() => {
    if (!canvasMountRef.current) return;
    const controller = new GiftBoxStudioController(canvasMountRef.current, {
      boxShape,
      boxFinish,
      ribbonFinish,
      boxArt,
      boxTitle,
      boxSubtitle,
      lidOpen,
      items: sceneItems,
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Intentionally mounted once so UI updates never tear down WebGL context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push options reactively to Three.js controller
  useEffect(() => {
    controllerRef.current?.updateOptions({
      boxShape,
      boxFinish,
      ribbonFinish,
      boxArt,
      boxTitle,
      boxSubtitle,
      lidOpen,
      items: sceneItems,
    });
  }, [boxShape, boxFinish, ribbonFinish, boxArt, boxTitle, boxSubtitle, lidOpen, sceneItems]);

  // Allow Escape key to dismiss open design/item drawers
  useEffect(() => {
    if (!designOpen && !pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDesignOpen(false);
        setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [designOpen, pickerOpen]);

  const handleCameraPreset = (preset: CameraPresetId) => {
    setCameraPreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  };

  const handleAddItem = (product: Product) => {
    if (!capacity.canAdd(product.giftBoxSizeSlot)) return;
    setSelectedProducts((prev) => [
      ...prev,
      { instanceId: `${product.id}-${Date.now()}-${Math.random()}`, product },
    ]);
  };

  const handleRemoveItem = (instanceId: string) => {
    setSelectedProducts((prev) => prev.filter((item) => item.instanceId !== instanceId));
  };

  const handleAddBoxToBag = () => {
    if (selectedProducts.length === 0) return;
    const giftBoxGroupId = `box-${Date.now()}`;
    const finishLabel = BOX_FINISHES.find((f) => f.id === boxFinish)?.label ?? 'Soft Cream';
    const customBoxName = `${finishLabel} ${activeShapeLabel}`;

    const lineItems: CartLineItem[] = selectedProducts.map(({ product }) => {
      const variant = product.variants[0];
      const customizationPayload = {
        ribbonColor: ribbonFinish,
        giftNote: boxNote.trim() || undefined,
        boxShape: activeShapeLabel,
        boxArt: activeArtLabel,
        boxTitle: boxTitle.trim() || 'MAISON DE PETALS',
        boxSubtitle: boxSubtitle.trim() || 'The Art of Handmade',
      };
      return {
        compositeKey: computeCompositeCartKey(
          product.id,
          variant.id,
          customizationPayload,
          giftBoxGroupId
        ),
        productId: product.id,
        variantId: variant.id,
        variantLabel: variant.label,
        title: product.title,
        imageUrl: product.imageUrl,
        sellerId: product.sellerId,
        sellerName: product.sellerName,
        unitPriceInr: variant.priceInr,
        weightGrams: variant.weightGrams,
        quantity: 1,
        fulfillmentType: product.fulfillmentType,
        craftingLeadDays: Math.max(product.craftingLeadDays, 3),
        isCustomizable: true, // Custom Gift Box triggers server-side RTO COD protection
        giftBoxGroupId,
        giftBoxName: customBoxName,
        customizationPayload,
      };
    });

    onAddGiftBoxToCart(lineItems);
    setAddedBanner(true);
    window.setTimeout(() => setAddedBanner(false), 3000);
  };

  return (
    <section
      className="relative w-full h-[calc(100vh-108px)] min-h-[620px] bg-[#FAF5F0] dark:bg-[#1B1513] overflow-hidden"
      aria-label="Interactive 3D Gift Box Studio"
      data-testid="giftbox-3d-studio"
      data-box-shape={boxShape}
      data-box-art={boxArt}
    >
      {/* Dedicated Empty WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        data-testid="threejs-canvas-mount"
      />

      {/* Minimal Top-Left Spec Header (Solid/RGBA, zero backdrop-filter over WebGL) */}
      <div className="absolute top-4 left-4 z-10 bg-[#FFFDFB]/95 dark:bg-[#211A17]/95 border border-[#E8DDD3] dark:border-[#3D312C] rounded-2xl px-4 py-3 max-w-sm shadow-sm">
        <p className="text-[11px] font-medium text-[#8B6D62] dark:text-[#D6B8AA]">
          3D Gift Box Builder · {activeShapeLabel} · {activeArtLabel}
        </p>
        <h1 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC] leading-tight truncate">
          {boxTitle.trim() || 'MAISON DE PETALS'}
        </h1>
        <p className="text-xs text-[#786259] dark:text-[#C9B7AE] truncate">
          {boxSubtitle.trim() || 'The Art of Handmade'}
        </p>
        <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-1 tabular-nums">
          {selectedProducts.length} gifts ({capacity.usedSlots}/{capacity.maxSlots} spaces) ·{' '}
          <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{formatInr(boxTotalInr)}</strong>{' '}
          <span>(box wrap free)</span>
        </p>
      </div>

      {addedBanner && (
        <div className="absolute top-4 right-4 z-20 bg-[#4A3731] dark:bg-[#8B6D62] text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-md">
          Your custom 3D Gift Box is now in your bag!
        </div>
      )}

      {/* Slide-Over Box Design, Shape, Art & Lid Text Drawer */}
      {designOpen && (
        <div
          className="absolute top-4 bottom-20 right-4 z-30 w-[356px] max-w-[calc(100vw-2rem)] bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-2xl shadow-xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Edit Box Shape, Art, Title and Subtitle"
        >
          <div className="px-4 py-3.5 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Box Shape, Art &amp; Lid Text
              </h2>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                Changes paint live onto your 3D gift box
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDesignOpen(false)}
              aria-label="Close shape and art panel"
              className="p-1.5 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white rounded-lg hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* 1. Editable Box Shape Suggestions */}
            <div>
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-2">
                1. Box Shape Suggestions
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOX_SHAPE_SUGGESTIONS.map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => setBoxShape(shape.id)}
                    className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                      boxShape === shape.id
                        ? 'border-[#8B6D62] dark:border-[#D6B8AA] bg-[#F4ECE4] dark:bg-[#332824] text-[#4A3731] dark:text-white'
                        : 'border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2A211D] text-[#4A3731] dark:text-[#E8DDD3] hover:bg-[#F4ECE4] dark:hover:bg-[#332824]'
                    }`}
                  >
                    <p className="text-xs font-semibold leading-tight">{shape.label}</p>
                    <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                      {shape.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Editable Lid Art Suggestions */}
            <div>
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-2">
                2. Lid Art Suggestions
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOX_ART_SUGGESTIONS.map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setBoxArt(art.id)}
                    className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                      boxArt === art.id
                        ? 'border-[#8B6D62] dark:border-[#D6B8AA] bg-[#F4ECE4] dark:bg-[#332824] text-[#4A3731] dark:text-white'
                        : 'border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2A211D] text-[#4A3731] dark:text-[#E8DDD3] hover:bg-[#F4ECE4] dark:hover:bg-[#332824]'
                    }`}
                  >
                    <p className="text-xs font-semibold leading-tight">{art.label}</p>
                    <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                      {art.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Editable Box Title & Subtitle + Quick Suggestions */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                3. Editable Lid Title &amp; Subtitle
              </p>

              <div className="flex flex-wrap gap-1.5">
                {TITLE_SUBTITLE_SUGGESTIONS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBoxTitle(preset.title);
                      setBoxSubtitle(preset.subtitle);
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-full border border-[#E8DDD3] dark:border-[#42342E] bg-[#F4ECE4] dark:bg-[#2D231F] text-[#73584E] dark:text-[#E5C9BC] hover:bg-[#ECE1D5] dark:hover:bg-[#3A2E29] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div>
                <label
                  htmlFor="box-lid-title"
                  className="block text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE] mb-1"
                >
                  Box Title (printed in gold foil on lid)
                </label>
                <input
                  id="box-lid-title"
                  type="text"
                  maxLength={28}
                  value={boxTitle}
                  onChange={(e) => setBoxTitle(e.target.value)}
                  placeholder="e.g. Happy Birthday"
                  className="w-full px-3 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                />
              </div>

              <div>
                <label
                  htmlFor="box-lid-subtitle"
                  className="block text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE] mb-1"
                >
                  Box Subtitle (printed under title)
                </label>
                <input
                  id="box-lid-subtitle"
                  type="text"
                  maxLength={40}
                  value={boxSubtitle}
                  onChange={(e) => setBoxSubtitle(e.target.value)}
                  placeholder="e.g. For Ananya, with love"
                  className="w-full px-3 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                />
              </div>
            </div>

            {/* 4. Box Color & Ribbon */}
            <div className="space-y-2.5 pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                4. Box Linen Color &amp; Satin Ribbon
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOX_FINISHES.map((finish) => (
                  <button
                    key={finish.id}
                    type="button"
                    onClick={() => setBoxFinish(finish.id)}
                    className={`inline-flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-xl border cursor-pointer ${
                      boxFinish === finish.id
                        ? 'border-[#8B6D62] dark:border-[#D6B8AA] bg-[#F4ECE4] dark:bg-[#332824] text-[#4A3731] dark:text-white'
                        : 'border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#2A211D] text-[#786259] dark:text-[#C9B7AE]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: finish.swatch }}
                    />
                    {finish.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">Ribbon:</span>
                {RIBBON_FINISHES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRibbonFinish(r.id)}
                    aria-label={`Choose ribbon color ${r.label}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-full border cursor-pointer ${
                      ribbonFinish === r.id
                        ? 'border-[#8B6D62] dark:border-[#D6B8AA] bg-[#F4ECE4] dark:bg-[#332824] text-[#4A3731] dark:text-white'
                        : 'border-[#E8DDD3] dark:border-[#3D312C] text-[#786259] dark:text-[#C9B7AE]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.hex }}
                    />
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0] dark:bg-[#191311] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setDesignOpen(false);
                setPickerOpen(true);
              }}
              className="px-3.5 py-2 text-xs font-medium text-[#73584E] dark:text-[#E5C9BC] bg-[#FFFDFB] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#42342E] rounded-full hover:bg-[#F4ECE4] cursor-pointer"
            >
              Pick Gifts Inside
            </button>
            <button
              type="button"
              onClick={() => setDesignOpen(false)}
              className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
            >
              Done Editing
            </button>
          </div>
        </div>
      )}

      {/* Slide-Over Item Picker Sheet */}
      {pickerOpen && (
        <div
          className="absolute top-4 bottom-20 right-4 z-30 w-[340px] max-w-[calc(100vw-2rem)] bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-2xl shadow-xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Choose Gift Box Items"
        >
          <div className="px-4 py-3.5 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">Pick What Goes Inside</h2>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                Box space: {capacity.usedSlots} / {capacity.maxSlots} spaces filled
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Close item picker"
              className="p-1.5 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white rounded-lg hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Capacity Progress Bar */}
          <div className="px-4 py-2.5 bg-[#F4ECE4] dark:bg-[#2B221E] border-b border-[#E8DDD3] dark:border-[#3A2E29]">
            <div className="w-full h-2 bg-[#FFFDFB] dark:bg-[#191311] rounded-full overflow-hidden border border-[#E8DDD3] dark:border-[#42342E]">
              <div
                className="h-full bg-[#8B6D62] dark:bg-[#D6B8AA] transition-all duration-200"
                style={{ width: `${Math.min(100, (capacity.usedSlots / capacity.maxSlots) * 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-1.5">
              Big gift = 3 spaces · Medium = 2 · Small = 1
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Currently in box */}
            <div>
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-2">
                Inside Your Box ({selectedProducts.length})
              </p>
              {selectedProducts.length === 0 ? (
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] bg-[#FAF5F0] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl p-3">
                  Your box is empty. Tap &ldquo;Add&rdquo; below to place gifts inside!
                </p>
              ) : (
                <ul className="space-y-2">
                  {selectedProducts.map(({ instanceId, product }) => (
                    <li
                      key={instanceId}
                      className="flex items-center justify-between gap-2 bg-[#FAF5F0] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#4A3731] dark:text-[#F9F2EC] truncate">{product.title}</p>
                        <p className="text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                          {product.giftBoxSizeSlot} ({GIFT_BOX_SLOT_POINTS[product.giftBoxSizeSlot]} space) ·{' '}
                          {formatInr(product.variants[0].priceInr)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(instanceId)}
                        aria-label={`Remove ${product.title} from gift box`}
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Eligible Items */}
            <div>
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-2">Add Handmade Gifts</p>
              <div className="space-y-2">
                {eligibleProducts.map((product) => {
                  const pts = GIFT_BOX_SLOT_POINTS[product.giftBoxSizeSlot];
                  const fits = capacity.canAdd(product.giftBoxSizeSlot);
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 bg-[#FFFDFB] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#4A3731] dark:text-[#F9F2EC] truncate">{product.title}</p>
                        <p className="text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                          {pts} space · {formatInr(product.variants[0].priceInr)}
                          {product.vendorDetails ? ` · ${product.vendorDetails.city}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!fits}
                        onClick={() => handleAddItem(product)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-full bg-[#8B6D62] text-white hover:bg-[#73584E] disabled:bg-[#E8DDD3] dark:disabled:bg-[#352A25] disabled:text-[#9A857C] shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {fits ? 'Add' : 'Full'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Free Gift Card Note */}
            <div>
              <label htmlFor="box-calligraphy-note" className="block text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1">
                Free Handwritten Card Message
              </label>
              <textarea
                id="box-calligraphy-note"
                rows={2}
                maxLength={140}
                value={boxNote}
                onChange={(e) => setBoxNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl focus:outline-none focus:border-[#8B6D62]"
              />
            </div>
          </div>

          <div className="p-4 border-t border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0] dark:bg-[#191311]">
            <button
              type="button"
              disabled={selectedProducts.length === 0}
              onClick={() => {
                handleAddBoxToBag();
                setPickerOpen(false);
              }}
              className="w-full py-2.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-50 cursor-pointer"
            >
              Add Gift Box to Bag · {formatInr(boxTotalInr)}
            </button>
          </div>
        </div>
      )}

      {/* Compact Collapsible Bottom Control Dock (Zero Viewport Occlusion, no backdrop-filter) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(1040px,95vw)]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-medium bg-[#FFFDFB]/95 dark:bg-[#211A17]/95 text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] border-b-0 rounded-t-xl shadow-xs hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" /> Show Box Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> Hide Controls
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="bg-[#FFFDFB]/96 dark:bg-[#211A17]/96 border border-[#E8DDD3] dark:border-[#3D312C] rounded-2xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-center gap-3.5">
            {/* Box Finish Swatches */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE] whitespace-nowrap">Color:</span>
              {BOX_FINISHES.map((finish) => (
                <button
                  key={finish.id}
                  type="button"
                  onClick={() => setBoxFinish(finish.id)}
                  aria-label={`Box finish ${finish.label}`}
                  title={finish.label}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    boxFinish === finish.id ? 'border-[#8B6D62] dark:border-white scale-110' : 'border-black/15'
                  }`}
                  style={{ backgroundColor: finish.swatch }}
                />
              ))}
            </div>

            <div className="h-5 w-px bg-[#E8DDD3] dark:bg-[#3D312C] hidden md:block" />

            {/* Ribbon & Lid */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE] whitespace-nowrap">Ribbon:</span>
              {RIBBON_FINISHES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRibbonFinish(r.id)}
                  aria-label={`Ribbon color ${r.label}`}
                  title={r.label}
                  className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                    ribbonFinish === r.id ? 'border-[#4A3731] dark:border-white scale-110' : 'border-white dark:border-[#211A17] shadow-xs'
                  }`}
                  style={{ backgroundColor: r.hex }}
                />
              ))}

              <button
                type="button"
                onClick={() => setLidOpen((o) => !o)}
                className="ml-1 px-3 py-1 text-xs font-medium rounded-full border border-[#E8DDD3] dark:border-[#42342E] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] whitespace-nowrap cursor-pointer"
              >
                {lidOpen ? 'Close Lid' : 'Open Lid'}
              </button>
            </div>

            <div className="h-5 w-px bg-[#E8DDD3] dark:bg-[#3D312C] hidden md:block" />

            {/* Camera Views */}
            <div className="flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-[#786259] dark:text-[#C9B7AE] mr-0.5" />
              {(['overview', 'inside', 'detail'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleCameraPreset(preset)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-full capitalize whitespace-nowrap cursor-pointer ${
                    cameraPreset === preset
                      ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:bg-[#F4ECE4] dark:hover:bg-[#332824]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-[#E8DDD3] dark:bg-[#3D312C] hidden md:block" />

            {/* Shape & Art Editor, Item Picker & Add to Bag */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  setDesignOpen((o) => !o);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border whitespace-nowrap cursor-pointer ${
                  designOpen
                    ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white border-[#4A3731] dark:border-[#8B6D62]'
                    : 'border-[#8B6D62] dark:border-[#D6B8AA] text-[#73584E] dark:text-[#E5C9BC] bg-[#FFFDFB] dark:bg-[#2B221E] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29]'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                Shape, Art &amp; Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setDesignOpen(false);
                  setPickerOpen((o) => !o);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border whitespace-nowrap cursor-pointer ${
                  pickerOpen
                    ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white border-[#4A3731] dark:border-[#8B6D62]'
                    : 'border-[#E8DDD3] dark:border-[#42342E] text-[#4A3731] dark:text-[#F9F2EC] bg-[#FFFDFB] dark:bg-[#2B221E] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29]'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                Items ({capacity.usedSlots}/{capacity.maxSlots})
              </button>
              <button
                type="button"
                disabled={selectedProducts.length === 0}
                onClick={handleAddBoxToBag}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-full bg-[#8B6D62] text-white hover:bg-[#73584E] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Add Box · {formatInr(boxTotalInr)}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
