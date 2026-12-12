import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  MapPin,
  Navigation,
  Package,
  Phone,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { formatInr } from '../domain/commerce';
import {
  buildGoogleMapsPinUrl,
  formatFullDeliveryAddress,
} from '../domain/addressAndMedia';
import {
  buildOrderTrackingSteps,
  getOrderEnrichmentMeta,
} from '../domain/orderTracking';
import type { OrderRecord, OrderStatus } from '../domain/types';

interface FlipkartOrderDetailViewProps {
  order: OrderRecord;
  onBack: () => void;
  canCancel?: boolean;
  onCancelOrder?: (orderId: string) => Promise<void> | void;
  canManageStatus?: boolean;
  onUpdateStatus?: (orderId: string, nextStatus: OrderStatus) => Promise<void> | void;
}

const NEXT_STATUS_OPTIONS: OrderStatus[] = ['CONFIRMED', 'CRAFTING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

function formatPaymentMethodLabel(method: OrderRecord['paymentMethod']): string {
  switch (method) {
    case 'PREPAID_RAZORPAY':
      return 'Prepaid Online (UPI / Card / Razorpay)';
    case 'HYBRID_30_70':
      return 'Hybrid 30% UPI Deposit + 70% Cash on Delivery';
    case 'COD':
      return 'Cash on Delivery (Pay at Doorstep)';
  }
}

function getStatusBadgeClasses(status: OrderStatus): string {
  switch (status) {
    case 'DELIVERED':
      return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'CANCELLED':
      return 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'SHIPPED':
      return 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'CRAFTING':
      return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    default:
      return 'bg-[#F4ECE4] dark:bg-[#2E2420] text-[#8B6D62] dark:text-[#E5C9BC] border-[#DFCFC2] dark:border-[#4A3A33]';
  }
}

export function FlipkartOrderDetailView({
  order,
  onBack,
  canCancel = false,
  onCancelOrder,
  canManageStatus = false,
  onUpdateStatus,
}: FlipkartOrderDetailViewProps) {
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [invoiceNotice, setInvoiceNotice] = useState<string | null>(null);

  const meta = useMemo(() => getOrderEnrichmentMeta(order.orderNumber), [order.orderNumber]);
  const steps = useMemo(
    () => buildOrderTrackingSteps(order.status, order.estimatedDeliveryText),
    [order.status, order.estimatedDeliveryText]
  );

  const shippingFee = meta?.shippingFeeInr ?? 0;
  const saturdayDiscount = meta?.saturdayDiscountInr ?? 0;
  const itemSubtotal = Math.max(0, order.totalInr - shippingFee + saturdayDiscount);
  const deliveryAddr = order.deliveryAddress ?? meta?.deliveryAddress;
  const mapPinUrl = deliveryAddr
    ? buildGoogleMapsPinUrl(deliveryAddr.lat, deliveryAddr.lng)
    : null;

  const handleDownloadInvoice = () => {
    try {
      const lines = [
        '============================================================',
        '                MAISON DE PETALS — TAX INVOICE              ',
        '               The Art of Handmade · Pan-India              ',
        '============================================================',
        `Order Number   : ${order.orderNumber}`,
        `Order Date     : ${order.createdAtLabel}`,
        `Order Status   : ${order.status}`,
        `Recipient      : ${deliveryAddr?.recipientName || order.customerName}`,
        ...(deliveryAddr
          ? [
              `Phone          : +91 ${deliveryAddr.phone}${
                deliveryAddr.alternatePhone ? ` (Alt: +91 ${deliveryAddr.alternatePhone})` : ''
              }`,
              `Address Type   : ${deliveryAddr.addressType}`,
              `Doorstep Addr  : ${formatFullDeliveryAddress(deliveryAddr)}`,
              `Landmark       : ${deliveryAddr.landmark}`,
              ...(deliveryAddr.deliveryInstructions
                ? [`Delivery Note  : ${deliveryAddr.deliveryInstructions}`]
                : []),
              `Map Pin Coords : ${deliveryAddr.lat.toFixed(6)}, ${deliveryAddr.lng.toFixed(6)} (${deliveryAddr.pinSource})`,
              ...(mapPinUrl ? [`Map Pin Link   : ${mapPinUrl}`] : []),
            ]
          : [
              `Delivery PIN   : ${order.destPincode}${
                meta?.destCityState ? ` (${meta.destCityState})` : ''
              }`,
            ]),
        `Courier Partner: ${meta?.courierName || 'Shiprocket Air (Blue Dart / Delhivery)'}`,
        `Delivery ETA   : ${order.estimatedDeliveryText}`,
        '------------------------------------------------------------',
        'ORDERED ITEMS',
        '------------------------------------------------------------',
        ...(meta?.itemsSnapshot && meta.itemsSnapshot.length > 0
          ? meta.itemsSnapshot.map(
              (item, i) =>
                `${i + 1}. ${item.title} (${item.variantLabel}) x${item.quantity} — ${formatInr(
                  item.unitPriceInr * item.quantity
                )}${item.personalizationNote ? `\n   Personalization: ${item.personalizationNote}` : ''}`
            )
          : [`1. ${order.itemSummary} (${order.itemCount} item(s))`]),
        '------------------------------------------------------------',
        'PAYMENT SUMMARY (All Indian GST Included)',
        '------------------------------------------------------------',
        `Items Subtotal : ${formatInr(itemSubtotal)}`,
        ...(saturdayDiscount > 0 ? [`Saturday Offer : -${formatInr(saturdayDiscount)}`] : []),
        `Delivery Fee   : ${shippingFee === 0 ? 'FREE' : formatInr(shippingFee)}`,
        `Order Total    : ${formatInr(order.totalInr)}`,
        `Upfront Paid   : ${formatInr(order.upfrontPaidInr)}`,
        `COD Balance    : ${formatInr(order.codBalanceInr)}`,
        `Payment Method : ${meta?.paymentRailLabel || formatPaymentMethodLabel(order.paymentMethod)}`,
        ...(meta?.paymentRef ? [`Payment Ref ID : ${meta.paymentRef}`] : []),
        '============================================================',
        'Thank you for supporting independent Indian craft studios.',
      ];

      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MaisonDePetals-Invoice-${order.orderNumber}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setInvoiceNotice(`Invoice downloaded (${order.orderNumber}).`);
      window.setTimeout(() => setInvoiceNotice(null), 3000);
    } catch (err) {
      console.error('[Order Invoice Error]', err);
      setInvoiceNotice('Could not download invoice in this browser.');
    }
  };

  const handleStatusChange = async (next: OrderStatus) => {
    if (!onUpdateStatus || next === order.status) return;
    setUpdatingStatus(true);
    try {
      await onUpdateStatus(order.id, next);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!onCancelOrder) return;
    setUpdatingStatus(true);
    try {
      await onCancelOrder(order.id);
      setConfirmCancel(false);
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-5" aria-label={`Order details for ${order.orderNumber}`}>
      {/* Breadcrumb & Top Action Bar */}
      <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Orders
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-base sm:text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Order #{order.orderNumber}
              </h2>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${getStatusBadgeClasses(
                  order.status
                )}`}
              >
                {order.status}
              </span>
            </div>
            <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
              Placed on {order.createdAtLabel} · {order.itemCount} item{order.itemCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadInvoice}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Invoice
          </button>
        </div>
      </div>

      {invoiceNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{invoiceNotice}</span>
        </div>
      )}

      {/* Flipkart-Style Two-Column Order Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN (8 cols): Items + Horizontal Tracking Stepper */}
        <div className="lg:col-span-8 space-y-5">
          {/* Tracking Milestone Stepper Card */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Order Tracking &amp; Delivery Timeline
                </h3>
              </div>
              <span className="text-xs font-medium text-[#8B6D62] dark:text-[#E5C9BC]">
                {order.estimatedDeliveryText}
              </span>
            </div>

            {order.status === 'CANCELLED' ? (
              <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
                <XCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="font-semibold text-sm">This order was cancelled</p>
                  <p className="mt-0.5 opacity-90">
                    Any prepaid UPI or Razorpay amount is automatically refunded to the original payment source within 3–5 business days.
                  </p>
                </div>
              </div>
            ) : (
              <ol
                aria-label="Order progress milestones"
                className="grid grid-cols-1 sm:grid-cols-5 gap-3 sm:gap-2"
              >
                {steps.map((step, idx) => {
                  const isDone = step.state === 'completed';
                  const isCurrent = step.state === 'current';
                  return (
                    <li
                      key={step.key}
                      className="relative flex sm:flex-col items-start sm:items-center gap-3 sm:gap-2 text-left sm:text-center"
                    >
                      {/* Connector line on desktop */}
                      {idx < steps.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={`hidden sm:block absolute top-3.5 left-[55%] w-[90%] h-0.5 ${
                            isDone ? 'bg-emerald-500' : 'bg-[#E8DDD3] dark:bg-[#3D312C]'
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 border-2 ${
                          isDone
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : isCurrent
                            ? 'bg-[#8B6D62] border-[#8B6D62] text-white ring-4 ring-[#8B6D62]/20'
                            : 'bg-[#FAF5F0] dark:bg-[#2B221E] border-[#DFCFC2] dark:border-[#4A3A33] text-[#9B857B]'
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold ${
                            isDone || isCurrent
                              ? 'text-[#4A3731] dark:text-[#F9F2EC]'
                              : 'text-[#9B857B] dark:text-[#8E7A70]'
                          }`}
                        >
                          {step.label}
                        </p>
                        <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] leading-snug mt-0.5">
                          {step.sublabel}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Admin / Seller Inline Status Progression */}
            {canManageStatus && onUpdateStatus && (
              <div className="pt-4 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Update Fulfillment Stage:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {NEXT_STATUS_OPTIONS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={updatingStatus || order.status === st}
                      onClick={() => void handleStatusChange(st)}
                      className={`px-3 py-1.5 text-[11px] font-semibold rounded-full border transition-colors cursor-pointer disabled:opacity-45 ${
                        order.status === st
                          ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white border-[#4A3731] dark:border-[#8B6D62]'
                          : 'bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#8B6D62] hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Ordered Items Card */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Items in This Order ({order.itemCount})
                </h3>
              </div>
              <span className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                {order.shippingMode === 'SPLIT' ? 'Split Shipment (2 Parcels)' : 'Consolidated Studio Box'}
              </span>
            </div>

            {meta?.itemsSnapshot && meta.itemsSnapshot.length > 0 ? (
              <div className="divide-y divide-[#E8DDD3] dark:divide-[#3A2E29]">
                {meta.itemsSnapshot.map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="py-3.5 first:pt-0 last:pb-0 flex gap-4">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            {item.title}
                          </p>
                          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                            {item.variantLabel} · Qty {item.quantity} · Seller: {item.sellerName}
                          </p>
                        </div>
                        <p className="font-mono text-sm font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] shrink-0">
                          {formatInr(item.unitPriceInr * item.quantity)}
                        </p>
                      </div>
                      {item.personalizationNote && (
                        <p className="text-xs text-[#8B6D62] dark:text-[#E5C9BC] bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg px-2.5 py-1.5">
                          {item.personalizationNote}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-sm text-[#4A3731] dark:text-[#F9F2EC]">
                <p className="font-medium">{order.itemSummary}</p>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">
                  Quantity: {order.itemCount} · {order.hasCustomizableItems ? 'Custom Handcrafted Gift' : 'Ready-to-Ship Studio Gift'}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (4 cols): Delivery Address + Price Details + Cancel */}
        <div className="lg:col-span-4 space-y-5">
          {/* Delivery Details Card */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#8B6D62] dark:text-[#D6B8AA]">
                <MapPin className="w-4 h-4" />
                <h3 className="font-display text-base font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Delivery Details
                </h3>
              </div>
              {deliveryAddr && (
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F4ECE4] dark:bg-[#2E2420] text-[#8B6D62] dark:text-[#E5C9BC] border border-[#DFCFC2] dark:border-[#4A3A33]">
                  {deliveryAddr.addressType}
                </span>
              )}
            </div>
            <div className="text-xs space-y-1.5 text-[#4A3731] dark:text-[#E5D7CE]">
              <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                {deliveryAddr?.recipientName || order.customerName}
              </p>
              {deliveryAddr ? (
                <>
                  <p className="inline-flex items-center gap-1.5 font-mono text-[#5E4942] dark:text-[#DFCFC6]">
                    <Phone className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                    +91 {deliveryAddr.phone}
                    {deliveryAddr.alternatePhone ? ` · Alt: +91 ${deliveryAddr.alternatePhone}` : ''}
                  </p>
                  <p className="leading-relaxed text-[#4A3731] dark:text-[#F1E6DF]">
                    {deliveryAddr.flatOrHouse}, {deliveryAddr.streetArea}, {deliveryAddr.locality},{' '}
                    {deliveryAddr.city}, {deliveryAddr.state} —{' '}
                    <span className="font-mono font-semibold">{deliveryAddr.pincode}</span>
                  </p>
                  <p className="text-[#786259] dark:text-[#C9B7AE]">
                    <span className="font-semibold text-[#5E4942] dark:text-[#DFCFC6]">Landmark:</span>{' '}
                    {deliveryAddr.landmark}
                  </p>
                  {deliveryAddr.deliveryInstructions && (
                    <p className="text-[11px] bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg px-2.5 py-1.5 text-[#5E4942] dark:text-[#DFCFC6]">
                      <span className="font-semibold">Gate / Delivery Note:</span>{' '}
                      {deliveryAddr.deliveryInstructions}
                    </p>
                  )}
                  <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-emerald-700 dark:text-emerald-400">
                      <Navigation className="w-3 h-3" />
                      {deliveryAddr.lat.toFixed(5)}, {deliveryAddr.lng.toFixed(5)} ·{' '}
                      {deliveryAddr.pinSource === 'GPS'
                        ? 'GPS Verified'
                        : deliveryAddr.pinSource === 'MAP_PIN'
                        ? 'Doorstep Pinned'
                        : 'Area Center'}
                    </span>
                    {mapPinUrl && (
                      <a
                        href={mapPinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline"
                      >
                        Open Pinned Location
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <p>
                  PIN Code: <span className="font-mono font-semibold">{order.destPincode}</span>
                  {meta?.destCityState ? ` · ${meta.destCityState}` : ''}
                </p>
              )}
              <p className="text-[#786259] dark:text-[#C9B7AE] pt-1">
                Courier: {meta?.courierName || 'Shiprocket Air (Blue Dart / Delhivery)'}
              </p>
              <p className="text-[#786259] dark:text-[#C9B7AE]">{order.estimatedDeliveryText}</p>
            </div>
          </div>

          {/* Flipkart-Style Price Details Card */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-[#8B6D62] dark:text-[#D6B8AA]">
              <CreditCard className="w-4 h-4" />
              <h3 className="font-display text-base font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Price &amp; Payment Details
              </h3>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                <span>Items Subtotal</span>
                <span className="font-mono tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                  {formatInr(itemSubtotal)}
                </span>
              </div>
              {saturdayDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Saturday Offer Discount</span>
                  <span className="font-mono tabular-nums">-{formatInr(saturdayDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                <span>Delivery Charges</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {shippingFee === 0 ? 'FREE' : formatInr(shippingFee)}
                </span>
              </div>

              <div className="pt-2.5 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex justify-between text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums">{formatInr(order.totalInr)}</span>
              </div>

              <div className="pt-2 border-t border-dashed border-[#E8DDD3] dark:border-[#3A2E29] space-y-1.5">
                <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                  <span>Upfront Paid</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatInr(order.upfrontPaidInr)}
                  </span>
                </div>
                {order.codBalanceInr > 0 && (
                  <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                    <span>Pay at Doorstep (COD)</span>
                    <span className="font-mono font-semibold text-[#8B6D62] dark:text-[#E5C9BC]">
                      {formatInr(order.codBalanceInr)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-[11px] space-y-1">
              <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                {meta?.paymentRailLabel || formatPaymentMethodLabel(order.paymentMethod)}
              </p>
              {meta?.paymentRef && (
                <p className="font-mono text-[10.5px] text-[#786259] dark:text-[#C9B7AE] break-all">
                  Transaction Ref: {meta.paymentRef}
                </p>
              )}
            </div>
          </div>

          {/* Customer Cancel Order Card */}
          {canCancel && order.status === 'CONFIRMED' && onCancelOrder && (
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 space-y-3">
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Need to cancel before crafting begins?
              </p>
              {confirmCancel ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleConfirmCancel()}
                    className="px-4 py-2 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                  >
                    Yes, Cancel Order
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="px-3.5 py-2 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                  >
                    Keep Order
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="w-full py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  Cancel This Order
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
