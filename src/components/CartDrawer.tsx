import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Minus,
  Package,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  evaluateCartFulfillmentAndCod,
  formatInr,
  isValidIndianPincode,
} from '../domain/commerce';
import { getPaymentRailLabel } from '../domain/paymentRails';
import {
  calculateSaturdayDiscountInr,
  type SaturdayOfferStatus,
} from '../domain/saturdayOffers';
import { PincodeChecker } from './PincodeChecker';
import { PaymentGatewayModal, type GatewaySessionData } from './PaymentGatewayModal';
import { useAuth } from '../context/AuthContext';
import type {
  CartLineItem,
  OrderRecord,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  ShippingMode,
} from '../domain/types';

interface CartDrawerProps {
  open: boolean;
  items: CartLineItem[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onClose: () => void;
  onUpdateQty: (compositeKey: string, delta: number) => void;
  onRemoveItem: (compositeKey: string) => void;
  onClearCart: () => void;
  onOpenWorkspace: () => void;
  saturdayOffer: SaturdayOfferStatus;
}

interface PendingCheckoutContext {
  orderNumber: string;
  buyerName: string;
  activePin: string;
  shippingMode: ShippingMode;
  effectivePaymentMethod: PaymentMethod;
  evaluation: ReturnType<typeof evaluateCartFulfillmentAndCod>;
  upfrontPaidInr: number;
  codBalanceInr: number;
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
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CartDrawer({
  open,
  items,
  pincode,
  pinInfo,
  onPincodeChecked,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOpenWorkspace,
  saturdayOffer,
}: CartDrawerProps) {
  const {
    user,
    credentialUser,
    isAuthenticated,
    profile,
    storePolicy,
    saveOrderToFirestore,
    openAuthModal,
  } = useAuth();
  const [shippingMode, setShippingMode] = useState<ShippingMode>('CONSOLIDATED');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PREPAID_RAZORPAY');
  const [customerName, setCustomerName] = useState(
    profile?.displayName || user?.displayName || credentialUser?.displayName || ''
  );
  const userEditedNameRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [confirmedPaymentBadge, setConfirmedPaymentBadge] = useState<string | null>(null);

  const [gatewaySession, setGatewaySession] = useState<GatewaySessionData | null>(null);
  const [pendingContext, setPendingContext] = useState<PendingCheckoutContext | null>(null);

  // Pre-fill recipient name when user signs in, without overwriting manual edits
  useEffect(() => {
    const knownName = profile?.displayName || user?.displayName || credentialUser?.displayName || '';
    if (knownName && !userEditedNameRef.current) {
      setCustomerName(knownName);
    }
  }, [profile?.displayName, user?.displayName, credentialUser?.displayName]);

  // Close drawer on Escape key (unless payment gateway modal is on top)
  useEffect(() => {
    if (!open || gatewaySession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmedOrder(null);
        setConfirmedPaymentBadge(null);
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

    const saved = await saveOrderToFirestore({
      orderNumber: ctx.orderNumber,
      customerId: user?.uid || credentialUser?.uid || 'guest',
      customerName: ctx.buyerName,
      destPincode: ctx.activePin,
      shippingMode: ctx.shippingMode,
      hasCustomizableItems: ctx.evaluation.hasCustomizableOrGiftBox,
      codEligible: ctx.evaluation.codEligible,
      paymentMethod: ctx.effectivePaymentMethod,
      totalInr: ctx.evaluation.grandTotalInr,
      upfrontPaidInr: ctx.upfrontPaidInr,
      codBalanceInr: ctx.codBalanceInr,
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

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    const activePin = pincode.trim();
    if (!isValidIndianPincode(activePin)) {
      setCheckoutError('Please type a valid 6-digit Indian PIN code.');
      return;
    }

    const buyerName = (
      customerName ||
      profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName ||
      ''
    ).trim();
    if (buyerName.length < 2) {
      setCheckoutError('Please enter the name of the person receiving this gift.');
      return;
    }

    setSubmitting(true);
    try {
      const activeShippingMode = evaluation.isMixedCart ? shippingMode : 'CONSOLIDATED';

      // Pure Cash on Delivery validates directly without opening online payment gateway
      if (effectivePaymentMethod === 'COD') {
        const res = await fetch('/api/checkout/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pincode: activePin,
            shippingMode: activeShippingMode,
            paymentMethod: 'COD',
            saturdayPreview: saturdayOffer.isPreviewMode,
            policy: storePolicy,
            items,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setCheckoutError(data.error || 'Could not confirm your COD order.');
          return;
        }
        await finalizeOrderRecord(
          {
            orderNumber: data.orderNumber,
            buyerName,
            activePin,
            shippingMode: activeShippingMode,
            effectivePaymentMethod: 'COD',
            evaluation: data.evaluation,
            upfrontPaidInr: data.upfrontPaidInr,
            codBalanceInr: data.codBalanceInr,
          },
          'Cash on Delivery'
        );
        return;
      }

      // Online or Hybrid 30% UPI order -> Create server-verified Razorpay order
      const payRes = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pincode: activePin,
          shippingMode: activeShippingMode,
          paymentMethod: effectivePaymentMethod,
          saturdayPreview: saturdayOffer.isPreviewMode,
          policy: storePolicy,
          items,
        }),
      });
      const payData = await payRes.json();
      if (!payRes.ok) {
        setCheckoutError(payData.error || 'Could not start payment checkout.');
        return;
      }

      const ctx: PendingCheckoutContext = {
        orderNumber: payData.orderNumber,
        buyerName,
        activePin,
        shippingMode: activeShippingMode,
        effectivePaymentMethod,
        evaluation: payData.evaluation,
        upfrontPaidInr: payData.upfrontPaidInr,
        codBalanceInr: payData.codBalanceInr,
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
            'Could not load Razorpay Checkout (checkout.razorpay.com). Please check your internet connection or ad-blocker and try again.'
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
            const verifyRes = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                paymentRail: 'RAZORPAY_EXPRESS',
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              setCheckoutError(verifyData.error || 'Payment verification failed.');
              return;
            }
            await finalizeOrderRecord(ctx, 'Razorpay Verified', verifyData.paymentId);
          },
        });
        if (typeof rzp.on === 'function') {
          rzp.on('payment.failed', (resp) => {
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
            <div>
              <h2 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Your Gift Bag
              </h2>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                {items.reduce((s, i) => s + i.quantity, 0)} items · GPay, PhonePe, Paytm, Cards &amp; Razorpay
              </p>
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
                <div className="text-sm text-[#4A3731] dark:text-[#F1E6DF] space-y-1.5 border-t border-[#E8DDD3] dark:border-[#42342E] pt-4">
                  <p>
                    <span className="text-[#786259] dark:text-[#C9B7AE]">Sending to:</span>{' '}
                    {confirmedOrder.customerName} (PIN{' '}
                    <span className="font-mono">{confirmedOrder.destPincode}</span>)
                  </p>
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
                <div className="flex items-center gap-3 pt-2">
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

                {/* Pin-Code Delivery ETA */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    1. Where should we deliver? (Enter 6-digit PIN)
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

                {/* Recipient Name */}
                <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3">
                  <div>
                    <label
                      htmlFor="checkout-recipient"
                      className="block text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      3. Name of Person Receiving the Gift
                    </label>
                    <input
                      id="checkout-recipient"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => {
                        userEditedNameRef.current = true;
                        setCustomerName(e.target.value);
                      }}
                      placeholder="e.g. Ananya Deshmukh"
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62] dark:focus:border-[#D6B8AA]"
                    />
                  </div>

                  {checkoutError && (
                    <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2.5">
                      {checkoutError}
                    </div>
                  )}
                </form>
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
            </div>
          )}
        </div>
      </div>

      {/* Multi-Option Indian Payment Gateway Modal */}
      <PaymentGatewayModal
        session={gatewaySession}
        customerName={pendingContext?.buyerName || customerName || 'Customer'}
        onClose={() => setGatewaySession(null)}
        onVerifiedSuccess={handleGatewayVerified}
      />
    </>
  );
}
