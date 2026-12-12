import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  MapPin,
  Minus,
  Navigation,
  Package,
  Phone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  evaluateCartFulfillmentAndCod,
  formatInr,
  isValidIndianPincode,
} from '../domain/commerce';
import {
  buildGoogleMapsPinUrl,
  formatFullDeliveryAddress,
  normalizeIndianPhone,
  resolveIndiaPinHubCoordinates,
  validateDeliveryAddress,
} from '../domain/addressAndMedia';
import { computeIndianPincodeServiceability } from '../domain/logistics';
import { getPaymentRailLabel } from '../domain/paymentRails';
import {
  createPaymentOrder,
  validateCheckoutOrder,
  verifyPaymentOrder,
} from '../domain/apiClient';
import {
  calculateSaturdayDiscountInr,
  type SaturdayOfferStatus,
} from '../domain/saturdayOffers';
import { getOrderEnrichmentMeta, saveOrderEnrichmentMeta } from '../domain/orderTracking';
import { downloadOrderInvoicePdf } from '../domain/invoicePdf';
import { AddressPinPicker } from './AddressPinPicker';
import { PincodeChecker } from './PincodeChecker';
import { PaymentGatewayModal, type GatewaySessionData } from './PaymentGatewayModal';
import { useAuth } from '../context/AuthContext';
import type {
  CartLineItem,
  DeliveryAddress,
  OrderRecord,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  Product,
  SavedAddressRecord,
  ShippingMode,
} from '../domain/types';

interface CartDrawerProps {
  open: boolean;
  items: CartLineItem[];
  catalogProducts: Product[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onClose: () => void;
  onUpdateQty: (compositeKey: string, delta: number) => void;
  onRemoveItem: (compositeKey: string) => void;
  onClearCart: () => void;
  onQuickAddProduct: (product: Product) => void;
  onInspectProduct: (product: Product) => void;
  onOpenWorkspace: () => void;
  onProceedToCheckoutPage?: () => void;
  saturdayOffer: SaturdayOfferStatus;
}

interface PendingCheckoutContext {
  orderNumber: string;
  buyerName: string;
  activePin: string;
  deliveryAddress: DeliveryAddress;
  shouldSaveAddress: boolean;
  shippingMode: ShippingMode;
  effectivePaymentMethod: PaymentMethod;
  evaluation: ReturnType<typeof evaluateCartFulfillmentAndCod>;
  upfrontPaidInr: number;
  codBalanceInr: number;
  saturdayDiscountInr?: number;
  pinInfo?: PinCodeServiceability | null;
}

function createInitialDeliveryAddress(
  pincode: string,
  pinInfo: PinCodeServiceability | null,
  recipientName: string,
  phone: string
): DeliveryAddress {
  const cleanPin = isValidIndianPincode(pincode.trim()) ? pincode.trim() : '400001';
  const hub = resolveIndiaPinHubCoordinates(cleanPin);
  return {
    recipientName: recipientName.trim(),
    phone: normalizeIndianPhone(phone).digits,
    alternatePhone: '',
    addressType: 'HOME',
    flatOrHouse: '',
    streetArea: '',
    landmark: '',
    locality: '',
    city: pinInfo?.city || hub.city,
    state: pinInfo?.state || hub.state,
    pincode: cleanPin,
    deliveryInstructions: '',
    lat: hub.lat,
    lng: hub.lng,
    pinSource: 'PINCODE_CENTER',
  };
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if ((window as Window & { Razorpay?: unknown }).Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('[Razorpay Checkout.js Load Error]', {
        src: script.src,
        message: 'Failed to load Razorpay Checkout.js script (blocked by network or ad-blocker).',
      });
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

export function CartDrawer({
  open,
  items,
  catalogProducts,
  pincode,
  pinInfo,
  onPincodeChecked,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onQuickAddProduct,
  onInspectProduct,
  onOpenWorkspace,
  onProceedToCheckoutPage,
  saturdayOffer,
}: CartDrawerProps) {
  const {
    user,
    credentialUser,
    isAuthenticated,
    profile,
    storePolicy,
    savedAddresses,
    saveCustomerAddress,
    saveOrderToFirestore,
    openAuthModal,
  } = useAuth();
  const [drawerStep, setDrawerStep] = useState<'bag' | 'checkout'>('bag');
  const [justAddedNotice, setJustAddedNotice] = useState<string | null>(null);
  const [shippingMode, setShippingMode] = useState<ShippingMode>('CONSOLIDATED');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PREPAID_RAZORPAY');
  const defaultName = profile?.displayName || user?.displayName || credentialUser?.displayName || '';
  const defaultPhone = credentialUser?.phone || '';
  const [deliveryAddress, setDeliveryAddress] = useState<DeliveryAddress>(() =>
    createInitialDeliveryAddress(pincode, pinInfo, defaultName, defaultPhone)
  );
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState<string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState<boolean>(savedAddresses.length === 0);
  const [saveAddressForFuture, setSaveAddressForFuture] = useState<boolean>(true);
  const [addressErrors, setAddressErrors] = useState<
    Partial<Record<keyof DeliveryAddress, string>>
  >({});
  const userEditedAddressRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [confirmedPaymentBadge, setConfirmedPaymentBadge] = useState<string | null>(null);

  const [gatewaySession, setGatewaySession] = useState<GatewaySessionData | null>(null);
  const [pendingContext, setPendingContext] = useState<PendingCheckoutContext | null>(null);

  // Always start on the 'bag' discovery step when opening the drawer so shoppers see complementary products before checkout
  useEffect(() => {
    if (open) {
      setDrawerStep('bag');
    }
  }, [open]);

  // Auto-select default saved address if available and user has not manually edited fields
  useEffect(() => {
    if (savedAddresses.length === 0) {
      setSelectedSavedAddressId(null);
      setShowAddressForm(true);
      return;
    }
    if (!userEditedAddressRef.current && !selectedSavedAddressId) {
      const preferred = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
      if (preferred) {
        setSelectedSavedAddressId(preferred.id);
        setShowAddressForm(false);
        setDeliveryAddress({
          recipientName: preferred.recipientName,
          phone: preferred.phone,
          alternatePhone: preferred.alternatePhone,
          addressType: preferred.addressType,
          flatOrHouse: preferred.flatOrHouse,
          streetArea: preferred.streetArea,
          landmark: preferred.landmark,
          locality: preferred.locality,
          city: preferred.city,
          state: preferred.state,
          pincode: preferred.pincode,
          deliveryInstructions: preferred.deliveryInstructions,
          lat: preferred.lat,
          lng: preferred.lng,
          pinSource: preferred.pinSource,
        });
        if (isValidIndianPincode(preferred.pincode) && preferred.pincode !== pincode) {
          onPincodeChecked(
            preferred.pincode,
            computeIndianPincodeServiceability(preferred.pincode)
          );
        }
      }
    }
  }, [savedAddresses, selectedSavedAddressId, pincode, onPincodeChecked]);

  // Pre-fill recipient name / phone when user signs in, without overwriting manual edits
  useEffect(() => {
    const knownName = profile?.displayName || user?.displayName || credentialUser?.displayName || '';
    const knownPhone = normalizeIndianPhone(credentialUser?.phone || '').digits;
    if (!userEditedAddressRef.current && (knownName || knownPhone)) {
      setDeliveryAddress((prev) => ({
        ...prev,
        recipientName: prev.recipientName || knownName,
        phone: prev.phone || knownPhone,
      }));
    }
  }, [profile?.displayName, user?.displayName, credentialUser?.displayName, credentialUser?.phone]);

  // Sync top-level PIN checker changes into delivery address if user changed PIN outside the form
  useEffect(() => {
    const cleanPin = pincode.trim();
    if (!isValidIndianPincode(cleanPin)) return;
    setDeliveryAddress((prev) => {
      if (prev.pincode === cleanPin) return prev;
      const hub = resolveIndiaPinHubCoordinates(cleanPin);
      return {
        ...prev,
        pincode: cleanPin,
        city: pinInfo?.city || prev.city || hub.city,
        state: pinInfo?.state || prev.state || hub.state,
        ...(prev.pinSource === 'PINCODE_CENTER' ? { lat: hub.lat, lng: hub.lng } : {}),
      };
    });
  }, [pincode, pinInfo?.city, pinInfo?.state]);

  // Clear transient checkout error whenever drawer closes or cart/payment choices change
  useEffect(() => {
    setCheckoutError(null);
  }, [open, drawerStep, paymentMethod, shippingMode, pincode, items.length]);

  // Close drawer on Escape key (unless payment gateway modal is on top)
  useEffect(() => {
    if (!open || gatewaySession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmedOrder(null);
        setConfirmedPaymentBadge(null);
        setCheckoutError(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, gatewaySession, onClose]);

  const baseEvaluation = useMemo(
    () => evaluateCartFulfillmentAndCod(items, pinInfo, shippingMode, storePolicy),
    [items, pinInfo, shippingMode, storePolicy]
  );

  const saturdayDiscount = useMemo(
    () => calculateSaturdayDiscountInr(baseEvaluation.subtotalInr, saturdayOffer),
    [baseEvaluation.subtotalInr, saturdayOffer]
  );

  const evaluation = useMemo(() => {
    if (saturdayDiscount.discountInr <= 0) return baseEvaluation;
    const discountedTotal = Math.max(1, baseEvaluation.grandTotalInr - saturdayDiscount.discountInr);
    const hybridDeposit = baseEvaluation.hybridEligible
      ? Math.round((discountedTotal * storePolicy.hybridDepositPercent) / 100)
      : 0;
    return {
      ...baseEvaluation,
      grandTotalInr: discountedTotal,
      hybridDepositInr: hybridDeposit,
      hybridCodBalanceInr: baseEvaluation.hybridEligible ? discountedTotal - hybridDeposit : 0,
    };
  }, [baseEvaluation, saturdayDiscount.discountInr, storePolicy.hybridDepositPercent]);

  // Keep selected payment method valid whenever cart contents change
  const effectivePaymentMethod: PaymentMethod =
    paymentMethod === 'COD' && !evaluation.codEligible
      ? 'PREPAID_RAZORPAY'
      : paymentMethod === 'HYBRID_30_70' && !evaluation.hybridEligible
      ? 'PREPAID_RAZORPAY'
      : paymentMethod;

  // Suggest complementary products not already in the shopper's bag
  const recommendedProducts = useMemo(() => {
    const inBagIds = new Set(items.map((i) => i.productId));
    const inBagCategories = new Set(
      items
        .map((i) => catalogProducts.find((p) => p.id === i.productId)?.category)
        .filter(Boolean)
    );
    const available = catalogProducts.filter((p) => p.active !== false && !inBagIds.has(p.id));
    // Prioritize complementary categories first so bouquets pair with candles/crochet/keepsakes
    const complementary = available.filter((p) => !inBagCategories.has(p.category));
    const sameCategory = available.filter((p) => inBagCategories.has(p.category));
    return [...complementary, ...sameCategory].slice(0, 4);
  }, [catalogProducts, items]);

  const freeShippingRemaining = Math.max(
    0,
    storePolicy.freeShippingThresholdInr - evaluation.subtotalInr
  );

  if (!open) return null;

  const finalizeOrderRecord = async (
    ctx: PendingCheckoutContext,
    paidRailLabel?: string,
    paymentRef?: string
  ) => {
    const estimatedDeliveryText =
      ctx.shippingMode === 'SPLIT' && ctx.evaluation.isMixedCart
        ? `2 Parcels: Ready by ${ctx.evaluation.split.readyToShipDateLabel} · Custom by ${ctx.evaluation.split.madeToOrderDateLabel}`
        : `All together by ${ctx.evaluation.consolidated.estimatedDateLabel}`;

    const safeTotal = Math.max(1, Math.round(ctx.evaluation.grandTotalInr));
    const safeUpfront = Math.max(0, Math.min(safeTotal, Math.round(ctx.upfrontPaidInr)));
    const safeCodBalance = Math.max(0, Math.min(safeTotal, Math.round(ctx.codBalanceInr)));

    // Persist rich item snapshots, thumbnails, doorstep address & payment ref locally for Flipkart-style Order Details
    saveOrderEnrichmentMeta(ctx.orderNumber, {
      paymentRailLabel: paidRailLabel,
      paymentRef,
      shippingFeeInr: ctx.evaluation.activeShippingFeeInr,
      saturdayDiscountInr: ctx.saturdayDiscountInr ?? 0,
      courierName: ctx.pinInfo?.courierName || pinInfo?.courierName || 'Shiprocket Air (Blue Dart)',
      destCityState: `${ctx.deliveryAddress.city}, ${ctx.deliveryAddress.state}`,
      deliveryAddress: ctx.deliveryAddress,
      itemsSnapshot: items.map((item) => {
        const notes: string[] = [];
        if (item.customizationPayload.engravingText) {
          notes.push(`Engraving: "${item.customizationPayload.engravingText}"`);
        }
        if (item.customizationPayload.ribbonColor) {
          notes.push(`Ribbon: ${item.customizationPayload.ribbonColor}`);
        }
        if (item.customizationPayload.giftNote) {
          notes.push(`Note: "${item.customizationPayload.giftNote}"`);
        }
        if (item.customizationPayload.uploadedPhotoName) {
          notes.push(`Custom Photo: ${item.customizationPayload.uploadedPhotoName}`);
        }
        if (item.giftBoxName) {
          notes.push(`Box: ${item.giftBoxName}`);
        }
        return {
          productId: item.productId,
          title: item.title,
          variantLabel: item.variantLabel,
          imageUrl: item.imageUrl,
          quantity: item.quantity,
          unitPriceInr: item.unitPriceInr,
          sellerName: item.sellerName,
          personalizationNote: notes.length > 0 ? notes.join(' · ') : undefined,
        };
      }),
    });

    if (ctx.shouldSaveAddress) {
      try {
        await saveCustomerAddress(ctx.deliveryAddress, {
          isDefault: savedAddresses.length === 0,
        });
      } catch (err) {
        console.error('[Checkout Auto-Save Address Error]', err);
      }
    }

    const saved = await saveOrderToFirestore({
      orderNumber: ctx.orderNumber,
      customerId: user?.uid || credentialUser?.uid || 'guest',
      customerName: ctx.buyerName,
      destPincode: ctx.activePin,
      deliveryAddress: ctx.deliveryAddress,
      shippingMode: ctx.shippingMode,
      hasCustomizableItems: ctx.evaluation.hasCustomizableOrGiftBox,
      codEligible: ctx.evaluation.codEligible,
      paymentMethod: ctx.effectivePaymentMethod,
      totalInr: safeTotal,
      upfrontPaidInr: safeUpfront,
      codBalanceInr: safeCodBalance,
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      itemSummary: items
        .map(
          (i) =>
            `${i.title} ×${i.quantity}${
              i.customizationPayload.engravingText
                ? ` ("${i.customizationPayload.engravingText}")`
                : ''
            }`
        )
        .join(', '),
      sellerIds: Array.from(new Set(items.map((i) => i.sellerId))),
      estimatedDeliveryText,
      status: 'CONFIRMED',
    });

    setConfirmedPaymentBadge(
      paidRailLabel && paymentRef ? `${paidRailLabel} · Ref ${paymentRef}` : paidRailLabel || null
    );
    setConfirmedOrder(saved);
    setGatewaySession(null);
    setPendingContext(null);
    onClearCart();
  };

  const handleSelectSavedAddress = (saved: SavedAddressRecord) => {
    userEditedAddressRef.current = true;
    setSelectedSavedAddressId(saved.id);
    setShowAddressForm(false);
    setAddressErrors({});
    setCheckoutError(null);
    setDeliveryAddress({
      recipientName: saved.recipientName,
      phone: saved.phone,
      alternatePhone: saved.alternatePhone,
      addressType: saved.addressType,
      flatOrHouse: saved.flatOrHouse,
      streetArea: saved.streetArea,
      landmark: saved.landmark,
      locality: saved.locality,
      city: saved.city,
      state: saved.state,
      pincode: saved.pincode,
      deliveryInstructions: saved.deliveryInstructions,
      lat: saved.lat,
      lng: saved.lng,
      pinSource: saved.pinSource,
    });
    if (isValidIndianPincode(saved.pincode)) {
      onPincodeChecked(saved.pincode, computeIndianPincodeServiceability(saved.pincode));
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    setAddressErrors({});

    const addrCheck = validateDeliveryAddress(deliveryAddress);
    if (!addrCheck.valid || !addrCheck.sanitized) {
      setAddressErrors(addrCheck.errors);
      setShowAddressForm(true);
      const firstError =
        Object.values(addrCheck.errors)[0] ||
        'Please complete all doorstep address fields and verify your delivery pin.';
      setCheckoutError(firstError);
      return;
    }

    const sanitizedAddress = addrCheck.sanitized;
    const activePin = sanitizedAddress.pincode;
    const buyerName = sanitizedAddress.recipientName;
    if (activePin !== pincode) {
      onPincodeChecked(activePin, computeIndianPincodeServiceability(activePin));
    }

    const shouldSaveAddress =
      saveAddressForFuture && (showAddressForm || !selectedSavedAddressId);

    setSubmitting(true);
    try {
      const activeShippingMode = evaluation.isMixedCart ? shippingMode : 'CONSOLIDATED';

      // Pure Cash on Delivery validates directly without opening online payment gateway
      if (effectivePaymentMethod === 'COD') {
        const result = await validateCheckoutOrder({
          pincode: activePin,
          deliveryAddress: sanitizedAddress,
          shippingMode: activeShippingMode,
          paymentMethod: 'COD',
          saturdayPreview: saturdayOffer.isPreviewMode,
          policy: storePolicy,
          items,
        });
        if (!result.ok) {
          setCheckoutError(result.error || 'Could not confirm your COD order.');
          return;
        }
        const data = result.data;
        onPincodeChecked(activePin, data.pinInfo);
        await finalizeOrderRecord(
          {
            orderNumber: data.orderNumber,
            buyerName,
            activePin,
            deliveryAddress: sanitizedAddress,
            shouldSaveAddress,
            shippingMode: activeShippingMode,
            effectivePaymentMethod: 'COD',
            evaluation: data.evaluation,
            upfrontPaidInr: data.upfrontPaidInr,
            codBalanceInr: data.codBalanceInr,
            saturdayDiscountInr: data.saturdayDiscountInr,
            pinInfo: data.pinInfo,
          },
          'Cash on Delivery'
        );
        return;
      }

      // Online or Hybrid 30% UPI order -> Create verified Razorpay / sandbox order
      const payResult = await createPaymentOrder({
        pincode: activePin,
        deliveryAddress: sanitizedAddress,
        shippingMode: activeShippingMode,
        paymentMethod: effectivePaymentMethod,
        saturdayPreview: saturdayOffer.isPreviewMode,
        policy: storePolicy,
        items,
      });
      if (!payResult.ok) {
        console.error('[Razorpay / Checkout Create Order Error]', {
          pincode: activePin,
          paymentMethod: effectivePaymentMethod,
          error: payResult.error,
        });
        setCheckoutError(payResult.error || 'Could not start payment checkout.');
        return;
      }
      const payData = payResult.data;
      onPincodeChecked(activePin, payData.pinInfo);

      const ctx: PendingCheckoutContext = {
        orderNumber: payData.orderNumber,
        buyerName,
        activePin,
        deliveryAddress: sanitizedAddress,
        shouldSaveAddress,
        shippingMode: activeShippingMode,
        effectivePaymentMethod,
        evaluation: payData.evaluation,
        upfrontPaidInr: payData.upfrontPaidInr,
        codBalanceInr: payData.codBalanceInr,
        saturdayDiscountInr: payData.saturdayDiscountInr,
        pinInfo: payData.pinInfo,
      };
      setPendingContext(ctx);

      // Live Razorpay Checkout.js path when Razorpay keys are configured
      if (payData.mode === 'live' && payData.keyId) {
        const scriptLoaded = await loadRazorpayCheckoutScript();
        const RazorpayCtor = (
          window as Window & {
            Razorpay?: new (options: Record<string, unknown>) => {
              open: () => void;
              on?: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
            };
          }
        ).Razorpay;

        if (!scriptLoaded || !RazorpayCtor) {
          setCheckoutError(
            'Could not load Razorpay Checkout (checkout.razorpay.com). Please disable ad-blockers or check your connection and try again.'
          );
          return;
        }

        const rzp = new RazorpayCtor({
          key: payData.keyId,
          amount: payData.amountPaise,
          currency: 'INR',
          name: 'Maison de Petals',
          description: `Handmade Gift Order ${payData.orderNumber}`,
          order_id: payData.razorpayOrderId,
          prefill: {
            name: buyerName,
            contact: `+91${sanitizedAddress.phone}`,
            email: profile?.email || user?.email || credentialUser?.email || undefined,
          },
          theme: { color: '#8B6D62' },
          modal: {
            ondismiss: () => {
              setCheckoutError('Payment window was closed before completing payment. You can try again anytime.');
            },
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verifyResult = await verifyPaymentOrder({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                paymentRail: 'RAZORPAY_EXPRESS',
              });
              if (!verifyResult.ok) {
                console.error('[Razorpay Live Verify Error]', {
                  orderId: response.razorpay_order_id,
                  error: verifyResult.error,
                });
                setCheckoutError(verifyResult.error || 'Payment verification failed.');
                return;
              }
              await finalizeOrderRecord(ctx, 'Razorpay Verified', verifyResult.data.paymentId);
            } catch (err) {
              console.error('[Razorpay Live Handler Exception]', {
                orderId: response.razorpay_order_id,
                message: err instanceof Error ? err.message : String(err),
              });
              setCheckoutError(
                err instanceof Error
                  ? err.message
                  : 'Payment was received, but saving the order failed. Please contact support with your payment ID.'
              );
            }
          },
        });
        if (typeof rzp.on === 'function') {
          rzp.on('payment.failed', (resp) => {
            console.error('[Razorpay Payment Failed Event]', {
              orderNumber: payData.orderNumber,
              description: resp?.error?.description,
            });
            setCheckoutError(
              resp?.error?.description || 'Payment did not go through. Please try another method or retry.'
            );
          });
        }
        rzp.open();
        return;
      }

      // Interactive Multi-Option Gateway Modal (GPay, PhonePe, Paytm, UPI ID, Card, NetBanking, Razorpay)
      setGatewaySession({
        mode: 'sandbox',
        razorpayOrderId: payData.razorpayOrderId,
        orderNumber: payData.orderNumber,
        amountInr: payData.amountInr,
        codBalanceInr: payData.codBalanceInr,
        upiUri: payData.upiUri,
      });
    } catch (err) {
      console.error('[Checkout / Payment Exception]', {
        pincode: activePin,
        paymentMethod: effectivePaymentMethod,
        message: err instanceof Error ? err.message : String(err),
      });
      setCheckoutError(err instanceof Error ? err.message : 'Unable to start checkout right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGatewayVerified = async (result: {
    paymentId: string;
    paymentRail: PaymentRail;
    orderNumber: string;
  }) => {
    if (!pendingContext) return;
    await finalizeOrderRecord(
      pendingContext,
      getPaymentRailLabel(result.paymentRail),
      result.paymentId
    );
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-[#1C1412]/65 flex justify-end"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping Bag and Checkout"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setConfirmedOrder(null);
            setConfirmedPaymentBadge(null);
            onClose();
          }
        }}
      >
        <div className="bg-[#FFFDFB] dark:bg-[#1E1715] w-full max-w-xl h-full flex flex-col shadow-2xl border-l border-[#E8DDD3] dark:border-[#3D312C] text-[#4A3731] dark:text-[#F9F2EC]">
          <div className="px-6 py-4 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {!confirmedOrder && items.length > 0 && drawerStep === 'checkout' && (
                <button
                  type="button"
                  onClick={() => setDrawerStep('bag')}
                  aria-label="Back to bag and gift suggestions"
                  className="p-1.5 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div>
                <h2 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  {confirmedOrder
                    ? 'Order Confirmed'
                    : drawerStep === 'checkout' && items.length > 0
                    ? 'Delivery & Payment'
                    : 'Your Gift Bag'}
                </h2>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                  {items.reduce((s, i) => s + i.quantity, 0)} items ·{' '}
                  {drawerStep === 'checkout'
                    ? 'Step 2 of 2 · GPay, PhonePe, Paytm, Cards & Razorpay'
                    : 'Step 1 of 2 · Review items or pair another gift'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmedOrder(null);
                setConfirmedPaymentBadge(null);
                onClose();
              }}
              aria-label="Close shopping bag"
              className="p-2 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {confirmedOrder ? (
              <div className="bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#DFCFC2] dark:border-[#42342E] rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-[#8B6D62] dark:text-[#D6B8AA]">
                  <CheckCircle2 className="w-6 h-6 shrink-0" />
                  <div>
                    <p className="text-xs font-medium">Thank You! Payment &amp; Order Confirmed</p>
                    <h3 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      Order {confirmedOrder.orderNumber}
                    </h3>
                  </div>
                </div>
                <div className="text-sm text-[#4A3731] dark:text-[#F1E6DF] space-y-2 border-t border-[#E8DDD3] dark:border-[#42342E] pt-4">
                  <p>
                    <span className="text-[#786259] dark:text-[#C9B7AE]">Sending to:</span>{' '}
                    <strong>{confirmedOrder.deliveryAddress?.recipientName || confirmedOrder.customerName}</strong>
                    {confirmedOrder.deliveryAddress?.phone ? (
                      <span className="font-mono text-xs ml-1.5">
                        (+91 {confirmedOrder.deliveryAddress.phone})
                      </span>
                    ) : null}
                  </p>
                  {confirmedOrder.deliveryAddress ? (
                    <div className="rounded-xl bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] p-3 text-xs space-y-1">
                      <p className="font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                        {formatFullDeliveryAddress(confirmedOrder.deliveryAddress)}
                      </p>
                      <p className="text-[#786259] dark:text-[#C9B7AE]">
                        Landmark: {confirmedOrder.deliveryAddress.landmark}
                        {confirmedOrder.deliveryAddress.deliveryInstructions
                          ? ` · Note: ${confirmedOrder.deliveryAddress.deliveryInstructions}`
                          : ''}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400">
                          <Navigation className="w-3 h-3" />
                          Pin {confirmedOrder.deliveryAddress.lat.toFixed(5)},{' '}
                          {confirmedOrder.deliveryAddress.lng.toFixed(5)}
                        </span>
                        {buildGoogleMapsPinUrl(
                          confirmedOrder.deliveryAddress.lat,
                          confirmedOrder.deliveryAddress.lng
                        ) && (
                          <a
                            href={
                              buildGoogleMapsPinUrl(
                                confirmedOrder.deliveryAddress.lat,
                                confirmedOrder.deliveryAddress.lng
                              ) ?? undefined
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline"
                          >
                            Open Pinned Location
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p>
                      <span className="text-[#786259] dark:text-[#C9B7AE]">PIN:</span>{' '}
                      <span className="font-mono">{confirmedOrder.destPincode}</span>
                    </p>
                  )}
                  <p>
                    <span className="text-[#786259] dark:text-[#C9B7AE]">Delivery Date:</span>{' '}
                    {confirmedOrder.estimatedDeliveryText}
                  </p>
                  <p>
                    <span className="text-[#786259] dark:text-[#C9B7AE]">Payment:</span>{' '}
                    <span className="font-mono font-medium">
                      Paid {formatInr(confirmedOrder.upfrontPaidInr)}
                      {confirmedOrder.codBalanceInr > 0
                        ? ` + ${formatInr(confirmedOrder.codBalanceInr)} cash on delivery`
                        : ' (Paid in full)'}
                    </span>
                  </p>
                  {confirmedPaymentBadge && (
                    <p className="text-xs font-mono text-[#8B6D62] dark:text-[#E5C9BC]">
                      Verified via {confirmedPaymentBadge}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        downloadOrderInvoicePdf(
                          confirmedOrder,
                          getOrderEnrichmentMeta(confirmedOrder.orderNumber)
                        );
                      } catch (err) {
                        console.error('[Confirmed Order PDF Invoice Error]', err);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] rounded-full hover:opacity-90 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrder(null);
                      setConfirmedPaymentBadge(null);
                      onClose();
                      onOpenWorkspace();
                    }}
                    className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                  >
                    Track My Order
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrder(null);
                      setConfirmedPaymentBadge(null);
                      onClose();
                    }}
                    className="px-4 py-2 text-xs font-medium bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#42342E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full cursor-pointer"
                  >
                    Keep Shopping
                  </button>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-16 space-y-3">
                <Package className="w-10 h-10 text-[#A48D83] mx-auto" />
                <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
                  Your gift bag is empty
                </p>
                <p className="text-sm text-[#786259] dark:text-[#C9B7AE] max-w-xs mx-auto">
                  Add any handmade treasure or build a 3D keepsake box to see your delivery date and
                  total here.
                </p>
              </div>
            ) : (
              <>
                {/* Quick Customer Login Option */}
                {!isAuthenticated && (
                  <div className="flex items-center justify-between gap-3 bg-[#F4ECE4] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#42342E] rounded-2xl p-3.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                        Save your order to your account
                      </p>
                      <p className="text-[#786259] dark:text-[#C9B7AE]">
                        Sign in with OTP, Email/Password, or Google to track delivery anytime.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openAuthModal}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#FFFDFB] dark:bg-[#1E1715] text-[#8B6D62] dark:text-[#E5C9BC] border border-[#DFCFC2] dark:border-[#4A3A33] rounded-full hover:bg-[#FAF5F0] dark:hover:bg-[#332824] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Login / OTP
                    </button>
                  </div>
                )}

                {/* Line Items */}
                <ul className="divide-y divide-[#E8DDD3] dark:divide-[#3A2E29] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl bg-[#FFFDFB] dark:bg-[#241C19]">
                  {items.map((item) => (
                    <li key={item.compositeKey} className="p-3.5 flex gap-3.5">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-xl object-cover bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC] leading-snug">
                              {item.title}
                            </p>
                            <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                              {item.variantLabel} ·{' '}
                              {item.fulfillmentType === 'READY_TO_SHIP'
                                ? 'Ready now (1d)'
                                : `Handmade (${item.craftingLeadDays}d)`}
                            </p>
                          </div>
                          <p className="font-mono text-sm font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                            {formatInr(item.unitPriceInr * item.quantity)}
                          </p>
                        </div>

                        {(item.giftBoxName ||
                          item.customizationPayload.boxShape ||
                          item.customizationPayload.boxArt ||
                          item.customizationPayload.boxTitle ||
                          item.customizationPayload.engravingText ||
                          item.customizationPayload.ribbonColor ||
                          item.customizationPayload.uploadedPhotoName ||
                          item.customizationPayload.giftNote) && (
                          <div className="mt-2 text-xs text-[#786259] dark:text-[#C9B7AE] bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl px-2.5 py-1.5 space-y-0.5">
                            {item.giftBoxName && (
                              <p className="font-medium text-[#8B6D62] dark:text-[#D6B8AA]">
                                Inside {item.giftBoxName}
                              </p>
                            )}
                            {(item.customizationPayload.boxTitle ||
                              item.customizationPayload.boxArt) && (
                              <p>
                                Lid print: &ldquo;{item.customizationPayload.boxTitle || 'MAISON DE PETALS'}
                                &rdquo;
                                {item.customizationPayload.boxSubtitle
                                  ? ` · ${item.customizationPayload.boxSubtitle}`
                                  : ''}
                                {item.customizationPayload.boxArt
                                  ? ` (${item.customizationPayload.boxArt})`
                                  : ''}
                              </p>
                            )}
                            {item.customizationPayload.engravingText && (
                              <p>Name on tag: &ldquo;{item.customizationPayload.engravingText}&rdquo;</p>
                            )}
                            {item.customizationPayload.ribbonColor && (
                              <p>Ribbon color: {item.customizationPayload.ribbonColor}</p>
                            )}
                            {item.customizationPayload.uploadedPhotoName && (
                              <p>Photo added: {item.customizationPayload.uploadedPhotoName} (Checked safe)</p>
                            )}
                            {item.customizationPayload.giftNote && (
                              <p className="truncate">Card note: {item.customizationPayload.giftNote}</p>
                            )}
                          </div>
                        )}

                        <div className="mt-2.5 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#E8DDD3] dark:border-[#3D312C] rounded-full">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.compositeKey, -1)}
                              aria-label={`Decrease quantity for ${item.title}`}
                              className="p-1.5 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-mono tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.compositeKey, 1)}
                              aria-label={`Increase quantity for ${item.title}`}
                              className="p-1.5 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[10px] text-[#9A857C]">
                              #{item.compositeKey.slice(0, 8)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.compositeKey)}
                              aria-label={`Remove ${item.title} from bag`}
                              className="p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* STEP 1 (BAG): Free Shipping Meter + Complementary Product Offers */}
                {drawerStep === 'bag' && (
                  <div className="space-y-4">
                    {/* Free Shipping Progress Bar */}
                    <div className="rounded-2xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#241C19] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                          {freeShippingRemaining > 0
                            ? `Add ${formatInr(freeShippingRemaining)} more to unlock FREE pan-India shipping`
                            : 'You unlocked FREE pan-India shipping!'}
                        </span>
                        <span className="font-mono text-[11px] text-[#8B6D62] dark:text-[#D6B8AA]">
                          {formatInr(evaluation.subtotalInr)} / {formatInr(storePolicy.freeShippingThresholdInr)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#E8DDD3] dark:bg-[#3A2E29] overflow-hidden">
                        <div
                          className="h-full bg-[#8B6D62] dark:bg-[#D6B8AA] transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              storePolicy.freeShippingThresholdInr > 0
                                ? (evaluation.subtotalInr / storePolicy.freeShippingThresholdInr) * 100
                                : 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    {justAddedNotice && (
                      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{justAddedNotice}</span>
                      </div>
                    )}

                    {/* Complementary Product Offers Shelf */}
                    {recommendedProducts.length > 0 && (
                      <div className="space-y-2.5" aria-label="Complete your gift suggestions">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                            Complete Your Gift · Pairs Beautifully With
                          </p>
                          <span className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                            Ships in the same box
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {recommendedProducts.map((rec) => (
                            <div
                              key={rec.id}
                              className="flex items-center gap-2.5 p-2.5 rounded-2xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#241C19] hover:border-[#C4A295] transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectProduct(rec);
                                }}
                                aria-label={`Inspect ${rec.title}`}
                                className="w-14 h-14 rounded-xl overflow-hidden bg-[#F4ECE4] dark:bg-[#2E2420] shrink-0 cursor-pointer"
                              >
                                <img
                                  src={rec.imageUrl}
                                  alt={rec.title}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] truncate">
                                  {rec.title}
                                </p>
                                <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                                  {rec.category} ·{' '}
                                  <span className="font-mono font-semibold text-[#8B6D62] dark:text-[#E5C9BC]">
                                    {formatInr(rec.variants[0]?.priceInr ?? 0)}
                                  </span>
                                </p>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onQuickAddProduct(rec);
                                      setJustAddedNotice(`Added ${rec.title} to your bag.`);
                                      window.setTimeout(() => setJustAddedNotice(null), 2500);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                    Add to Bag
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onInspectProduct(rec);
                                    }}
                                    className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE] hover:underline cursor-pointer"
                                  >
                                    View
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 2 (CHECKOUT): Pin-Code, Doorstep Address & Map Pinning, Mixed Cart, Payment */}
                {drawerStep === 'checkout' && (
                  <>
                {/* Pin-Code Delivery ETA */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    1. Check Delivery PIN &amp; Pin Your Exact Doorstep Location
                  </p>
                  <PincodeChecker
                    pincode={pincode}
                    pinInfo={pinInfo}
                    onPincodeChecked={onPincodeChecked}
                    craftingLeadDays={evaluation.consolidated.maxLeadDays}
                    weightGrams={evaluation.totalWeightGrams}
                    compact
                  />
                </div>

                {/* Accurate-to-the-Stone Saved Addresses + Interactive Map Pin Form */}
                <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3" noValidate>
                  {savedAddresses.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          Saved Delivery Addresses
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            if (showAddressForm) {
                              const fallback =
                                savedAddresses.find((a) => a.id === selectedSavedAddressId) ??
                                savedAddresses[0];
                              if (fallback) handleSelectSavedAddress(fallback);
                            } else {
                              userEditedAddressRef.current = true;
                              setSelectedSavedAddressId(null);
                              setShowAddressForm(true);
                              setDeliveryAddress(
                                createInitialDeliveryAddress(
                                  pincode,
                                  pinInfo,
                                  defaultName,
                                  defaultPhone
                                )
                              );
                            }
                          }}
                          className="text-[11px] font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline cursor-pointer"
                        >
                          {showAddressForm ? 'Use Saved Address' : '+ Add / Pin New Address'}
                        </button>
                      </div>

                      <div className="space-y-2">
                        {savedAddresses.map((addr) => {
                          const isSelected = !showAddressForm && selectedSavedAddressId === addr.id;
                          return (
                            <div
                              key={addr.id}
                              className={`p-3 rounded-2xl border text-xs transition-colors ${
                                isSelected
                                  ? 'bg-[#FAF5F0] dark:bg-[#2A211D] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                                  : 'bg-[#FFFDFB] dark:bg-[#241C19] border-[#E8DDD3] dark:border-[#3D312C]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSelectSavedAddress(addr)}
                                  className="text-left flex-1 space-y-1 cursor-pointer"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                      {addr.recipientName}
                                    </span>
                                    <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[#F4ECE4] dark:bg-[#332824] text-[#8B6D62] dark:text-[#E5C9BC]">
                                      {addr.addressType}
                                    </span>
                                    {addr.isDefault && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                                        Default
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[#5E4942] dark:text-[#DFCFC6] leading-snug">
                                    {formatFullDeliveryAddress(addr)}
                                  </p>
                                  <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] inline-flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1 font-mono">
                                      <Phone className="w-3 h-3" /> +91 {addr.phone}
                                    </span>
                                    <span>· Landmark: {addr.landmark}</span>
                                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                                      · Pin {addr.lat.toFixed(4)}, {addr.lng.toFixed(4)}
                                    </span>
                                  </p>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectSavedAddress(addr);
                                    setShowAddressForm(true);
                                  }}
                                  className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE] hover:underline shrink-0 cursor-pointer"
                                >
                                  Edit / Re-pin
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {showAddressForm && (
                    <AddressPinPicker
                      value={deliveryAddress}
                      onChange={(next) => {
                        userEditedAddressRef.current = true;
                        setDeliveryAddress(next);
                        if (Object.keys(addressErrors).length > 0) {
                          setAddressErrors({});
                        }
                      }}
                      errors={addressErrors}
                      onPincodeCommit={(nextPin) => {
                        if (isValidIndianPincode(nextPin)) {
                          onPincodeChecked(nextPin, computeIndianPincodeServiceability(nextPin));
                        }
                      }}
                      compact
                      showSaveCheckbox
                      saveAddressChecked={saveAddressForFuture}
                      onToggleSaveAddress={setSaveAddressForFuture}
                    />
                  )}

                  {checkoutError && (
                    <div
                      role="alert"
                      className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2.5"
                    >
                      {checkoutError}
                    </div>
                  )}
                </form>

                {/* Mixed Cart Fulfillment Policy */}
                {evaluation.isMixedCart && (
                  <div className="space-y-2.5 bg-[#F4ECE4] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#42342E] rounded-2xl p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                      <span>Mixed Bag: You have both Ready &amp; Handmade gifts</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShippingMode('CONSOLIDATED')}
                        className={`text-left p-3 rounded-xl border text-xs transition-colors cursor-pointer ${
                          shippingMode === 'CONSOLIDATED'
                            ? 'bg-[#FFFDFB] dark:bg-[#1E1715] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                            : 'bg-[#FFFDFB]/60 dark:bg-[#1E1715]/50 border-[#E8DDD3] dark:border-[#3D312C]'
                        }`}
                      >
                        <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                          Send All Together
                        </p>
                        <p className="text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                          One box arriving by{' '}
                          <strong className="text-[#4A3731] dark:text-white">
                            {evaluation.consolidated.estimatedDateLabel}
                          </strong>
                        </p>
                        <p className="font-mono text-[#8B6D62] dark:text-[#E5C9BC] font-semibold mt-1">
                          {evaluation.consolidated.shippingFeeInr === 0
                            ? 'Free Delivery'
                            : formatInr(evaluation.consolidated.shippingFeeInr)}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShippingMode('SPLIT')}
                        className={`text-left p-3 rounded-xl border text-xs transition-colors cursor-pointer ${
                          shippingMode === 'SPLIT'
                            ? 'bg-[#FFFDFB] dark:bg-[#1E1715] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                            : 'bg-[#FFFDFB]/60 dark:bg-[#1E1715]/50 border-[#E8DDD3] dark:border-[#3D312C]'
                        }`}
                      >
                        <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                          Split Shipment (2 Boxes)
                        </p>
                        <p className="text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                          Ready:{' '}
                          <strong className="text-[#4A3731] dark:text-white">
                            {evaluation.split.readyToShipDateLabel}
                          </strong>{' '}
                          · Custom:{' '}
                          <strong className="text-[#4A3731] dark:text-white">
                            {evaluation.split.madeToOrderDateLabel}
                          </strong>
                        </p>
                        <p className="font-mono text-[#8B6D62] dark:text-[#E5C9BC] font-semibold mt-1">
                          {formatInr(evaluation.split.shippingFeeInr)} for 2 parcels
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* Multi-Option Payment Gateway & COD Protection */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      2. How would you like to pay?
                    </p>
                    <span className="text-[11px] text-[#8B6D62] dark:text-[#D6B8AA] font-medium">
                      GPay · PhonePe · Paytm · Cards · Razorpay
                    </span>
                  </div>

                  {!evaluation.codEligible && evaluation.codBlockedReason && (
                    <div className="flex items-start gap-2.5 bg-[#E6F2F8] dark:bg-[#1C2A32] border border-[#C2DFEE] dark:border-[#2E4654] rounded-2xl p-3.5 text-xs text-[#374B57] dark:text-[#D9E9F2]">
                      <ShieldAlert className="w-4 h-4 text-[#5A8AA6] dark:text-[#8EC0DB] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Online Payment Needed for Custom Gifts</p>
                        <p className="text-[#516A78] dark:text-[#B9D2E0] mt-0.5">
                          Because we make this gift specially with your name, photo, or custom box,
                          Cash on Delivery is turned off. Pay safely with GPay, PhonePe, Paytm, Card,
                          or 30% UPI deposit on orders above ₹1,500.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="flex items-start gap-3 p-3 rounded-2xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#241C19] cursor-pointer hover:bg-[#FAF5F0] dark:hover:bg-[#2E2420]">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={effectivePaymentMethod === 'PREPAID_RAZORPAY'}
                        onChange={() => setPaymentMethod('PREPAID_RAZORPAY')}
                        className="mt-0.5 accent-[#8B6D62]"
                      />
                      <div className="flex-1 text-xs">
                        <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          Pay Online via Razorpay (GPay, PhonePe, Paytm, UPI, Card, NetBanking)
                        </p>
                        <p className="text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                          Choose your preferred app in the next step · Total{' '}
                          {formatInr(evaluation.grandTotalInr)}
                        </p>
                      </div>
                    </label>

                    {evaluation.hybridEligible && (
                      <label className="flex items-start gap-3 p-3 rounded-2xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#241C19] cursor-pointer hover:bg-[#FAF5F0] dark:hover:bg-[#2E2420]">
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={effectivePaymentMethod === 'HYBRID_30_70'}
                          onChange={() => setPaymentMethod('HYBRID_30_70')}
                          className="mt-0.5 accent-[#8B6D62]"
                        />
                        <div className="flex-1 text-xs">
                          <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            Pay {storePolicy.hybridDepositPercent}% Now (GPay/PhonePe/Paytm) + Rest
                            in Cash at Home
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                            Pay {formatInr(evaluation.hybridDepositInr)} now ·{' '}
                            {formatInr(evaluation.hybridCodBalanceInr)} when it arrives
                          </p>
                        </div>
                      </label>
                    )}

                    <label
                      className={`flex items-start gap-3 p-3 rounded-2xl border text-xs ${
                        evaluation.codEligible
                          ? 'border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#241C19] cursor-pointer hover:bg-[#FAF5F0] dark:hover:bg-[#2E2420]'
                          : 'border-[#E8DDD3] dark:border-[#322723] bg-[#F5EFE9] dark:bg-[#191311] opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        disabled={!evaluation.codEligible}
                        checked={effectivePaymentMethod === 'COD'}
                        onChange={() => setPaymentMethod('COD')}
                        className="mt-0.5 accent-[#8B6D62]"
                      />
                      <div className="flex-1">
                        <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                          Cash on Delivery (Pay at Doorstep)
                        </p>
                        <p className="text-[#786259] dark:text-[#C9B7AE]">
                          {evaluation.codEligible
                            ? `Available for PIN ${pincode} (ready-made gifts)`
                            : 'Only for ready-made items without custom names, photos, or custom boxes'}
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                  </>
                )}
              </>
            )}
          </div>

          {!confirmedOrder && items.length > 0 && (
            <div className="p-5 border-t border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0] dark:bg-[#191311] space-y-3">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                  <span>Gift Total</span>
                  <span className="font-mono tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                    {formatInr(evaluation.subtotalInr)}
                  </span>
                </div>
                <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                  <span>
                    Delivery ({shippingMode === 'SPLIT' && evaluation.isMixedCart ? '2 Boxes' : '1 Box'})
                  </span>
                  <span className="font-mono tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                    {evaluation.activeShippingFeeInr === 0
                      ? 'Free'
                      : formatInr(evaluation.activeShippingFeeInr)}
                  </span>
                </div>
                {saturdayDiscount.eligible && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                    <span>Saturday Auto-Offer ({saturdayDiscount.promoCode})</span>
                    <span className="font-mono tabular-nums">
                      -{formatInr(saturdayDiscount.discountInr)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC] pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                  <span>Total to Pay</span>
                  <span className="font-mono tabular-nums">{formatInr(evaluation.grandTotalInr)}</span>
                </div>
              </div>

              {drawerStep === 'bag' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-3 text-xs sm:text-sm font-semibold border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2B221E] transition-colors cursor-pointer"
                  >
                    Continue Shopping
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onProceedToCheckoutPage) {
                        onProceedToCheckoutPage();
                      } else {
                        setDrawerStep('checkout');
                      }
                    }}
                    className="w-full py-3 text-xs sm:text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Proceed to Checkout</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={submitting}
                  className="w-full py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting
                    ? 'Opening Secure Payment…'
                    : effectivePaymentMethod === 'HYBRID_30_70'
                    ? `Pay ${formatInr(evaluation.hybridDepositInr)} Now via GPay / UPI / Card`
                    : effectivePaymentMethod === 'COD'
                    ? `Place Cash on Delivery Order · ${formatInr(evaluation.grandTotalInr)}`
                    : `Continue to Payment (${formatInr(evaluation.grandTotalInr)})`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Multi-Option Indian Payment Gateway Modal */}
      <PaymentGatewayModal
        session={gatewaySession}
        customerName={pendingContext?.buyerName || deliveryAddress.recipientName || 'Customer'}
        onClose={() => setGatewaySession(null)}
        onVerifiedSuccess={handleGatewayVerified}
      />
    </>
  );
}
