import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, Upload, X } from 'lucide-react';
import { computeCompositeCartKey, formatInr } from '../domain/commerce';
import { validateUploadedPhoto } from '../domain/apiClient';
import { PincodeChecker } from './PincodeChecker';
import { ProductImageStudio } from './ProductImageStudio';
import type {
  CartLineItem,
  CustomizationPayload,
  PinCodeServiceability,
  Product,
} from '../domain/types';

interface ProductDetailModalProps {
  product: Product | null;
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onClose: () => void;
  onAddToCart: (item: CartLineItem) => void;
}

export function ProductDetailModal({
  product,
  pincode,
  pinInfo,
  onPincodeChecked,
  onClose,
  onAddToCart,
}: ProductDetailModalProps) {
  const [variantId, setVariantId] = useState(product?.variants[0]?.id ?? '');
  const [engravingText, setEngravingText] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [ribbonColor, setRibbonColor] = useState(
    product?.customizationSchema.ribbonColors?.[0] ?? ''
  );
  const [photoName, setPhotoName] = useState<string | undefined>(undefined);
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);
  const [photoVerified, setPhotoVerified] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    setVariantId(product?.variants[0]?.id ?? '');
    setRibbonColor(product?.customizationSchema.ribbonColors?.[0] ?? '');
    setEngravingText('');
    setGiftNote('');
    setPhotoName(undefined);
    setPhotoPreview(undefined);
    setPhotoVerified(false);
    setPhotoError(null);
    setUploadingPhoto(false);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const selectedVariant =
    product.variants.find((v) => v.id === variantId) ?? product.variants[0];

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setPhotoVerified(false);

    if (file.size > 4 * 1024 * 1024) {
      setPhotoError('Please choose a smaller photo (under 4 MB).');
      return;
    }

    setUploadingPhoto(true);
    try {
      const headerBuffer = await file.slice(0, 32).arrayBuffer();
      const bytes = new Uint8Array(headerBuffer);
      let binary = '';
      bytes.forEach((b) => {
        binary += String.fromCharCode(b);
      });
      const base64Header = btoa(binary);

      const result = await validateUploadedPhoto({
        fileName: file.name,
        base64Header,
        sizeBytes: file.size,
        headerBytes: bytes,
      });
      if (!result.ok) {
        console.error('[Photo Validation API Error]', {
          fileName: file.name,
          sizeBytes: file.size,
          error: result.error,
        });
        setPhotoError(result.error || 'Please pick a real JPG, PNG, or WebP photo.');
        setPhotoName(undefined);
        setPhotoPreview(undefined);
        return;
      }

      setPhotoName(file.name);
      setPhotoVerified(true);
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotoPreview(reader.result);
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('[Photo Validation Exception]', {
        fileName: file.name,
        message: err instanceof Error ? err.message : String(err),
      });
      setPhotoError('Could not check your photo. Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: CustomizationPayload = {
      ...(engravingText.trim() ? { engravingText: engravingText.trim() } : {}),
      ...(giftNote.trim() ? { giftNote: giftNote.trim() } : {}),
      ...(ribbonColor ? { ribbonColor } : {}),
      ...(photoName ? { uploadedPhotoName: photoName, photoMagicVerified: photoVerified } : {}),
      ...(photoPreview ? { uploadedPhotoDataUrl: photoPreview } : {}),
    };

    const compositeKey = computeCompositeCartKey(
      product.id,
      selectedVariant.id,
      payload,
      null
    );

    onAddToCart({
      compositeKey,
      productId: product.id,
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      title: product.title,
      imageUrl: product.imageUrl,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      unitPriceInr: selectedVariant.priceInr,
      weightGrams: selectedVariant.weightGrams,
      quantity: 1,
      fulfillmentType: product.fulfillmentType,
      craftingLeadDays: product.craftingLeadDays,
      isCustomizable: product.isCustomizable,
      giftBoxGroupId: null,
      customizationPayload: payload,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1412]/65 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${product.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-3xl max-w-5xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden shadow-xl text-[#4A3731] dark:text-[#F9F2EC]">
        <div className="shrink-0 flex items-center justify-between px-6 py-3.5 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
            {product.category} · Made by {product.sellerName}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="p-2 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 overflow-y-auto flex-1">
          {/* Left Flipkart-Style Read-Only Image Gallery & Studio Provenance */}
          <div className="md:col-span-5 bg-[#F4ECE4] dark:bg-[#2A211D] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <ProductImageStudio product={product} />

            <div className="space-y-3">
              <div className="text-xs text-[#786259] dark:text-[#C9B7AE] space-y-2">
                <p className="font-medium text-[#4A3731] dark:text-[#F9F2EC]">About This Treasure</p>
                <p>{product.description}</p>
                {(product.material || product.dimensions || product.careInstructions) && (
                  <dl className="pt-2 border-t border-[#E8DDD3] dark:border-[#3D312C] space-y-1 text-[11px]">
                    {product.material && (
                      <div className="flex gap-1.5">
                        <dt className="font-semibold text-[#5C453D] dark:text-[#E5C9BC] shrink-0">
                          Materials:
                        </dt>
                        <dd>{product.material}</dd>
                      </div>
                    )}
                    {product.dimensions && (
                      <div className="flex gap-1.5">
                        <dt className="font-semibold text-[#5C453D] dark:text-[#E5C9BC] shrink-0">
                          Dimensions:
                        </dt>
                        <dd>{product.dimensions}</dd>
                      </div>
                    )}
                    {product.careInstructions && (
                      <div className="flex gap-1.5">
                        <dt className="font-semibold text-[#5C453D] dark:text-[#E5C9BC] shrink-0">
                          Care:
                        </dt>
                        <dd>{product.careInstructions}</dd>
                      </div>
                    )}
                  </dl>
                )}
                <p className="font-mono text-[11px] text-[#8B6D62] dark:text-[#D6B8AA]">
                  Time to make:{' '}
                  {product.fulfillmentType === 'READY_TO_SHIP'
                    ? 'Ready now (ships in 1 day)'
                    : `Handmade for you (${product.craftingLeadDays} days)`}{' '}
                  · {selectedVariant.weightGrams}g parcel
                </p>
              </div>

              {product.vendorDetails && (
                <div
                  className="pt-3 border-t border-[#E8DDD3] dark:border-[#3D312C] text-[11px] text-[#786259] dark:text-[#B8A298] space-y-1"
                  aria-label="Vendor and Maker Details"
                >
                  <p className="font-medium text-[#5C453D] dark:text-[#E5C9BC]">
                    Studio &amp; Maker Provenance
                  </p>
                  <p>
                    {product.vendorDetails.studioName} · Lead artisan:{' '}
                    {product.vendorDetails.artisanLead}
                  </p>
                  <p>
                    Dispatched from {product.vendorDetails.city}, {product.vendorDetails.state} (PIN{' '}
                    <span className="font-mono">{product.vendorDetails.pickupPincode}</span>) · Est.{' '}
                    {product.vendorDetails.establishedYear}
                    {product.vendorDetails.gstVerified ? ' · GST Verified' : ''}
                  </p>
                  <p className="text-[10.5px] leading-relaxed text-[#8B766D] dark:text-[#A69288]">
                    {product.vendorDetails.craftSpecialty} · {product.vendorDetails.packagingNote}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Contiguous Purchase Module */}
          <form onSubmit={handleSubmit} className="md:col-span-7 p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-0.5">
                {product.title}
              </h2>
              {product.subtitle && (
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mb-1.5">
                  {product.subtitle}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="font-mono text-xl font-semibold tabular-nums text-[#8B6D62] dark:text-[#E5C9BC]">
                  {formatInr(selectedVariant.priceInr)}
                  <span className="text-xs font-sans font-normal text-[#786259] dark:text-[#C9B7AE] ml-2">
                    All taxes included
                  </span>
                </p>
                <span
                  className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                    selectedVariant.stockQty > 5
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : selectedVariant.stockQty > 0
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  {selectedVariant.stockQty > 5
                    ? `In stock (${selectedVariant.stockQty} available)`
                    : selectedVariant.stockQty > 0
                    ? `Only ${selectedVariant.stockQty} left in studio`
                    : 'Currently out of stock'}
                </span>
              </div>
            </div>

            {/* Variants */}
            <div>
              <p className="text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] mb-2">
                Pick a Size
              </p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVariantId(v.id)}
                    className={`px-4 py-2 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                      selectedVariant.id === v.id
                        ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                        : 'bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#332824]'
                    }`}
                  >
                    {v.label} · {formatInr(v.priceInr)}
                  </button>
                ))}
              </div>
            </div>

            {/* Customization Fields */}
            {product.isCustomizable && (
              <div className="space-y-3.5 pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                {product.customizationSchema.allowEngraving && (
                  <div>
                    <label
                      htmlFor="pdp-engraving"
                      className="block text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      Name to Write on Wooden Tag (up to {product.customizationSchema.maxEngravingChars}{' '}
                      letters)
                    </label>
                    <input
                      id="pdp-engraving"
                      type="text"
                      maxLength={product.customizationSchema.maxEngravingChars ?? 20}
                      value={engravingText}
                      onChange={(e) => setEngravingText(e.target.value)}
                      placeholder="e.g. For Meera"
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62] dark:focus:border-[#D6B8AA]"
                    />
                    <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-1">
                      Buying for two people? Add one name to your bag, then add another—we keep them
                      separate!
                    </p>
                  </div>
                )}

                {product.customizationSchema.ribbonColors && (
                  <div>
                    <p className="text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] mb-1.5">
                      Pick a Ribbon Color
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {product.customizationSchema.ribbonColors.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setRibbonColor(color)}
                          className={`px-3.5 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                            ribbonColor === color
                              ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white border-[#4A3731] dark:border-[#8B6D62]'
                              : 'bg-[#F4ECE4] dark:bg-[#2A211D] text-[#4A3731] dark:text-[#F9F2EC] border-[#E8DDD3] dark:border-[#3D312C]'
                          }`}
                        >
                          {color}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {product.customizationSchema.allowGiftNote && (
                  <div>
                    <label
                      htmlFor="pdp-giftnote"
                      className="block text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      Sweet Message for Free Gift Card (optional)
                    </label>
                    <textarea
                      id="pdp-giftnote"
                      rows={2}
                      maxLength={product.customizationSchema.maxGiftNoteChars ?? 140}
                      value={giftNote}
                      onChange={(e) => setGiftNote(e.target.value)}
                      placeholder="Write a short message we will write by hand on the card…"
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62] dark:focus:border-[#D6B8AA]"
                    />
                  </div>
                )}

                {product.customizationSchema.allowPhotoUpload && (
                  <div>
                    <label
                      htmlFor="pdp-photo"
                      className="block text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      Add Your Photo (JPG or PNG · Under 4 MB)
                    </label>
                    <div className="flex items-center gap-3">
                      <label
                        htmlFor="pdp-photo"
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#F4ECE4] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-full cursor-pointer hover:bg-[#ECE1D5] dark:hover:bg-[#3A2E29]"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingPhoto ? 'Checking photo…' : 'Choose Photo'}
                      </label>
                      <input
                        id="pdp-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoChange}
                        className="sr-only"
                      />
                      {photoVerified && photoName && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {photoName} (Safe &amp; Ready)
                        </span>
                      )}
                    </div>
                    {photoError && (
                      <p className="text-xs text-rose-700 dark:text-rose-400 mt-1">{photoError}</p>
                    )}
                  </div>
                )}

                <div className="flex items-start gap-2 bg-[#E6F2F8] dark:bg-[#1C2A32] border border-[#C2DFEE] dark:border-[#2E4654] rounded-xl px-3.5 py-2.5 text-xs text-[#374B57] dark:text-[#D9E9F2]">
                  <ShieldAlert className="w-4 h-4 text-[#5A8AA6] dark:text-[#8EC0DB] shrink-0 mt-0.5" />
                  <span>
                    Because we make this gift specially for you, online payment (or 30% upfront by
                    UPI above ₹1,500) is used at checkout.
                  </span>
                </div>
              </div>
            )}

            {/* Pin-Code ETA Check */}
            <div className="pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
              <p className="text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] mb-2">
                Check When It Will Reach Your PIN Code
              </p>
              <PincodeChecker
                pincode={pincode}
                pinInfo={pinInfo}
                onPincodeChecked={onPincodeChecked}
                craftingLeadDays={product.craftingLeadDays}
                weightGrams={selectedVariant.weightGrams}
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-sm font-medium text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors cursor-pointer"
              >
                Add to Bag · {formatInr(selectedVariant.priceInr)}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
