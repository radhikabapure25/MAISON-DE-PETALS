import { buildGoogleMapsPinUrl, formatFullDeliveryAddress, validateSafeImageUrl } from './addressAndMedia';
import type { DeliveryAddress, OrderRecord, OrderStatus, Product } from './types';

export interface OrderLineSnapshot {
  productId: string;
  title: string;
  variantLabel: string;
  imageUrl: string;
  quantity: number;
  unitPriceInr: number;
  sellerName: string;
  personalizationNote?: string;
}

export interface OrderEnrichmentMeta {
  paymentRailLabel?: string;
  paymentRef?: string;
  shippingFeeInr?: number;
  saturdayDiscountInr?: number;
  courierName?: string;
  destCityState?: string;
  buyerEmail?: string;
  gstin?: string;
  businessName?: string;
  deliveryAddress?: DeliveryAddress;
  itemsSnapshot?: OrderLineSnapshot[];
}

export interface OrderTrackingStep {
  key: 'CONFIRMED' | 'CRAFTING' | 'PACKED' | 'SHIPPED' | 'DELIVERED';
  label: string;
  sublabel: string;
  state: 'completed' | 'current' | 'upcoming' | 'cancelled';
}

export interface ProductGallerySlide {
  id: string;
  imageUrl: string;
  label: string;
  detailCaption: string;
  framingClass: string;
}

const ORDER_META_STORAGE_KEY = 'mdp_order_meta_v1';

export function readOrderEnrichmentMap(): Record<string, OrderEnrichmentMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ORDER_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, OrderEnrichmentMeta>) : {};
  } catch {
    return {};
  }
}

export function saveOrderEnrichmentMeta(orderNumber: string, meta: OrderEnrichmentMeta): void {
  if (typeof window === 'undefined' || !orderNumber) return;
  try {
    const existing = readOrderEnrichmentMap();
    const keys = Object.keys(existing);
    if (keys.length >= 60) {
      delete existing[keys[0]];
    }
    existing[orderNumber] = meta;
    window.localStorage.setItem(ORDER_META_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota errors
  }
}

export function getOrderEnrichmentMeta(orderNumber: string): OrderEnrichmentMeta | null {
  const map = readOrderEnrichmentMap();
  return map[orderNumber] ?? null;
}

/**
 * Computes Flipkart-style horizontal tracking milestones from OrderStatus.
 */
export function buildOrderTrackingSteps(
  status: OrderStatus,
  estimatedDeliveryText: string
): OrderTrackingStep[] {
  const base: Array<{ key: OrderTrackingStep['key']; label: string; sublabel: string }> = [
    { key: 'CONFIRMED', label: 'Order Confirmed', sublabel: 'Received by Maison de Petals' },
    { key: 'CRAFTING', label: 'Handcrafting', sublabel: 'Artisan studio preparing your gift' },
    { key: 'PACKED', label: 'Quality Checked', sublabel: 'Drop-safe craft box & ribbon seal' },
    { key: 'SHIPPED', label: 'Shipped', sublabel: 'Dispatched via pan-India air courier' },
    { key: 'DELIVERED', label: 'Delivered', sublabel: estimatedDeliveryText || 'Handed to recipient' },
  ];

  if (status === 'CANCELLED') {
    return base.map((step, idx) => ({
      ...step,
      state: idx === 0 ? 'completed' : 'cancelled',
    }));
  }

  const activeIndexByStatus: Record<Exclude<OrderStatus, 'CANCELLED'>, number> = {
    CONFIRMED: 0,
    CRAFTING: 1,
    SHIPPED: 3,
    DELIVERED: 4,
  };
  const currentIdx = activeIndexByStatus[status] ?? 0;

  return base.map((step, idx) => {
    if (status === 'DELIVERED') {
      return { ...step, state: 'completed' };
    }
    if (idx < currentIdx) return { ...step, state: 'completed' };
    if (idx === currentIdx) return { ...step, state: 'current' };
    return { ...step, state: 'upcoming' };
  });
}

/**
 * Merges built-in curated catalog with Firestore / Admin overrides & newly created products.
 * Overrides with the same ID replace the built-in entry (preserving rich media/vendor metadata),
 * and `active: false` hides an item from the public storefront while keeping it manageable in Admin.
 */
export function mergeCatalogWithAdminProducts(
  baseCatalog: Product[],
  adminOrSellerProducts: Product[],
  options: { includeHidden?: boolean } = {}
): Product[] {
  const overrideMap = new Map<string, Product>();
  const customProducts: Product[] = [];
  const baseIds = new Set(baseCatalog.map((p) => p.id));

  for (const item of adminOrSellerProducts) {
    if (baseIds.has(item.id)) {
      overrideMap.set(item.id, item);
    } else {
      customProducts.push(item);
    }
  }

  const mergedBase = baseCatalog.map((baseItem) => {
    const ov = overrideMap.get(baseItem.id);
    if (!ov) return baseItem;
    const baseFirstVariant = baseItem.variants[0];
    const overrideFirstVariant = ov.variants[0];
    const safeImg = ov.imageUrl && validateSafeImageUrl(ov.imageUrl).valid ? ov.imageUrl : baseItem.imageUrl;
    const safeGallery =
      ov.galleryImages && ov.galleryImages.length > 0
        ? ov.galleryImages.filter((u) => validateSafeImageUrl(u).valid)
        : undefined;
    return {
      ...baseItem,
      title: ov.title || baseItem.title,
      subtitle: ov.subtitle || baseItem.subtitle,
      description: ov.description || baseItem.description,
      pickupPincode: ov.pickupPincode || baseItem.pickupPincode,
      category: ov.category || baseItem.category,
      imageUrl: safeImg,
      galleryImages:
        safeGallery && safeGallery.length > 0
          ? safeGallery
          : safeImg !== baseItem.imageUrl
          ? [safeImg, ...(baseItem.galleryImages?.filter((u) => u !== safeImg) ?? [])].slice(0, 5)
          : baseItem.galleryImages,
      material: ov.material ?? baseItem.material,
      dimensions: ov.dimensions ?? baseItem.dimensions,
      careInstructions: ov.careInstructions ?? baseItem.careInstructions,
      fulfillmentType: ov.fulfillmentType || baseItem.fulfillmentType,
      craftingLeadDays: ov.craftingLeadDays ?? baseItem.craftingLeadDays,
      giftBoxEligible: ov.giftBoxEligible ?? baseItem.giftBoxEligible,
      giftBoxSizeSlot: ov.giftBoxSizeSlot || baseItem.giftBoxSizeSlot,
      isCustomizable: ov.isCustomizable ?? baseItem.isCustomizable,
      active: ov.active,
      variants: baseItem.variants.map((v, idx) =>
        idx === 0 && overrideFirstVariant
          ? {
              ...v,
              label: overrideFirstVariant.label || baseFirstVariant.label,
              priceInr: overrideFirstVariant.priceInr ?? baseFirstVariant.priceInr,
              weightGrams: overrideFirstVariant.weightGrams ?? baseFirstVariant.weightGrams,
              stockQty: overrideFirstVariant.stockQty ?? baseFirstVariant.stockQty,
            }
          : v
      ),
    };
  });

  const combined = [...customProducts, ...mergedBase];
  if (options.includeHidden) return combined;
  return combined.filter((p) => p.active !== false);
}

/**
 * Builds Flipkart-style read-only product detail inspection slides for any product.
 * Strictly read-only: no filters, no color editing, no variation generation.
 */
export function buildReadOnlyGallerySlides(
  product: Pick<Product, 'id' | 'title' | 'imageUrl' | 'galleryImages' | 'category' | 'sellerName' | 'fulfillmentType' | 'craftingLeadDays' | 'vendorDetails'>
): ProductGallerySlide[] {
  const rawImages =
    product.galleryImages && product.galleryImages.length > 0
      ? product.galleryImages
      : [product.imageUrl];
  const primary = rawImages[0] || product.imageUrl;

  if (rawImages.length >= 3) {
    return rawImages.slice(0, 5).map((img, idx) => ({
      id: `${product.id}-img-${idx}`,
      imageUrl: img,
      label: idx === 0 ? 'Main Studio View' : `Detail View ${idx + 1}`,
      detailCaption:
        idx === 0
          ? `${product.title} · Handcrafted by ${product.sellerName}`
          : `Authentic studio photograph #${idx + 1} · ${product.category}`,
      framingClass: 'object-cover object-center',
    }));
  }

  // Provide 4 crisp read-only inspection angles (Main, Close-up Craft Texture, Upper Detail, Packaging/Studio Perspective)
  const packagingText =
    product.vendorDetails?.packagingNote ||
    'Packed in drop-safe double-wall craft carton with satin ribbon seal.';
  const studioCity = product.vendorDetails
    ? `${product.vendorDetails.city}, ${product.vendorDetails.state}`
    : 'Indian Artisan Studio';

  return [
    {
      id: `${product.id}-main`,
      imageUrl: primary,
      label: 'Studio Front View',
      detailCaption: `Full studio view of ${product.title} · Crafted by ${product.sellerName} (${studioCity}).`,
      framingClass: 'object-cover object-center',
    },
    {
      id: `${product.id}-closeup`,
      imageUrl: rawImages[1] || primary,
      label: 'Craft Detail Close-Up',
      detailCaption: `Macro inspection of handmade finish, stitching/glaze quality, and material authenticity.`,
      framingClass: 'object-cover object-center scale-[1.28]',
    },
    {
      id: `${product.id}-top`,
      imageUrl: primary,
      label: 'Upper Finish & Rim',
      detailCaption: `${
        product.fulfillmentType === 'READY_TO_SHIP'
          ? 'Ready-to-ship studio piece (dispatches in 1 business day).'
          : `Made fresh to order in ${product.craftingLeadDays} crafting days.`
      }`,
      framingClass: 'object-cover object-top scale-[1.18]',
    },
    {
      id: `${product.id}-giftpack`,
      imageUrl: primary,
      label: 'Gift Presentation',
      detailCaption: packagingText,
      framingClass: 'object-cover object-bottom scale-[1.14]',
    },
  ];
}

/**
 * Escapes and serializes Orders into a clean RFC-4180 CSV string for Admin export.
 */
export function buildOrdersCsv(orders: OrderRecord[]): string {
  const escapeCell = (val: unknown): string => {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Order Number',
    'Date',
    'Customer Name',
    'Recipient Phone',
    'PIN Code',
    'Full Doorstep Address',
    'Landmark',
    'Delivery Instructions',
    'Map Pin Link',
    'Status',
    'Payment Method',
    'Total (INR)',
    'Upfront Paid (INR)',
    'COD Balance (INR)',
    'Items Count',
    'Items Summary',
    'Estimated Delivery',
  ];

  const rows = orders.map((o) => {
    const addr = o.deliveryAddress;
    const mapUrl = addr ? buildGoogleMapsPinUrl(addr.lat, addr.lng) || '' : '';
    return [
      o.orderNumber,
      o.createdAtLabel,
      o.customerName,
      addr?.phone ? `+91 ${addr.phone}` : '',
      o.destPincode,
      addr ? formatFullDeliveryAddress(addr) : '',
      addr?.landmark ?? '',
      addr?.deliveryInstructions ?? '',
      mapUrl,
      o.status,
      o.paymentMethod,
      o.totalInr,
      o.upfrontPaidInr,
      o.codBalanceInr,
      o.itemCount,
      o.itemSummary,
      o.estimatedDeliveryText,
    ]
      .map(escapeCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}
