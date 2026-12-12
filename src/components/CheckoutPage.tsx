import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Truck,
  Wallet,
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
import {
  computeEmiPlans,
  detectCardNetwork,
  EMI_MIN_ORDER_INR,
  formatCardExpiryDisplay,
  formatCardNumberDisplay,
  generateCodVerificationCode,
  isValidCodVerification,
  validateCheckoutCard,
  validateCheckoutContact,
  validateIndianGstin,
  verifyUpiVpaHandle,
  type CheckoutContactInfo,
} from '../domain/checkoutFlow';
import { computeIndianPincodeServiceability } from '../domain/logistics';
import {
  buildUpiIntentUri,
  getPaymentRailLabel,
  POPULAR_INDIAN_BANKS,
} from '../domain/paymentRails';
import {
  createPaymentOrder,
  fetchPaymentGatewayStatus,
  validateCheckoutOrder,
  verifyPaymentOrder,
} from '../domain/apiClient';
import {
  calculateSaturdayDiscountInr,
  type SaturdayOfferStatus,
} from '../domain/saturdayOffers';
import {
  buildDemoPaymentUrl,
  createDemoPaySessionId,
  DEMO_PAY_CHANNEL_NAME,
  DEMO_PAY_STORAGE_PREFIX,
  verifyDemoApprovalCode,
  type DemoPaymentBroadcastEvent,
} from '../domain/demoQrPayment';
import { getOrderEnrichmentMeta, saveOrderEnrichmentMeta } from '../domain/orderTracking';
import { downloadOrderInvoicePdf } from '../domain/invoicePdf';
import { AddressPinPicker } from './AddressPinPicker';
import { useAuth } from '../context/AuthContext';
import type {
  CartLineItem,
  DeliveryAddress,
  OrderRecord,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  SavedAddressRecord,
  ShippingMode,
} from '../domain/types';

export interface CheckoutPageProps {
  items: CartLineItem[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  saturdayOffer: SaturdayOfferStatus;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onUpdateQty: (compositeKey: string, delta: number) => void;
  onRemoveItem: (compositeKey: string) => void;
  onClearCart: () => void;
  onBackToShop: () => void;
  onOpenBagDrawer: () => void;
  onOpenOrders: () => void;
}

type CheckoutStep = 1 | 2 | 3 | 4;
type PaymentGroup = 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'EMI' | 'COD';

const OTHER_INDIAN_BANKS = [
  'Bank of Baroda',
  'Canara Bank',
  'Federal Bank',
  'IDBI Bank',
  'IDFC FIRST Bank',
  'IndusInd Bank',
  'Union Bank of India',
  'Yes Bank',
];

const INDIAN_WALLETS = [
  { id: 'Paytm Wallet', label: 'Paytm Wallet', note: 'Instant wallet balance & postpaid' },
  { id: 'Amazon Pay', label: 'Amazon Pay Balance', note: 'Use linked Amazon Pay balance' },
  { id: 'PhonePe Wallet', label: 'PhonePe Wallet', note: '1-tap mobile wallet checkout' },
  { id: 'Mobikwik', label: 'Mobikwik Wallet', note: 'Fast Indian digital wallet' },
];

function createInitialAddress(
  pincode: string,
  pinInfo: PinCodeServiceability | null,
  recipientName: string,
  phone: string
): DeliveryAddress {
  const cleanPin = isValidIndianPincode(pincode.trim()) ? pincode.trim() : '560001';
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
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('[Razorpay Checkout.js Load Error]', {
        src: script.src,
        message: 'Could not load checkout.razorpay.com (network or ad-blocker).',
      });
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

export function CheckoutPage({
  items,
  pincode,
  pinInfo,
  saturdayOffer,
  onPincodeChecked,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onBackToShop,
  onOpenBagDrawer,
  onOpenOrders,
}: CheckoutPageProps) {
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

  // Live gateway mode discovery
  const [gatewayMode, setGatewayMode] = useState<'live' | 'sandbox'>('sandbox');
  const [backendReachable, setBackendReachable] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    void fetchPaymentGatewayStatus().then((status) => {
      if (!active) return;
      setGatewayMode(status.mode);
      setBackendReachable(status.backendReachable);
    });
    return () => {
      active = false;
    };
  }, []);

  // Step 1: Account & Order Contact
  const initialName = profile?.displayName || user?.displayName || credentialUser?.displayName || '';
  const initialEmail = profile?.email || user?.email || credentialUser?.email || '';
  const initialPhone = normalizeIndianPhone(credentialUser?.phone || savedAddresses[0]?.phone || '').digits;

  const [contact, setContact] = useState<CheckoutContactInfo>({
    name: initialName,
    email: initialEmail,
    phone: initialPhone,
  });
  const [contactErrors, setContactErrors] = useState<Partial<Record<keyof CheckoutContactInfo, string>>>({});

  // Sync auth profile into contact when shopper signs in
  useEffect(() => {
    setContact((prev) => ({
      name: prev.name || profile?.displayName || user?.displayName || credentialUser?.displayName || '',
      email: prev.email || profile?.email || user?.email || credentialUser?.email || '',
      phone: prev.phone || normalizeIndianPhone(credentialUser?.phone || savedAddresses[0]?.phone || '').digits,
    }));
  }, [profile?.displayName, profile?.email, user?.displayName, user?.email, credentialUser?.displayName, credentialUser?.email, credentialUser?.phone, savedAddresses]);

  const initialStep1Ready = validateCheckoutContact({
    name: initialName,
    email: initialEmail,
    phone: initialPhone,
  }).valid;

  const [activeStep, setActiveStep] = useState<CheckoutStep>(initialStep1Ready ? 2 : 1);
  const [completedSteps, setCompletedSteps] = useState<Record<CheckoutStep, boolean>>({
    1: initialStep1Ready,
    2: false,
    3: false,
    4: false,
  });

  // Step 2: Delivery Address & Doorstep Map Pin
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState<string | null>(
    savedAddresses.find((a) => a.isDefault)?.id ?? savedAddresses[0]?.id ?? null
  );
  const [showNewAddressForm, setShowNewAddressForm] = useState<boolean>(savedAddresses.length === 0);
  const [saveAddressForFuture, setSaveAddressForFuture] = useState<boolean>(true);
  const [deliveryAddress, setDeliveryAddress] = useState<DeliveryAddress>(() => {
    const def = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
    if (def) {
      return {
        recipientName: def.recipientName,
        phone: def.phone,
        alternatePhone: def.alternatePhone,
        addressType: def.addressType,
        flatOrHouse: def.flatOrHouse,
        streetArea: def.streetArea,
        landmark: def.landmark,
        locality: def.locality,
        city: def.city,
        state: def.state,
        pincode: def.pincode,
        deliveryInstructions: def.deliveryInstructions,
        lat: def.lat,
        lng: def.lng,
        pinSource: def.pinSource,
        formattedPinAddress: def.formattedPinAddress,
      };
    }
    return createInitialAddress(pincode, pinInfo, initialName, initialPhone);
  });
  const [addressErrors, setAddressErrors] = useState<Partial<Record<keyof DeliveryAddress, string>>>({});
  const userTouchedAddressRef = useRef(false);

  useEffect(() => {
    if (savedAddresses.length > 0 && !userTouchedAddressRef.current && !selectedSavedAddressId) {
      const def = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
      setSelectedSavedAddressId(def.id);
      setShowNewAddressForm(false);
      setDeliveryAddress({
        recipientName: def.recipientName,
        phone: def.phone,
        alternatePhone: def.alternatePhone,
        addressType: def.addressType,
        flatOrHouse: def.flatOrHouse,
        streetArea: def.streetArea,
        landmark: def.landmark,
        locality: def.locality,
        city: def.city,
        state: def.state,
        pincode: def.pincode,
        deliveryInstructions: def.deliveryInstructions,
        lat: def.lat,
        lng: def.lng,
        pinSource: def.pinSource,
        formattedPinAddress: def.formattedPinAddress,
      });
    }
  }, [savedAddresses, selectedSavedAddressId]);

  // Step 3: Order Summary, Fulfillment & Optional GST Invoice
  const [shippingMode, setShippingMode] = useState<ShippingMode>('CONSOLIDATED');
  const [wantGstInvoice, setWantGstInvoice] = useState(false);
  const [gstinInput, setGstinInput] = useState('');
  const [businessNameInput, setBusinessNameInput] = useState('');
  const [gstError, setGstError] = useState<string | null>(null);

  // Step 4: Payment Options & Inline Rails
  const [paymentSchedule, setPaymentSchedule] = useState<'FULL' | 'HYBRID'>('FULL');
  const [selectedGroup, setSelectedGroup] = useState<PaymentGroup>('UPI');
  const [upiMode, setUpiMode] = useState<'APP' | 'VPA' | 'QR' | 'DEMO_QR'>('APP');
  const [selectedUpiApp, setSelectedUpiApp] = useState<'GPAY' | 'PHONEPE' | 'PAYTM'>('GPAY');
  const [upiIdInput, setUpiIdInput] = useState('');
  const [verifiedUpi, setVerifiedUpi] = useState<{ vpa: string; providerLabel: string } | null>(null);
  const [upiVerifyError, setUpiVerifyError] = useState<string | null>(null);

  // Scannable Demo QR (GitHub Pages Yes/No Flow) state
  const [demoSessionId, setDemoSessionId] = useState<string>(() => createDemoPaySessionId());
  const [demoQrDataUrl, setDemoQrDataUrl] = useState<string>('');
  const [demoCodeInput, setDemoCodeInput] = useState('');
  const [demoQrNotice, setDemoQrNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(
    null
  );
  const [showInlineYesNo, setShowInlineYesNo] = useState(false);
  const demoCompletedSidRef = useRef<string | null>(null);

  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [rbiTokenConsent, setRbiTokenConsent] = useState(true);

  const [selectedBank, setSelectedBank] = useState<string>(POPULAR_INDIAN_BANKS[1]); // HDFC Bank
  const [selectedWallet, setSelectedWallet] = useState<string>(INDIAN_WALLETS[0].id);
  const [selectedEmiMonths, setSelectedEmiMonths] = useState<number>(3);
  const [emiBank, setEmiBank] = useState<string>('HDFC Bank Credit Card');

  const [codCode, setCodCode] = useState<string>(() => generateCodVerificationCode());
  const [codInput, setCodInput] = useState<string>('');

  // Dynamic Scannable QR SVG Data URL
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Payment processing / error / confirmed state
  const [processingState, setProcessingState] = useState<{
    active: boolean;
    stage: string;
    orderNumber?: string;
    amountInr?: number;
  }>({ active: false, stage: '' });
  const [paymentError, setPaymentError] = useState<{
    message: string;
    canRetry: boolean;
    showLiveFallbackHint?: boolean;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    record: OrderRecord;
    paymentBadge: string;
    paymentRef?: string;
    gstin?: string;
    businessName?: string;
    buyerEmail: string;
  } | null>(null);

  // Authoritative Pricing & Fulfillment Evaluation
  const activePinInfo = useMemo(() => {
    const pin = deliveryAddress.pincode.trim();
    if (isValidIndianPincode(pin)) {
      if (pinInfo && pinInfo.pincode === pin) return pinInfo;
      return computeIndianPincodeServiceability(
        pin,
        items.reduce((sum, i) => sum + i.weightGrams * i.quantity, 0) || 500
      );
    }
    return pinInfo;
  }, [deliveryAddress.pincode, pinInfo, items]);

  const baseEvaluation = useMemo(
    () =>
      evaluateCartFulfillmentAndCod(
        items,
        activePinInfo,
        shippingMode,
        storePolicy
      ),
    [items, activePinInfo, shippingMode, storePolicy]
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
      : discountedTotal;
    return {
      ...baseEvaluation,
      grandTotalInr: discountedTotal,
      hybridDepositInr: hybridDeposit,
      hybridCodBalanceInr: baseEvaluation.hybridEligible ? discountedTotal - hybridDeposit : 0,
    };
  }, [baseEvaluation, saturdayDiscount.discountInr, storePolicy.hybridDepositPercent]);

  const effectivePaymentMethod: PaymentMethod = useMemo(() => {
    if (selectedGroup === 'COD') {
      return evaluation.codEligible ? 'COD' : 'PREPAID_RAZORPAY';
    }
    if (paymentSchedule === 'HYBRID' && evaluation.hybridEligible) {
      return 'HYBRID_30_70';
    }
    return 'PREPAID_RAZORPAY';
  }, [selectedGroup, paymentSchedule, evaluation.codEligible, evaluation.hybridEligible]);

  const amountPayableNowInr = useMemo(() => {
    if (effectivePaymentMethod === 'COD') return 0;
    if (effectivePaymentMethod === 'HYBRID_30_70') return evaluation.hybridDepositInr;
    return evaluation.grandTotalInr;
  }, [effectivePaymentMethod, evaluation.hybridDepositInr, evaluation.grandTotalInr]);

  const codBalanceOnDeliveryInr = useMemo(() => {
    if (effectivePaymentMethod === 'COD') return evaluation.grandTotalInr;
    if (effectivePaymentMethod === 'HYBRID_30_70') return evaluation.hybridCodBalanceInr;
    return 0;
  }, [effectivePaymentMethod, evaluation.grandTotalInr, evaluation.hybridCodBalanceInr]);

  const emiPlans = useMemo(
    () => computeEmiPlans(evaluation.grandTotalInr),
    [evaluation.grandTotalInr]
  );

  const detectedCardNet = useMemo(() => detectCardNetwork(cardNumber), [cardNumber]);

  const previewUpiUri = useMemo(
    () =>
      buildUpiIntentUri({
        amountInr: Math.max(1, amountPayableNowInr),
        orderRef: `MDP-${deliveryAddress.pincode || '560001'}`,
      }),
    [amountPayableNowInr, deliveryAddress.pincode]
  );

  // Generate real scannable QR SVG Data URL whenever UPI QR tab is active or amount changes
  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(previewUpiUri, {
      type: 'svg',
      margin: 1,
      width: 168,
      color: { dark: '#3A2823', light: '#FFFDFB' },
    })
      .then((svg) => {
        if (!cancelled) {
          setQrDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [previewUpiUri]);

  // Auto-select Demo QR when running on static hosting without a live payment backend
  useEffect(() => {
    if (!backendReachable && gatewayMode === 'sandbox' && selectedGroup === 'UPI' && upiMode === 'APP') {
      setUpiMode('DEMO_QR');
    }
  }, [backendReachable, gatewayMode, selectedGroup, upiMode]);

  const demoPayUrl = useMemo(() => {
    const base =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://radhikabapure25.github.io/MAISON-DE-PETALS/';
    return buildDemoPaymentUrl(base, {
      sid: demoSessionId,
      amountInr: Math.max(1, amountPayableNowInr),
      orderRef: `MDP-${deliveryAddress.pincode || '560001'}`,
      customerName: contact.name.trim() || deliveryAddress.recipientName.trim() || 'Guest Shopper',
    });
  }, [demoSessionId, amountPayableNowInr, deliveryAddress.pincode, deliveryAddress.recipientName, contact.name]);

  // Encode scannable Demo QR SVG pointing to #demo-pay?sid=...
  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(demoPayUrl, {
      type: 'svg',
      margin: 1,
      width: 176,
      color: { dark: '#3A2823', light: '#FFFDFB' },
    })
      .then((svg) => {
        if (!cancelled) {
          setDemoQrDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      })
      .catch(() => {
        if (!cancelled) setDemoQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [demoPayUrl]);

  const handleCompleteStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCheckoutContact(contact);
    if (!check.valid) {
      setContactErrors(check.errors);
      return;
    }
    setContactErrors({});
    // Pre-fill recipient name and phone into Step 2 if currently empty
    setDeliveryAddress((prev) => ({
      ...prev,
      recipientName: prev.recipientName.trim() ? prev.recipientName : contact.name.trim(),
      phone: prev.phone.trim() ? prev.phone : normalizeIndianPhone(contact.phone).digits,
    }));
    setCompletedSteps((prev) => ({ ...prev, 1: true }));
    setActiveStep(2);
  };

  const handleSelectSavedAddress = (saved: SavedAddressRecord) => {
    userTouchedAddressRef.current = true;
    setSelectedSavedAddressId(saved.id);
    setShowNewAddressForm(false);
    setAddressErrors({});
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
      formattedPinAddress: saved.formattedPinAddress,
    });
    if (isValidIndianPincode(saved.pincode)) {
      onPincodeChecked(saved.pincode, computeIndianPincodeServiceability(saved.pincode));
    }
  };

  const handleCompleteStep2 = (e?: React.FormEvent) => {
    e?.preventDefault();
    const check = validateDeliveryAddress(deliveryAddress);
    if (!check.valid || !check.sanitized) {
      setAddressErrors(check.errors);
      setShowNewAddressForm(true);
      return;
    }
    if (activePinInfo && !activePinInfo.serviceable) {
      setAddressErrors({
        pincode: activePinInfo.message || 'This PIN code is currently outside delivery serviceability.',
      });
      setShowNewAddressForm(true);
      return;
    }
    setAddressErrors({});
    setDeliveryAddress(check.sanitized);
    if (check.sanitized.pincode !== pincode) {
      onPincodeChecked(
        check.sanitized.pincode,
        computeIndianPincodeServiceability(check.sanitized.pincode)
      );
    }
    setCompletedSteps((prev) => ({ ...prev, 1: true, 2: true }));
    setActiveStep(3);
  };

  const handleCompleteStep3 = () => {
    setGstError(null);
    if (wantGstInvoice) {
      const gstCheck = validateIndianGstin(gstinInput);
      if (!gstCheck.valid) {
        setGstError(gstCheck.error || 'Enter a valid 15-character GSTIN.');
        return;
      }
      if (businessNameInput.trim().length < 2) {
        setGstError('Enter the registered business name for your GST Tax Invoice.');
        return;
      }
      setGstinInput(gstCheck.normalized);
    }
    setCompletedSteps((prev) => ({ ...prev, 1: true, 2: true, 3: true }));
    setActiveStep(4);
  };

  const handleVerifyUpiId = () => {
    setUpiVerifyError(null);
    const check = verifyUpiVpaHandle(upiIdInput);
    if (!check.valid) {
      setVerifiedUpi(null);
      setUpiVerifyError(check.error || 'Invalid UPI ID.');
      return;
    }
    setUpiIdInput(check.normalizedVpa);
    setVerifiedUpi({ vpa: check.normalizedVpa, providerLabel: check.providerLabel });
  };

  const finalizeOrderRecord = async (params: {
    orderNumber: string;
    sanitizedAddress: DeliveryAddress;
    paymentBadge: string;
    paymentRef?: string;
    upfrontPaidInr: number;
    codBalanceInr: number;
    finalEval: ReturnType<typeof evaluateCartFulfillmentAndCod>;
    finalPinInfo: PinCodeServiceability;
    satDiscountInr: number;
  }) => {
    const activeShippingMode = params.finalEval.isMixedCart ? shippingMode : 'CONSOLIDATED';
    const estimatedDeliveryText =
      activeShippingMode === 'SPLIT' && params.finalEval.isMixedCart
        ? `Ready items ${params.finalEval.split.readyToShipDateLabel} · Handmade ${params.finalEval.split.madeToOrderDateLabel}`
        : params.finalEval.consolidated.estimatedDateLabel;

    const orderRecord: OrderRecord = {
      id: `ord_${Date.now()}`,
      orderNumber: params.orderNumber,
      customerId: user?.uid || credentialUser?.uid || 'guest_buyer',
      customerName: params.sanitizedAddress.recipientName,
      destPincode: params.sanitizedAddress.pincode,
      deliveryAddress: params.sanitizedAddress,
      shippingMode: activeShippingMode,
      hasCustomizableItems: params.finalEval.hasCustomizableOrGiftBox,
      codEligible: params.finalEval.codEligible,
      paymentMethod: effectivePaymentMethod,
      totalInr: params.finalEval.grandTotalInr,
      upfrontPaidInr: params.upfrontPaidInr,
      codBalanceInr: params.codBalanceInr,
      itemCount: items.reduce((s, i) => s + i.quantity, 0),
      itemSummary: items.map((i) => `${i.title} (${i.variantLabel}) x${i.quantity}`).join(', '),
      sellerIds: Array.from(new Set(items.map((i) => i.sellerId))),
      estimatedDeliveryText,
      status: 'CONFIRMED',
      createdAtLabel: new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    };

    const shouldSaveAddr = saveAddressForFuture && (showNewAddressForm || !selectedSavedAddressId);
    if (shouldSaveAddr) {
      try {
        await saveCustomerAddress(params.sanitizedAddress, {
          isDefault: savedAddresses.length === 0,
        });
      } catch (err) {
        console.warn('[Save Customer Address Warning]', err);
      }
    }

    await saveOrderToFirestore(orderRecord);

    saveOrderEnrichmentMeta(orderRecord.orderNumber, {
      paymentRailLabel: params.paymentBadge,
      paymentRef: params.paymentRef,
      shippingFeeInr: params.finalEval.activeShippingFeeInr,
      saturdayDiscountInr: params.satDiscountInr,
      courierName: params.finalPinInfo.courierName,
      destCityState: `${params.sanitizedAddress.city}, ${params.sanitizedAddress.state}`,
      buyerEmail: contact.email.trim(),
      gstin: wantGstInvoice ? gstinInput.trim().toUpperCase() : undefined,
      businessName: wantGstInvoice ? businessNameInput.trim() : undefined,
      deliveryAddress: params.sanitizedAddress,
      itemsSnapshot: items.map((item) => ({
        productId: item.productId,
        title: item.title,
        variantLabel: item.variantLabel,
        imageUrl: item.imageUrl,
        quantity: item.quantity,
        unitPriceInr: item.unitPriceInr,
        sellerName: item.sellerName,
        personalizationNote:
          item.customizationPayload.engravingText ||
          item.customizationPayload.giftNote ||
          item.customizationPayload.ribbonColor ||
          undefined,
      })),
    });

    setConfirmedOrder({
      record: orderRecord,
      paymentBadge: params.paymentBadge,
      paymentRef: params.paymentRef,
      gstin: wantGstInvoice ? gstinInput.trim().toUpperCase() : undefined,
      businessName: wantGstInvoice ? businessNameInput.trim() : undefined,
      buyerEmail: contact.email.trim(),
    });
    onClearCart();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlaceOrderAndPay = async (forceInlineSandbox: boolean = false) => {
    setPaymentError(null);

    // Re-validate Contact & Address cleanly before charging
    const contactCheck = validateCheckoutContact(contact);
    if (!contactCheck.valid) {
      setContactErrors(contactCheck.errors);
      setActiveStep(1);
      return;
    }

    const addrCheck = validateDeliveryAddress(deliveryAddress);
    if (!addrCheck.valid || !addrCheck.sanitized) {
      setAddressErrors(addrCheck.errors);
      setShowNewAddressForm(true);
      setActiveStep(2);
      return;
    }
    const sanitizedAddress = addrCheck.sanitized;

    // Validate selected payment rail details BEFORE creating payment order
    let chosenRail: PaymentRail = 'GPAY';
    let railLabel = 'Google Pay UPI';

    if (selectedGroup === 'COD') {
      if (!evaluation.codEligible) {
        setPaymentError({
          message:
            evaluation.codBlockedReason ||
            'Cash on Delivery is unavailable for personalized items. Please choose UPI or 30% UPI + 70% COD.',
          canRetry: false,
        });
        return;
      }
      if (!isValidCodVerification(codCode, codInput)) {
        setPaymentError({
          message: `Please enter the 3-digit confirmation code (${codCode}) to place your Cash on Delivery order.`,
          canRetry: true,
        });
        return;
      }
      chosenRail = 'COD';
      railLabel = 'Cash on Delivery';
    } else if (selectedGroup === 'UPI') {
      if (upiMode === 'APP') {
        chosenRail = selectedUpiApp;
        railLabel = getPaymentRailLabel(selectedUpiApp);
      } else if (upiMode === 'VPA') {
        const vpaCheck = verifyUpiVpaHandle(upiIdInput);
        if (!vpaCheck.valid) {
          setUpiVerifyError(vpaCheck.error || 'Enter a valid UPI ID.');
          setPaymentError({
            message: vpaCheck.error || 'Please enter and verify a valid UPI ID.',
            canRetry: true,
          });
          return;
        }
        chosenRail = 'UPI_ID';
        railLabel = `UPI ID (${vpaCheck.normalizedVpa})`;
      } else {
        chosenRail = 'UPI_ID';
        railLabel = 'Bharat UPI QR';
      }
    } else if (selectedGroup === 'CARD') {
      const cardCheck = validateCheckoutCard({
        cardNumber,
        expiry: cardExpiry,
        cvv: cardCvv,
        holderName: cardHolder,
      });
      if (!cardCheck.valid) {
        setPaymentError({
          message: cardCheck.error || 'Please check your card details.',
          canRetry: true,
        });
        return;
      }
      chosenRail = 'CARD';
      railLabel = `${cardCheck.network} Card •••• ${cardCheck.last4}`;
    } else if (selectedGroup === 'NETBANKING') {
      if (!selectedBank.trim()) {
        setPaymentError({ message: 'Please choose your bank to continue.', canRetry: true });
        return;
      }
      chosenRail = 'NETBANKING';
      railLabel = `NetBanking (${selectedBank})`;
    } else if (selectedGroup === 'WALLET') {
      chosenRail = 'WALLET';
      railLabel = selectedWallet;
    } else if (selectedGroup === 'EMI') {
      if (emiPlans.length === 0) {
        setPaymentError({
          message: `Easy EMI is available on orders above ${formatInr(EMI_MIN_ORDER_INR)}.`,
          canRetry: false,
        });
        return;
      }
      const plan = emiPlans.find((p) => p.tenureMonths === selectedEmiMonths) ?? emiPlans[0];
      chosenRail = 'EMI';
      railLabel = `${plan.noCost ? 'No-Cost ' : ''}${plan.tenureMonths}M EMI · ${emiBank}`;
    }

    const activeShippingMode = evaluation.isMixedCart ? shippingMode : 'CONSOLIDATED';

    // 1. Pure COD Path
    if (effectivePaymentMethod === 'COD') {
      setProcessingState({
        active: true,
        stage: 'Confirming doorstep Cash on Delivery dispatch…',
        amountInr: evaluation.grandTotalInr,
      });
      try {
        const res = await validateCheckoutOrder({
          pincode: sanitizedAddress.pincode,
          deliveryAddress: sanitizedAddress,
          shippingMode: activeShippingMode,
          paymentMethod: 'COD',
          saturdayPreview: saturdayOffer.isPreviewMode,
          policy: storePolicy,
          items,
        });
        if (!res.ok) {
          setPaymentError({ message: res.error || 'Could not confirm COD order.', canRetry: true });
          return;
        }
        onPincodeChecked(sanitizedAddress.pincode, res.data.pinInfo);
        await finalizeOrderRecord({
          orderNumber: res.data.orderNumber,
          sanitizedAddress,
          paymentBadge: 'Cash on Delivery (Verified)',
          upfrontPaidInr: res.data.upfrontPaidInr,
          codBalanceInr: res.data.codBalanceInr,
          finalEval: res.data.evaluation,
          finalPinInfo: res.data.pinInfo,
          satDiscountInr: res.data.saturdayDiscountInr,
        });
      } catch (err) {
        setPaymentError({
          message: err instanceof Error ? err.message : 'Unable to place COD order right now.',
          canRetry: true,
        });
      } finally {
        setProcessingState({ active: false, stage: '' });
      }
      return;
    }

    // 2. Prepaid or Hybrid 30% UPI Path
    setProcessingState({
      active: true,
      stage: 'Creating encrypted order session with payment gateway…',
      amountInr: amountPayableNowInr,
    });

    try {
      const orderRes = await createPaymentOrder({
        pincode: sanitizedAddress.pincode,
        deliveryAddress: sanitizedAddress,
        shippingMode: activeShippingMode,
        paymentMethod: effectivePaymentMethod,
        saturdayPreview: saturdayOffer.isPreviewMode,
        policy: storePolicy,
        items,
      });
      if (!orderRes.ok) {
        console.error('[Checkout Payment Create Order Failed]', {
          pincode: sanitizedAddress.pincode,
          method: effectivePaymentMethod,
          error: orderRes.error,
        });
        setPaymentError({
          message: orderRes.error || 'Could not initialize payment order. Please try again.',
          canRetry: true,
        });
        setProcessingState({ active: false, stage: '' });
        return;
      }

      const payData = orderRes.data;
      onPincodeChecked(sanitizedAddress.pincode, payData.pinInfo);

      // Live Razorpay Checkout.js flow when server is in live mode
      if (payData.mode === 'live' && payData.keyId && !forceInlineSandbox) {
        setProcessingState({
          active: true,
          stage: 'Opening Razorpay Secure Checkout…',
          orderNumber: payData.orderNumber,
          amountInr: payData.amountInr,
        });
        const loaded = await loadRazorpayCheckoutScript();
        const RazorpayCtor = (
          window as Window & {
            Razorpay?: new (options: Record<string, unknown>) => {
              open: () => void;
              on?: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
            };
          }
        ).Razorpay;

        if (!loaded || !RazorpayCtor) {
          setProcessingState({ active: false, stage: '' });
          setPaymentError({
            message:
              'Razorpay Checkout window could not load (often caused by browser ad-blockers or strict privacy extensions). Disable the blocker and retry.',
            canRetry: true,
            showLiveFallbackHint: true,
          });
          return;
        }

        const cleanContactDigits = normalizeIndianPhone(
          sanitizedAddress.phone || contact.phone
        ).digits;
        const razorpayMethodMap: Partial<Record<PaymentRail, string>> = {
          GPAY: 'upi',
          PHONEPE: 'upi',
          PAYTM: 'upi',
          UPI_ID: 'upi',
          CARD: 'card',
          NETBANKING: 'netbanking',
          WALLET: 'wallet',
          EMI: 'emi',
        };
        const rzpPrefill: Record<string, string> = {
          name: contact.name.trim(),
          email: contact.email.trim(),
          contact: cleanContactDigits,
        };
        if (razorpayMethodMap[chosenRail]) {
          rzpPrefill.method = razorpayMethodMap[chosenRail]!;
        }
        if (chosenRail === 'UPI_ID' && upiIdInput.trim()) {
          rzpPrefill.vpa = upiIdInput.trim();
        }

        const rzp = new RazorpayCtor({
          key: payData.keyId,
          amount: payData.amountPaise,
          currency: 'INR',
          name: 'Maison de Petals',
          description: `Handmade Gift Order ${payData.orderNumber}`,
          order_id: payData.razorpayOrderId,
          prefill: rzpPrefill,
          notes: {
            orderNumber: payData.orderNumber,
            preferredRail: chosenRail,
          },
          theme: { color: '#8B6D62' },
          modal: {
            ondismiss: () => {
              setProcessingState({ active: false, stage: '' });
              setPaymentError({
                message:
                  'Payment window was closed before completing payment. Your address and bag are saved — retry or choose another payment method below.',
                canRetry: true,
              });
            },
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            setProcessingState({
              active: true,
              stage: 'Verifying cryptographic Razorpay signature…',
              orderNumber: payData.orderNumber,
              amountInr: payData.amountInr,
            });
            try {
              const verifyRes = await verifyPaymentOrder({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                paymentRail: 'RAZORPAY_EXPRESS',
              });
              if (!verifyRes.ok) {
                setPaymentError({
                  message: verifyRes.error || 'Payment signature verification failed.',
                  canRetry: true,
                });
                return;
              }
              await finalizeOrderRecord({
                orderNumber: payData.orderNumber,
                sanitizedAddress,
                paymentBadge: `Razorpay Verified (${railLabel})`,
                paymentRef: verifyRes.data.paymentId,
                upfrontPaidInr: payData.upfrontPaidInr,
                codBalanceInr: payData.codBalanceInr,
                finalEval: payData.evaluation,
                finalPinInfo: payData.pinInfo,
                satDiscountInr: payData.saturdayDiscountInr,
              });
            } catch (err) {
              setPaymentError({
                message:
                  err instanceof Error
                    ? err.message
                    : 'Payment captured, but finalizing order failed. Keep your payment ID.',
                canRetry: true,
              });
            } finally {
              setProcessingState({ active: false, stage: '' });
            }
          },
        });

        if (typeof rzp.on === 'function') {
          rzp.on('payment.failed', (resp) => {
            setProcessingState({ active: false, stage: '' });
            setPaymentError({
              message:
                resp?.error?.description ||
                'Your bank declined this attempt. Retry or switch to UPI / NetBanking.',
              canRetry: true,
            });
          });
        }
        rzp.open();
        return;
      }

      // Interactive Verified Gateway Flow (Sandbox / Test Mode / Static Host)
      setProcessingState({
        active: true,
        stage: `Authorizing ${formatInr(payData.amountInr)} via ${railLabel}…`,
        orderNumber: payData.orderNumber,
        amountInr: payData.amountInr,
      });

      const verifyRes = await verifyPaymentOrder({
        razorpayOrderId: payData.razorpayOrderId,
        paymentRail: chosenRail,
        upiId:
          chosenRail === 'UPI_ID'
            ? upiMode === 'QR'
              ? 'scanqr@upi'
              : upiIdInput.trim().toLowerCase()
            : undefined,
        cardNumber: chosenRail === 'CARD' ? cardNumber : undefined,
        cardExpiry: chosenRail === 'CARD' ? cardExpiry : undefined,
        cardCvv: chosenRail === 'CARD' ? cardCvv : undefined,
        bankName:
          chosenRail === 'NETBANKING'
            ? selectedBank
            : chosenRail === 'WALLET'
            ? selectedWallet
            : chosenRail === 'EMI'
            ? emiBank
            : undefined,
      });

      if (!verifyRes.ok) {
        setPaymentError({
          message: verifyRes.error || 'Payment authorization did not succeed. Please check details and retry.',
          canRetry: true,
        });
        setProcessingState({ active: false, stage: '' });
        return;
      }

      await finalizeOrderRecord({
        orderNumber: payData.orderNumber,
        sanitizedAddress,
        paymentBadge:
          effectivePaymentMethod === 'HYBRID_30_70'
            ? `${railLabel} (30% Deposit + 70% COD)`
            : railLabel,
        paymentRef: verifyRes.data.paymentId,
        upfrontPaidInr: payData.upfrontPaidInr,
        codBalanceInr: payData.codBalanceInr,
        finalEval: payData.evaluation,
        finalPinInfo: payData.pinInfo,
        satDiscountInr: payData.saturdayDiscountInr,
      });
    } catch (err) {
      console.error('[Checkout Payment Exception]', err);
      setPaymentError({
        message: err instanceof Error ? err.message : 'Unable to complete payment right now.',
        canRetry: true,
      });
    } finally {
      setProcessingState({ active: false, stage: '' });
    }
  };

  // Dedicated completion flow for Scannable Demo QR (Scan -> Yes / No)
  // Always marks orders explicitly as Demo / Test Mode (no real charge) and works on static GitHub Pages.
  const handleCompleteDemoQrPayment = async (approvalTag: string) => {
    if (processingState.active || confirmedOrder) return;
    if (demoCompletedSidRef.current === demoSessionId) return;

    const contactCheck = validateCheckoutContact(contact);
    if (!contactCheck.valid) {
      setContactErrors(contactCheck.errors);
      setActiveStep(1);
      return;
    }

    const addrCheck = validateDeliveryAddress(deliveryAddress);
    if (!addrCheck.valid || !addrCheck.sanitized) {
      setAddressErrors(addrCheck.errors);
      setShowNewAddressForm(true);
      setActiveStep(2);
      return;
    }

    const sanitizedAddress = addrCheck.sanitized;
    const activeShippingMode = evaluation.isMixedCart ? shippingMode : 'CONSOLIDATED';
    demoCompletedSidRef.current = demoSessionId;
    setPaymentError(null);
    setDemoQrNotice(null);
    setShowInlineYesNo(false);
    setProcessingState({
      active: true,
      stage: 'Confirming Demo QR approval (Test Mode · No Real Charge)…',
      amountInr: amountPayableNowInr,
    });

    try {
      const res = await validateCheckoutOrder({
        pincode: sanitizedAddress.pincode,
        deliveryAddress: sanitizedAddress,
        shippingMode: activeShippingMode,
        paymentMethod: effectivePaymentMethod === 'COD' ? 'PREPAID_RAZORPAY' : effectivePaymentMethod,
        saturdayPreview: saturdayOffer.isPreviewMode,
        policy: storePolicy,
        items,
      });
      if (!res.ok) {
        demoCompletedSidRef.current = null;
        setPaymentError({
          message: res.error || 'Could not finalize demo order. Please retry.',
          canRetry: true,
        });
        return;
      }

      onPincodeChecked(sanitizedAddress.pincode, res.data.pinInfo);
      const isHybrid = effectivePaymentMethod === 'HYBRID_30_70';
      await finalizeOrderRecord({
        orderNumber: res.data.orderNumber,
        sanitizedAddress,
        paymentBadge: isHybrid
          ? 'Demo QR 30% Deposit (Test Mode · No Real Charge)'
          : 'Demo QR Approved (Test Mode · No Real Charge)',
        paymentRef: `demo_qr_${demoSessionId}_${approvalTag}`,
        upfrontPaidInr: res.data.upfrontPaidInr,
        codBalanceInr: res.data.codBalanceInr,
        finalEval: res.data.evaluation,
        finalPinInfo: res.data.pinInfo,
        satDiscountInr: res.data.saturdayDiscountInr,
      });
    } catch (err) {
      demoCompletedSidRef.current = null;
      console.error('[Demo QR Checkout Exception]', err);
      setPaymentError({
        message: err instanceof Error ? err.message : 'Unable to finish demo payment.',
        canRetry: true,
      });
    } finally {
      setProcessingState({ active: false, stage: '' });
    }
  };

  const handleCompleteDemoQrRef = useRef(handleCompleteDemoQrPayment);
  handleCompleteDemoQrRef.current = handleCompleteDemoQrPayment;

  // Listen for instant Yes / No decisions from #demo-pay opened on this device (BroadcastChannel + localStorage)
  useEffect(() => {
    if (activeStep !== 4 || selectedGroup !== 'UPI' || upiMode !== 'DEMO_QR' || confirmedOrder) {
      return;
    }

    const handleIncomingEvent = (evt: DemoPaymentBroadcastEvent | null) => {
      if (!evt || evt.type !== 'DEMO_PAY_RESULT' || evt.sid !== demoSessionId) return;
      if (evt.status === 'APPROVED') {
        void handleCompleteDemoQrRef.current(evt.code || 'SYNC');
      } else if (evt.status === 'DECLINED') {
        setDemoQrNotice({
          tone: 'error',
          text: 'Demo payment was cancelled (you selected No). Scan again or pick another payment method.',
        });
        setDemoSessionId(createDemoPaySessionId());
        setDemoCodeInput('');
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(DEMO_PAY_CHANNEL_NAME);
        channel.onmessage = (msg) => {
          handleIncomingEvent(msg.data as DemoPaymentBroadcastEvent);
        };
      } catch {
        channel = null;
      }
    }

    const storageKey = `${DEMO_PAY_STORAGE_PREFIX}${demoSessionId}`;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== storageKey || !e.newValue) return;
      try {
        handleIncomingEvent(JSON.parse(e.newValue) as DemoPaymentBroadcastEvent);
      } catch {
        // Ignore malformed storage entries
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) channel.close();
    };
  }, [activeStep, selectedGroup, upiMode, demoSessionId, confirmedOrder]);

  const handleSubmitDemoCode = () => {
    setDemoQrNotice(null);
    if (!verifyDemoApprovalCode(demoSessionId, amountPayableNowInr, demoCodeInput)) {
      setDemoQrNotice({
        tone: 'error',
        text: 'Code did not match this QR session. Scan the QR, tap Yes, and enter the exact 4-digit code shown.',
      });
      return;
    }
    void handleCompleteDemoQrPayment(demoCodeInput.replace(/\D/g, ''));
  };

  // =========================================================================
  // VIEW A: FULL-PAGE ORDER CONFIRMATION (Amazon / Flipkart Post-Order Page)
  // =========================================================================
  if (confirmedOrder) {
    const rec = confirmedOrder.record;
    const mapsUrl = rec.deliveryAddress
      ? buildGoogleMapsPinUrl(rec.deliveryAddress.lat, rec.deliveryAddress.lng)
      : null;

    return (
      <div className="min-h-screen bg-[#FAF5F0] dark:bg-[#161110] text-[#4A3731] dark:text-[#F9F2EC]">
        <header className="sticky top-0 z-20 bg-[#FFFDFB]/95 dark:bg-[#1C1614]/95 backdrop-blur-md border-b border-[#E8DDD3] dark:border-[#3A2E29]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToShop}
              className="text-left cursor-pointer"
            >
              <span className="font-sans text-sm sm:text-base font-semibold tracking-[0.18em] uppercase text-[#4A3731] dark:text-[#F9F2EC]">
                MAISON DE PETALS
              </span>
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              Order Confirmed
            </span>
          </div>
        </header>

        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-3xl p-6 sm:p-10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
                    Thank You · Order Placed Successfully
                  </p>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] mt-1">
                    Order #{rec.orderNumber}
                  </h1>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">
                    Confirmation &amp; GST receipt ready for {confirmedOrder.buyerEmail} · {rec.createdAtLabel}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Order Total</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                  {formatInr(rec.totalInr)}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {confirmedOrder.paymentBadge}
                </p>
              </div>
            </div>

            {/* Delivery & Payment Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="bg-[#FAF5F0] dark:bg-[#1A1412] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#8B6D62] dark:text-[#D6B8AA]">
                  Delivering To
                </p>
                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">{rec.customerName}</p>
                {rec.deliveryAddress && (
                  <>
                    <p className="text-xs text-[#5E4942] dark:text-[#DFCFC6] leading-relaxed">
                      {formatFullDeliveryAddress(rec.deliveryAddress)}
                    </p>
                    <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                      Landmark: {rec.deliveryAddress.landmark} · +91 {rec.deliveryAddress.phone}
                    </p>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#8B6D62] dark:text-[#E5C9BC] hover:underline pt-1"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Doorstep Pin ({rec.deliveryAddress.lat.toFixed(5)}, {rec.deliveryAddress.lng.toFixed(5)})
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </>
                )}
              </div>

              <div className="bg-[#FAF5F0] dark:bg-[#1A1412] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 space-y-2.5 text-xs">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#8B6D62] dark:text-[#D6B8AA]">
                  Payment &amp; Delivery Promise
                </p>
                <div className="flex justify-between">
                  <span className="text-[#786259] dark:text-[#C9B7AE]">Estimated Arrival</span>
                  <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{rec.estimatedDeliveryText}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#786259] dark:text-[#C9B7AE]">Paid Now</span>
                  <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatInr(rec.upfrontPaidInr)}
                  </strong>
                </div>
                {rec.codBalanceInr > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#786259] dark:text-[#C9B7AE]">Pay Cash/UPI at Door</span>
                    <strong className="font-mono tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                      {formatInr(rec.codBalanceInr)}
                    </strong>
                  </div>
                )}
                {confirmedOrder.paymentRef && (
                  <div className="flex justify-between">
                    <span className="text-[#786259] dark:text-[#C9B7AE]">Transaction Ref</span>
                    <span className="font-mono text-[#4A3731] dark:text-[#F9F2EC]">
                      {confirmedOrder.paymentRef}
                    </span>
                  </div>
                )}
                {confirmedOrder.gstin && (
                  <div className="flex justify-between">
                    <span className="text-[#786259] dark:text-[#C9B7AE]">GSTIN</span>
                    <span className="font-mono text-[#4A3731] dark:text-[#F9F2EC]">
                      {confirmedOrder.gstin} ({confirmedOrder.businessName})
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-[#FAF5F0] dark:bg-[#1A1412] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 text-xs">
              <span className="text-[#786259] dark:text-[#C9B7AE]">Items ({rec.itemCount}): </span>
              <span className="font-medium text-[#4A3731] dark:text-[#F9F2EC]">{rec.itemSummary}</span>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  downloadOrderInvoicePdf(rec, getOrderEnrichmentMeta(rec.orderNumber))
                }
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] rounded-full hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download GST PDF Tax Invoice
              </button>
              <button
                type="button"
                onClick={onOpenOrders}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors cursor-pointer"
              >
                <Package className="w-4 h-4" />
                Track Order Timeline
              </button>
              <button
                type="button"
                onClick={onBackToShop}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW B: EMPTY BAG GUARD
  // =========================================================================
  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-[#FAF5F0] dark:bg-[#161110] text-[#4A3731] dark:text-[#F9F2EC] flex flex-col">
        <header className="bg-[#FFFDFB] dark:bg-[#1C1614] border-b border-[#E8DDD3] dark:border-[#3A2E29]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToShop}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Boutique
            </button>
            <span className="font-sans text-sm font-semibold tracking-[0.18em] uppercase">
              MAISON DE PETALS
            </span>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-3xl p-8 text-center space-y-4">
            <Package className="w-10 h-10 text-[#8B6D62] mx-auto" />
            <h1 className="font-display text-2xl font-semibold">Your gift bag is empty</h1>
            <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
              Add handcrafted satin bouquets, stoneware, or a custom 3D gift box to proceed to secure checkout.
            </p>
            <button
              type="button"
              onClick={onBackToShop}
              className="px-6 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
            >
              Explore Handcrafted Gifts
            </button>
          </div>
        </div>
      </div>
    );
  }

  const totalItemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const totalSavingsInr =
    saturdayDiscount.discountInr +
    (evaluation.activeShippingFeeInr === 0 ? (activePinInfo?.baseShippingInr ?? 79) : 0);

  // =========================================================================
  // VIEW C: AMAZON INDIA / FLIPKART FULL-PAGE 4-STEP CHECKOUT
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#FAF5F0] dark:bg-[#161110] text-[#4A3731] dark:text-[#F9F2EC] pb-20">
      {/* Focused Distraction-Free Checkout Header */}
      <header className="sticky top-0 z-30 bg-[#FFFDFB]/95 dark:bg-[#1C1614]/95 backdrop-blur-md border-b border-[#E8DDD3] dark:border-[#3A2E29]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={onBackToShop}
              aria-label="Return to Maison de Petals storefront"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Continue Shopping</span>
            </button>
            <span className="h-5 w-px bg-[#E8DDD3] dark:bg-[#3A2E29] hidden sm:block" />
            <div className="min-w-0">
              <p className="font-sans text-xs sm:text-sm font-semibold tracking-[0.18em] uppercase text-[#4A3731] dark:text-[#F9F2EC] truncate">
                MAISON DE PETALS
              </p>
              <p className="text-[10px] text-[#8B6D62] dark:text-[#C4A295] hidden sm:block">
                Secure Checkout ({totalItemCount} {totalItemCount === 1 ? 'item' : 'items'})
              </p>
            </div>
          </div>

          {/* Desktop 4-Step Progress Indicator */}
          <ol
            aria-label="Checkout progress"
            className="hidden lg:flex items-center gap-2 text-xs font-medium"
          >
            {(
              [
                { step: 1 as CheckoutStep, label: 'Contact' },
                { step: 2 as CheckoutStep, label: 'Address & Pin' },
                { step: 3 as CheckoutStep, label: 'Summary' },
                { step: 4 as CheckoutStep, label: 'Payment' },
              ]
            ).map((s, idx) => {
              const done = completedSteps[s.step] && activeStep > s.step;
              const current = activeStep === s.step;
              return (
                <li key={s.step} className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!completedSteps[s.step] && s.step > activeStep}
                    onClick={() => {
                      if (s.step <= activeStep || completedSteps[s.step]) {
                        setActiveStep(s.step);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full transition-colors ${
                      current
                        ? 'bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] font-semibold'
                        : done
                        ? 'text-emerald-700 dark:text-emerald-400 hover:bg-[#F4ECE4] dark:hover:bg-[#2A211D] cursor-pointer'
                        : 'text-[#9B867D] dark:text-[#7E6B63]'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[10px]">
                      {done ? <Check className="w-3 h-3" /> : s.step}
                    </span>
                    {s.label}
                  </button>
                  {idx < 3 && <ChevronRight className="w-3.5 h-3.5 text-[#CBB5A7]" />}
                </li>
              );
            })}
          </ol>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenBagDrawer}
              className="text-xs font-medium text-[#8B6D62] dark:text-[#E5C9BC] hover:underline cursor-pointer"
            >
              Edit Bag
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">100% Secure</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main 2-Column Amazon/Flipkart Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* LEFT 8 COLUMNS: 4-Step Sequential Accordion */}
          <div className="lg:col-span-8 space-y-4">
            {/* =============================================================== */}
            {/* STEP 1: ACCOUNT & CONTACT DETAILS                               */}
            {/* =============================================================== */}
            <section
              aria-labelledby="checkout-step-1-heading"
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden"
            >
              <div
                className={`px-5 py-4 flex items-center justify-between gap-4 ${
                  activeStep === 1
                    ? 'bg-[#4A3731] dark:bg-[#332723] text-white'
                    : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                      activeStep === 1
                        ? 'bg-white text-[#4A3731]'
                        : completedSteps[1]
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259]'
                    }`}
                  >
                    {completedSteps[1] && activeStep !== 1 ? <Check className="w-3.5 h-3.5" /> : '1'}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="checkout-step-1-heading"
                      className={`text-sm font-semibold tracking-wide uppercase ${
                        activeStep === 1 ? 'text-white' : 'text-[#4A3731] dark:text-[#F9F2EC]'
                      }`}
                    >
                      Account &amp; Order Contact
                    </h2>
                    {activeStep !== 1 && completedSteps[1] && (
                      <p className="text-xs text-[#786259] dark:text-[#C9B7AE] truncate mt-0.5">
                        <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{contact.name}</strong> ·{' '}
                        {contact.email} · +91 {normalizeIndianPhone(contact.phone).digits}
                      </p>
                    )}
                  </div>
                </div>

                {activeStep !== 1 && (
                  <button
                    type="button"
                    onClick={() => setActiveStep(1)}
                    className="px-3.5 py-1.5 text-xs font-semibold border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#FAF5F0] dark:hover:bg-[#2E2420] cursor-pointer shrink-0"
                  >
                    Change
                  </button>
                )}
              </div>

              {activeStep === 1 && (
                <form onSubmit={handleCompleteStep1} className="p-5 sm:p-6 space-y-4">
                  {!isAuthenticated && (
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-4 py-3 text-xs">
                      <span className="text-[#5E4942] dark:text-[#DFCFC6]">
                        Have a Maison de Petals account? Sign in to load your saved doorstep addresses and order history.
                      </span>
                      <button
                        type="button"
                        onClick={openAuthModal}
                        className="font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline cursor-pointer"
                      >
                        Sign In / Create Account →
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
                    <div>
                      <label
                        htmlFor="co-contact-name"
                        className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                      >
                        Full Name *
                      </label>
                      <input
                        id="co-contact-name"
                        type="text"
                        required
                        value={contact.name}
                        onChange={(e) => {
                          setContact((c) => ({ ...c, name: e.target.value }));
                          setContactErrors((er) => ({ ...er, name: undefined }));
                        }}
                        placeholder="e.g. Ananya Deshmukh"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                      />
                      {contactErrors.name && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{contactErrors.name}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="co-contact-email"
                        className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                      >
                        Email (for GST Invoice) *
                      </label>
                      <input
                        id="co-contact-email"
                        type="email"
                        required
                        value={contact.email}
                        onChange={(e) => {
                          setContact((c) => ({ ...c, email: e.target.value }));
                          setContactErrors((er) => ({ ...er, email: undefined }));
                        }}
                        placeholder="ananya@example.com"
                        className="w-full px-3 py-2.5 text-sm bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                      />
                      {contactErrors.email && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{contactErrors.email}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="co-contact-phone"
                        className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                      >
                        10-Digit Mobile *
                      </label>
                      <div className="flex items-center">
                        <span className="px-2.5 py-2.5 text-sm font-mono bg-[#F4ECE4] dark:bg-[#2B221E] text-[#786259] dark:text-[#D6B8AA] border border-r-0 border-[#E8DDD3] dark:border-[#3D312C] rounded-l-xl">
                          +91
                        </span>
                        <input
                          id="co-contact-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          required
                          value={contact.phone}
                          onChange={(e) => {
                            setContact((c) => ({
                              ...c,
                              phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                            }));
                            setContactErrors((er) => ({ ...er, phone: undefined }));
                          }}
                          placeholder="9876543210"
                          className="w-full px-3 py-2.5 text-sm font-mono bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-r-xl focus:outline-none focus:border-[#8B6D62]"
                        />
                      </div>
                      {contactErrors.phone && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{contactErrors.phone}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                      Used strictly for delivery tracking, courier OTP, and your GST PDF invoice.
                    </p>
                    <button
                      type="submit"
                      className="px-6 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors cursor-pointer shrink-0"
                    >
                      Continue to Address
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* =============================================================== */}
            {/* STEP 2: DELIVERY ADDRESS & DOORSTEP MAP PIN                     */}
            {/* =============================================================== */}
            <section
              aria-labelledby="checkout-step-2-heading"
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden"
            >
              <div
                className={`px-5 py-4 flex items-center justify-between gap-4 ${
                  activeStep === 2
                    ? 'bg-[#4A3731] dark:bg-[#332723] text-white'
                    : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                      activeStep === 2
                        ? 'bg-white text-[#4A3731]'
                        : completedSteps[2]
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259]'
                    }`}
                  >
                    {completedSteps[2] && activeStep !== 2 ? <Check className="w-3.5 h-3.5" /> : '2'}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="checkout-step-2-heading"
                      className={`text-sm font-semibold tracking-wide uppercase ${
                        activeStep === 2 ? 'text-white' : 'text-[#4A3731] dark:text-[#F9F2EC]'
                      }`}
                    >
                      Delivery Address &amp; Doorstep Pin
                    </h2>
                    {activeStep !== 2 && completedSteps[2] && (
                      <p className="text-xs text-[#786259] dark:text-[#C9B7AE] truncate mt-0.5">
                        <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                          {deliveryAddress.recipientName}
                        </strong>{' '}
                        · {formatFullDeliveryAddress(deliveryAddress)} · Pin{' '}
                        {deliveryAddress.lat.toFixed(4)}, {deliveryAddress.lng.toFixed(4)}
                      </p>
                    )}
                  </div>
                </div>

                {activeStep !== 2 && completedSteps[1] && (
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className="px-3.5 py-1.5 text-xs font-semibold border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#FAF5F0] dark:hover:bg-[#2E2420] cursor-pointer shrink-0"
                  >
                    Change
                  </button>
                )}
              </div>

              {activeStep === 2 && (
                <div className="p-5 sm:p-6 space-y-5">
                  {savedAddresses.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#786259] dark:text-[#C9B7AE]">
                          Saved Doorstep Addresses
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewAddressForm((v) => !v);
                            if (!showNewAddressForm) setSelectedSavedAddressId(null);
                          }}
                          className="text-xs font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline cursor-pointer"
                        >
                          {showNewAddressForm ? 'Use Saved Address' : '+ Add New Address'}
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {savedAddresses.map((addr) => {
                          const selected = !showNewAddressForm && selectedSavedAddressId === addr.id;
                          return (
                            <div
                              key={addr.id}
                              className={`p-4 rounded-2xl border transition-colors ${
                                selected
                                  ? 'border-[#8B6D62] dark:border-[#D6B8AA] bg-[#FAF5F0] dark:bg-[#2B221E] ring-1 ring-[#8B6D62]'
                                  : 'border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FFFDFB] dark:bg-[#1A1412]'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <button
                                  type="button"
                                  onClick={() => handleSelectSavedAddress(addr)}
                                  className="text-left flex-1 space-y-1 cursor-pointer"
                                >
                                  <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                    {addr.recipientName}{' '}
                                    <span className="text-xs font-normal text-[#786259] dark:text-[#C9B7AE]">
                                      · {addr.addressType}
                                      {addr.isDefault ? ' · Default' : ''}
                                    </span>
                                  </p>
                                  <p className="text-xs text-[#5E4942] dark:text-[#DFCFC6] leading-relaxed">
                                    {formatFullDeliveryAddress(addr)}
                                  </p>
                                  <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1 font-mono">
                                      <Phone className="w-3 h-3" /> +91 {addr.phone}
                                    </span>
                                    <span>· Landmark: {addr.landmark}</span>
                                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                                      · Pin {addr.lat.toFixed(4)}, {addr.lng.toFixed(4)}
                                    </span>
                                  </p>
                                </button>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectSavedAddress(addr);
                                      setShowNewAddressForm(true);
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium text-[#786259] dark:text-[#C9B7AE] hover:underline cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  {selected && (
                                    <button
                                      type="button"
                                      onClick={() => handleCompleteStep2()}
                                      className="px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                                    >
                                      Deliver Here
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {showNewAddressForm && (
                    <form onSubmit={handleCompleteStep2} className="space-y-4">
                      <AddressPinPicker
                        value={deliveryAddress}
                        onChange={(next) => {
                          userTouchedAddressRef.current = true;
                          setDeliveryAddress(next);
                          if (Object.keys(addressErrors).length > 0) setAddressErrors({});
                        }}
                        errors={addressErrors}
                        onPincodeCommit={(nextPin) => {
                          if (isValidIndianPincode(nextPin)) {
                            onPincodeChecked(nextPin, computeIndianPincodeServiceability(nextPin));
                          }
                        }}
                        showSaveCheckbox
                        saveAddressChecked={saveAddressForFuture}
                        onToggleSaveAddress={setSaveAddressForFuture}
                      />

                      {activePinInfo && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-4 py-2.5 text-xs">
                          <span className="inline-flex items-center gap-2 text-[#4A3731] dark:text-[#F9F2EC]">
                            <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                            {activePinInfo.serviceable ? (
                              <>
                                Serviceable to{' '}
                                <strong>
                                  {activePinInfo.city}, {activePinInfo.state} ({activePinInfo.pincode})
                                </strong>{' '}
                                · {activePinInfo.courierName}
                              </>
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400">
                                {activePinInfo.message || 'PIN code currently unserviceable.'}
                              </span>
                            )}
                          </span>
                          {activePinInfo.serviceable && (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Est. Delivery: {evaluation.consolidated.estimatedDateLabel}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          className="px-6 py-3 text-xs font-semibold uppercase tracking-wider bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors cursor-pointer"
                        >
                          Save &amp; Deliver to This Address
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </section>

            {/* =============================================================== */}
            {/* STEP 3: ORDER SUMMARY, DELIVERY SPEED & OPTIONAL GST INVOICE    */}
            {/* =============================================================== */}
            <section
              aria-labelledby="checkout-step-3-heading"
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden"
            >
              <div
                className={`px-5 py-4 flex items-center justify-between gap-4 ${
                  activeStep === 3
                    ? 'bg-[#4A3731] dark:bg-[#332723] text-white'
                    : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                      activeStep === 3
                        ? 'bg-white text-[#4A3731]'
                        : completedSteps[3]
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259]'
                    }`}
                  >
                    {completedSteps[3] && activeStep !== 3 ? <Check className="w-3.5 h-3.5" /> : '3'}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="checkout-step-3-heading"
                      className={`text-sm font-semibold tracking-wide uppercase ${
                        activeStep === 3 ? 'text-white' : 'text-[#4A3731] dark:text-[#F9F2EC]'
                      }`}
                    >
                      Order Summary &amp; Delivery Options
                    </h2>
                    {activeStep !== 3 && completedSteps[3] && (
                      <p className="text-xs text-[#786259] dark:text-[#C9B7AE] truncate mt-0.5">
                        {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} ·{' '}
                        {evaluation.isMixedCart && shippingMode === 'SPLIT'
                          ? 'Split Dispatch'
                          : `Arriving by ${evaluation.consolidated.estimatedDateLabel}`}
                        {wantGstInvoice && gstinInput ? ` · GSTIN ${gstinInput}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {activeStep !== 3 && completedSteps[2] && (
                  <button
                    type="button"
                    onClick={() => setActiveStep(3)}
                    className="px-3.5 py-1.5 text-xs font-semibold border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#FAF5F0] dark:hover:bg-[#2E2420] cursor-pointer shrink-0"
                  >
                    Change
                  </button>
                )}
              </div>

              {activeStep === 3 && (
                <div className="p-5 sm:p-6 space-y-5">
                  {/* Line Items */}
                  <div className="divide-y divide-[#E8DDD3] dark:divide-[#3A2E29]">
                    {items.map((item) => (
                      <div key={item.compositeKey} className="py-4 first:pt-0 flex gap-4">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-20 h-20 rounded-xl object-cover bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                {item.title}
                              </p>
                              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                                {item.variantLabel} · Seller: {item.sellerName}
                              </p>
                            </div>
                            <p className="font-mono text-sm font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] shrink-0">
                              {formatInr(item.unitPriceInr * item.quantity)}
                            </p>
                          </div>

                          <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                            {item.fulfillmentType === 'READY_TO_SHIP'
                              ? 'Ready to Ship (dispatches in 1 business day)'
                              : `Handcrafted to order (${item.craftingLeadDays} crafting days)`}
                            {item.customizationPayload.ribbonColor
                              ? ` · Ribbon: ${item.customizationPayload.ribbonColor}`
                              : ''}
                            {item.customizationPayload.engravingText
                              ? ` · Engraving: "${item.customizationPayload.engravingText}"`
                              : ''}
                          </p>

                          <div className="flex items-center gap-3 pt-1">
                            <div className="inline-flex items-center border border-[#E8DDD3] dark:border-[#3D312C] rounded-full bg-[#FAF5F0] dark:bg-[#1A1412]">
                              <button
                                type="button"
                                aria-label={`Decrease quantity of ${item.title}`}
                                onClick={() => onUpdateQty(item.compositeKey, -1)}
                                className="p-1.5 hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] rounded-l-full cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2.5 text-xs font-mono tabular-nums font-semibold">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase quantity of ${item.title}`}
                                onClick={() => onUpdateQty(item.compositeKey, 1)}
                                className="p-1.5 hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] rounded-r-full cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.compositeKey)}
                              className="inline-flex items-center gap-1 text-xs text-[#786259] dark:text-[#C9B7AE] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Mixed-Cart Shipping Option (Amazon / Flipkart Split Delivery) */}
                  {evaluation.isMixedCart && (
                    <div className="bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-3">
                      <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-2">
                        <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                        Choose Delivery Preference (Mixed Ready &amp; Handmade Bag)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setShippingMode('CONSOLIDATED')}
                          className={`text-left p-3.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                            shippingMode === 'CONSOLIDATED'
                              ? 'bg-[#FFFDFB] dark:bg-[#261E1B] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                              : 'bg-[#FFFDFB]/60 dark:bg-[#1E1715] border-[#E8DDD3] dark:border-[#3A2E29]'
                          }`}
                        >
                          <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            Deliver Together in 1 Box
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE] mt-1">
                            All items arrive together by{' '}
                            <strong className="text-[#4A3731] dark:text-white">
                              {evaluation.consolidated.estimatedDateLabel}
                            </strong>
                          </p>
                          <p className="font-mono font-semibold text-[#8B6D62] dark:text-[#E5C9BC] mt-1.5">
                            {evaluation.consolidated.shippingFeeInr === 0
                              ? 'FREE Delivery'
                              : formatInr(evaluation.consolidated.shippingFeeInr)}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShippingMode('SPLIT')}
                          className={`text-left p-3.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                            shippingMode === 'SPLIT'
                              ? 'bg-[#FFFDFB] dark:bg-[#261E1B] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                              : 'bg-[#FFFDFB]/60 dark:bg-[#1E1715] border-[#E8DDD3] dark:border-[#3A2E29]'
                          }`}
                        >
                          <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            Split Shipment (Faster Ready Items)
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE] mt-1">
                            Ready items by <strong>{evaluation.split.readyToShipDateLabel}</strong> ·
                            Handmade by <strong>{evaluation.split.madeToOrderDateLabel}</strong>
                          </p>
                          <p className="font-mono font-semibold text-[#8B6D62] dark:text-[#E5C9BC] mt-1.5">
                            {formatInr(evaluation.split.shippingFeeInr)}
                          </p>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Optional GST Business Invoice (Amazon Business / Flipkart GST pattern) */}
                  <div className="border-t border-[#E8DDD3] dark:border-[#3A2E29] pt-4 space-y-3">
                    <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wantGstInvoice}
                        onChange={(e) => {
                          setWantGstInvoice(e.target.checked);
                          setGstError(null);
                        }}
                        className="accent-[#8B6D62] w-4 h-4"
                      />
                      <FileText className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                      Use GST Invoice for business / corporate gifting (optional)
                    </label>

                    {wantGstInvoice && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 text-xs">
                        <div>
                          <label
                            htmlFor="co-gstin"
                            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                          >
                            15-Character GSTIN *
                          </label>
                          <input
                            id="co-gstin"
                            type="text"
                            maxLength={15}
                            value={gstinInput}
                            onChange={(e) => {
                              setGstinInput(e.target.value.toUpperCase());
                              setGstError(null);
                            }}
                            placeholder="29ABCDE1234F1Z5"
                            className="w-full px-3 py-2 text-sm font-mono bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="co-biz-name"
                            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                          >
                            Registered Business Name *
                          </label>
                          <input
                            id="co-biz-name"
                            type="text"
                            maxLength={100}
                            value={businessNameInput}
                            onChange={(e) => {
                              setBusinessNameInput(e.target.value);
                              setGstError(null);
                            }}
                            placeholder="e.g. Petals & Co. Pvt. Ltd."
                            className="w-full px-3 py-2 text-sm bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                          />
                        </div>
                        {gstError && (
                          <p className="sm:col-span-2 text-xs text-rose-600 dark:text-rose-400">
                            {gstError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                    <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                      Order confirmation &amp; GST PDF invoice will be ready for{' '}
                      <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{contact.email}</strong>
                    </p>
                    <button
                      type="button"
                      onClick={handleCompleteStep3}
                      className="px-6 py-3 text-xs font-semibold uppercase tracking-wider bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors cursor-pointer"
                    >
                      Continue to Payment Options
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* =============================================================== */}
            {/* STEP 4: PAYMENT OPTIONS (Amazon / Flipkart Multi-Rail Matrix)   */}
            {/* =============================================================== */}
            <section
              aria-labelledby="checkout-step-4-heading"
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden"
            >
              <div
                className={`px-5 py-4 flex items-center justify-between gap-4 ${
                  activeStep === 4
                    ? 'bg-[#4A3731] dark:bg-[#332723] text-white'
                    : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                      activeStep === 4
                        ? 'bg-white text-[#4A3731]'
                        : 'bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259]'
                    }`}
                  >
                    4
                  </span>
                  <div>
                    <h2
                      id="checkout-step-4-heading"
                      className={`text-sm font-semibold tracking-wide uppercase ${
                        activeStep === 4 ? 'text-white' : 'text-[#4A3731] dark:text-[#F9F2EC]'
                      }`}
                    >
                      Payment Options
                    </h2>
                    {activeStep === 4 && (
                      <p className="text-[11px] text-[#FAF5F0]/80 mt-0.5">
                        {gatewayMode === 'live'
                          ? 'Live Razorpay Gateway Active · 256-Bit TLS Encrypted'
                          : 'Interactive Test Checkout · UPI, Cards, NetBanking, Wallets, EMI & COD'}
                      </p>
                    )}
                  </div>
                </div>
                <Lock className={`w-4 h-4 ${activeStep === 4 ? 'text-[#F7E4E8]' : 'text-[#8B6D62]'}`} />
              </div>

              {activeStep === 4 && (
                <div className="p-5 sm:p-6 space-y-5">
                  {/* Payment Schedule Toggle (Full Prepaid vs Hybrid 30% UPI + 70% COD) */}
                  {evaluation.hybridEligible && selectedGroup !== 'COD' && (
                    <div className="bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-2.5">
                      <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                        Choose How Much to Pay Now
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setPaymentSchedule('FULL')}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            paymentSchedule === 'FULL'
                              ? 'bg-[#FFFDFB] dark:bg-[#261E1B] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                              : 'bg-transparent border-[#E8DDD3] dark:border-[#3A2E29]'
                          }`}
                        >
                          <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            Pay Full Amount Now ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatInr(evaluation.grandTotalInr)}
                            </span>
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                            Contactless delivery · Zero cash handling at door
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentSchedule('HYBRID')}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            paymentSchedule === 'HYBRID'
                              ? 'bg-[#FFFDFB] dark:bg-[#261E1B] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                              : 'bg-transparent border-[#E8DDD3] dark:border-[#3A2E29]'
                          }`}
                        >
                          <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            30% Deposit Now ({formatInr(evaluation.hybridDepositInr)}) + 70% COD
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                            Pay remaining {formatInr(evaluation.hybridCodBalanceInr)} in cash at doorstep
                          </p>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Processing Overlay Banner */}
                  {processingState.active && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-2xl border border-[#8B6D62] bg-[#FAF5F0] dark:bg-[#2A211D] p-5 flex items-center gap-4"
                    >
                      <Loader2 className="w-6 h-6 text-[#8B6D62] dark:text-[#D6B8AA] animate-spin shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                          {processingState.stage}
                        </p>
                        <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                          Please do not close or refresh this page while we verify your payment.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Payment Failure & Instant Recovery Panel (Flipkart/Amazon pattern) */}
                  {paymentError && !processingState.active && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 space-y-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div className="text-xs space-y-1">
                          <p className="font-semibold text-rose-900 dark:text-rose-200">
                            Payment Could Not Be Completed
                          </p>
                          <p className="text-rose-800 dark:text-rose-300 leading-relaxed">
                            {paymentError.message}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {paymentError.canRetry && (
                          <button
                            type="button"
                            onClick={() => void handlePlaceOrderAndPay(false)}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Payment
                          </button>
                        )}
                        {paymentError.showLiveFallbackHint && (
                          <button
                            type="button"
                            onClick={() => void handlePlaceOrderAndPay(true)}
                            className="px-4 py-1.5 text-xs font-semibold border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 rounded-full hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
                          >
                            Continue with Inline Verification
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPaymentError(null)}
                          className="px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                  {/* =========================================================== */}
                  {/* PAYMENT INSTRUMENT MATRIX (6 Expandable Indian Rails)       */}
                  {/* =========================================================== */}
                  <div className="divide-y divide-[#E8DDD3] dark:divide-[#3A2E29] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden">
                    {/* 1. UPI (Apps + Dynamic Bharat QR + VPA Verify) */}
                    <div
                      className={
                        selectedGroup === 'UPI'
                          ? 'bg-[#FAF5F0]/70 dark:bg-[#261E1B]'
                          : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={selectedGroup === 'UPI'}
                        onClick={() => {
                          setSelectedGroup('UPI');
                          setPaymentError(null);
                        }}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              selectedGroup === 'UPI'
                                ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                                : 'border-[#CBB5A7]'
                            }`}
                          >
                            {selectedGroup === 'UPI' && (
                              <span className="w-2 h-2 rounded-full bg-[#8B6D62] dark:bg-[#D6B8AA]" />
                            )}
                          </span>
                          <Smartphone className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              UPI — Google Pay, PhonePe, Paytm &amp; Scan QR
                            </p>
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                              Recommended · Instant zero-fee verification via NPCI UPI
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          Fastest
                        </span>
                      </button>

                      {selectedGroup === 'UPI' && (
                        <div className="px-5 pb-5 pt-1 space-y-4">
                          {/* UPI Sub-mode Tabs */}
                          <div className="flex flex-wrap gap-2 text-xs">
                            {(
                              [
                                { id: 'APP', label: 'UPI Apps (1-Tap)' },
                                { id: 'VPA', label: 'Enter UPI ID (VPA)' },
                                { id: 'QR', label: 'Scan Bharat QR' },
                                { id: 'DEMO_QR', label: 'Demo QR (Scan → Yes / No)' },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                  setUpiMode(tab.id);
                                  setDemoQrNotice(null);
                                }}
                                className={`px-3.5 py-1.5 rounded-full font-medium border transition-colors cursor-pointer ${
                                  upiMode === tab.id
                                    ? 'bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] border-[#4A3731] dark:border-[#D6B8AA]'
                                    : 'bg-[#FFFDFB] dark:bg-[#1A1412] text-[#4A3731] dark:text-[#F9F2EC] border-[#E8DDD3] dark:border-[#3D312C]'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>

                          {upiMode === 'APP' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              {(
                                [
                                  { id: 'GPAY' as const, label: 'Google Pay', sub: 'GPay UPI PIN' },
                                  { id: 'PHONEPE' as const, label: 'PhonePe', sub: 'Instant UPI' },
                                  { id: 'PAYTM' as const, label: 'Paytm UPI', sub: 'BHIM & Paytm' },
                                ]
                              ).map((app) => (
                                <button
                                  key={app.id}
                                  type="button"
                                  onClick={() => setSelectedUpiApp(app.id)}
                                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                                    selectedUpiApp === app.id
                                      ? 'bg-[#FFFDFB] dark:bg-[#1E1715] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                                      : 'bg-[#FFFDFB]/60 dark:bg-[#1A1412] border-[#E8DDD3] dark:border-[#3A2E29]'
                                  }`}
                                >
                                  <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                    {app.label}
                                  </p>
                                  <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                                    {app.sub}
                                  </p>
                                </button>
                              ))}
                            </div>
                          )}

                          {upiMode === 'VPA' && (
                            <div className="space-y-2.5">
                              <label
                                htmlFor="co-upi-id"
                                className="block text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]"
                              >
                                Your UPI ID / VPA
                              </label>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  id="co-upi-id"
                                  type="text"
                                  value={upiIdInput}
                                  onChange={(e) => {
                                    setUpiIdInput(e.target.value);
                                    setVerifiedUpi(null);
                                    setUpiVerifyError(null);
                                  }}
                                  placeholder="e.g. ananya@okhdfcbank, rahul@ybl, shop@paytm"
                                  className="flex-1 px-3.5 py-2.5 text-sm font-mono bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                                />
                                <button
                                  type="button"
                                  onClick={handleVerifyUpiId}
                                  className="px-5 py-2.5 text-xs font-semibold border border-[#8B6D62] dark:border-[#D6B8AA] text-[#8B6D62] dark:text-[#E5C9BC] rounded-xl hover:bg-[#F4ECE4] dark:hover:bg-[#332824] cursor-pointer shrink-0"
                                >
                                  Verify UPI ID
                                </button>
                              </div>
                              {verifiedUpi && (
                                <p className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Verified: {verifiedUpi.vpa} · {verifiedUpi.providerLabel}
                                </p>
                              )}
                              {upiVerifyError && (
                                <p className="text-xs text-rose-600 dark:text-rose-400">{upiVerifyError}</p>
                              )}
                            </div>
                          )}

                          {upiMode === 'QR' && (
                            <div className="bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-5">
                              {qrDataUrl ? (
                                <img
                                  src={qrDataUrl}
                                  alt={`Dynamic UPI QR code for ${formatInr(amountPayableNowInr)}`}
                                  className="w-36 h-36 rounded-xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] p-1.5 shrink-0"
                                />
                              ) : (
                                <div className="w-36 h-36 rounded-xl border border-[#E8DDD3] flex items-center justify-center shrink-0">
                                  <QrCode className="w-10 h-10 text-[#8B6D62]" />
                                </div>
                              )}
                              <div className="space-y-1.5 text-xs text-center sm:text-left">
                                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                  Scan with Google Pay, PhonePe, Paytm, or BHIM
                                </p>
                                <p className="text-[#786259] dark:text-[#C9B7AE]">
                                  Exact amount{' '}
                                  <strong className="font-mono text-[#4A3731] dark:text-white">
                                    {formatInr(amountPayableNowInr)}
                                  </strong>{' '}
                                  is dynamically locked into this NPCI QR for Maison de Petals.
                                </p>
                                <p className="font-mono text-[11px] text-[#8B6D62] dark:text-[#D6B8AA]">
                                  VPA: maisondepetals@razorpay
                                </p>
                              </div>
                            </div>
                          )}

                          {upiMode === 'DEMO_QR' && (
                            <div className="bg-[#FFFDFB] dark:bg-[#191311] border border-amber-300/80 dark:border-amber-800/70 rounded-2xl p-4 sm:p-5 space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5" />
                                  Demo QR Mode · GitHub Pages Safe · No Real Money Charged
                                </span>
                                <span className="font-mono text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                                  Session {demoSessionId}
                                </span>
                              </div>

                              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                                <div className="flex flex-col items-center gap-2 shrink-0">
                                  {demoQrDataUrl ? (
                                    <img
                                      src={demoQrDataUrl}
                                      alt={`Scannable Demo QR code for ${formatInr(amountPayableNowInr)}`}
                                      className="w-40 h-40 rounded-xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] p-2"
                                    />
                                  ) : (
                                    <div className="w-40 h-40 rounded-xl border border-[#E8DDD3] flex items-center justify-center">
                                      <QrCode className="w-10 h-10 text-[#8B6D62]" />
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDemoSessionId(createDemoPaySessionId());
                                      setDemoCodeInput('');
                                      setDemoQrNotice(null);
                                    }}
                                    className="text-[11px] font-medium text-[#8B6D62] dark:text-[#D6B8AA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    New Demo QR
                                  </button>
                                </div>

                                <div className="flex-1 space-y-3 text-xs w-full">
                                  <div className="space-y-1">
                                    <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                      Scan with any phone camera → Tap Yes or No
                                    </p>
                                    <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                                      Scanning opens the Maison de Petals Yes/No approval prompt for{' '}
                                      <strong className="font-mono tabular-nums text-[#4A3731] dark:text-white">
                                        {formatInr(amountPayableNowInr)}
                                      </strong>
                                      . Tapping <strong>Yes</strong> reveals a 4-digit code to enter below (or auto-confirms if opened on this device).
                                    </p>
                                  </div>

                                  {/* Cross-device 4-digit approval code input */}
                                  <div className="space-y-1.5">
                                    <label
                                      htmlFor="co-demo-qr-code"
                                      className="block text-[11px] font-semibold text-[#4A3731] dark:text-[#F9F2EC]"
                                    >
                                      4-Digit Code Shown After Pressing &ldquo;Yes&rdquo; on Phone
                                    </label>
                                    <div className="flex flex-col sm:flex-row gap-2">
                                      <input
                                        id="co-demo-qr-code"
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={4}
                                        value={demoCodeInput}
                                        onChange={(e) => {
                                          setDemoCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                                          setDemoQrNotice(null);
                                        }}
                                        placeholder="e.g. 4829"
                                        className="sm:w-44 px-3.5 py-2 text-sm font-mono tracking-widest placeholder:tracking-normal bg-[#FAF5F0] dark:bg-[#231B18] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                                      />
                                      <button
                                        type="button"
                                        disabled={processingState.active || demoCodeInput.length !== 4}
                                        onClick={handleSubmitDemoCode}
                                        className="px-5 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                                      >
                                        Verify Code &amp; Complete
                                      </button>
                                    </div>
                                  </div>

                                  {/* Same-device / instant demo controls */}
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <a
                                      href={demoPayUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#8B6D62] dark:border-[#D6B8AA] text-[#8B6D62] dark:text-[#E5C9BC] font-semibold hover:bg-[#F4ECE4] dark:hover:bg-[#332824] transition-colors"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      Open Yes / No Screen in New Tab
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => setShowInlineYesNo((v) => !v)}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                                    >
                                      <Smartphone className="w-3.5 h-3.5" />
                                      {showInlineYesNo ? 'Hide Prompt' : 'Test Yes / No Prompt Here'}
                                    </button>
                                  </div>

                                  {showInlineYesNo && (
                                    <div className="mt-2 p-3.5 rounded-xl bg-[#FAF5F0] dark:bg-[#261E1B] border border-[#D8C5B8] dark:border-[#4A3A33] space-y-2.5">
                                      <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                        Approve demo payment of{' '}
                                        <span className="font-mono tabular-nums">
                                          {formatInr(amountPayableNowInr)}
                                        </span>{' '}
                                        for Maison de Petals?
                                      </p>
                                      <div className="flex flex-wrap gap-2">
                                        <button
                                          type="button"
                                          disabled={processingState.active}
                                          onClick={() => void handleCompleteDemoQrPayment('YES')}
                                          className="px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                                        >
                                          Yes, Payment Done
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setShowInlineYesNo(false);
                                            setDemoQrNotice({
                                              tone: 'error',
                                              text: 'You pressed No — demo payment was cancelled. Your bag and address are safe.',
                                            });
                                          }}
                                          className="px-4 py-2 rounded-full border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                        >
                                          No, Cancel
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {demoQrNotice && (
                                    <p
                                      className={`text-xs font-medium ${
                                        demoQrNotice.tone === 'error'
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-emerald-700 dark:text-emerald-400'
                                      }`}
                                    >
                                      {demoQrNotice.text}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {upiMode !== 'DEMO_QR' && (
                            <button
                              type="button"
                              disabled={processingState.active}
                              onClick={() => void handlePlaceOrderAndPay(false)}
                              className="w-full sm:w-auto px-7 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 transition-colors cursor-pointer"
                            >
                              Pay {formatInr(amountPayableNowInr)} via{' '}
                              {upiMode === 'QR'
                                ? 'UPI QR'
                                : upiMode === 'VPA'
                                ? 'UPI ID'
                                : getPaymentRailLabel(selectedUpiApp)}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 2. CREDIT / DEBIT CARDS (RBI Tokenized) */}
                    <div
                      className={
                        selectedGroup === 'CARD'
                          ? 'bg-[#FAF5F0]/70 dark:bg-[#261E1B]'
                          : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={selectedGroup === 'CARD'}
                        onClick={() => {
                          setSelectedGroup('CARD');
                          setPaymentError(null);
                        }}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              selectedGroup === 'CARD'
                                ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                                : 'border-[#CBB5A7]'
                            }`}
                          >
                            {selectedGroup === 'CARD' && (
                              <span className="w-2 h-2 rounded-full bg-[#8B6D62] dark:bg-[#D6B8AA]" />
                            )}
                          </span>
                          <CreditCard className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              Credit / Debit / ATM Card
                            </p>
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                              Visa · Mastercard · RuPay · American Express · RBI Tokenized
                            </p>
                          </div>
                        </div>
                      </button>

                      {selectedGroup === 'CARD' && (
                        <div className="px-5 pb-5 pt-1 space-y-4 text-xs">
                          {gatewayMode === 'sandbox' && (
                            <div className="flex items-center justify-between gap-2 bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-3.5 py-2">
                              <span className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                                Testing checkout? Fill Razorpay’s standard Visa test card:
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setCardNumber('4242 4242 4242 4242');
                                  setCardHolder(contact.name || 'Ananya Deshmukh');
                                  setCardExpiry('12/29');
                                  setCardCvv('123');
                                }}
                                className="font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline cursor-pointer shrink-0"
                              >
                                Fill Test Card
                              </button>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="sm:col-span-2">
                              <div className="flex items-center justify-between mb-1">
                                <label
                                  htmlFor="co-card-number"
                                  className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]"
                                >
                                  Card Number *
                                </label>
                                {detectedCardNet !== 'UNKNOWN' && (
                                  <span className="font-mono text-[11px] font-semibold text-[#8B6D62] dark:text-[#E5C9BC]">
                                    {detectedCardNet}
                                  </span>
                                )}
                              </div>
                              <input
                                id="co-card-number"
                                type="text"
                                inputMode="numeric"
                                autoComplete="cc-number"
                                value={cardNumber}
                                onChange={(e) => setCardNumber(formatCardNumberDisplay(e.target.value))}
                                placeholder="4242 4242 4242 4242"
                                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label
                                htmlFor="co-card-holder"
                                className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                              >
                                Name on Card *
                              </label>
                              <input
                                id="co-card-holder"
                                type="text"
                                autoComplete="cc-name"
                                value={cardHolder}
                                onChange={(e) => setCardHolder(e.target.value)}
                                placeholder="ANANYA DESHMUKH"
                                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="co-card-expiry"
                                className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                              >
                                Valid Thru (MM/YY) *
                              </label>
                              <input
                                id="co-card-expiry"
                                type="text"
                                inputMode="numeric"
                                autoComplete="cc-exp"
                                maxLength={5}
                                value={cardExpiry}
                                onChange={(e) => setCardExpiry(formatCardExpiryDisplay(e.target.value))}
                                placeholder="12/29"
                                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="co-card-cvv"
                                className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                              >
                                CVV / Security Code *
                              </label>
                              <input
                                id="co-card-cvv"
                                type="password"
                                inputMode="numeric"
                                autoComplete="cc-csc"
                                maxLength={4}
                                value={cardCvv}
                                onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                placeholder="•••"
                                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                              />
                            </div>
                          </div>

                          <label className="flex items-start gap-2 text-[11px] text-[#786259] dark:text-[#C9B7AE] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rbiTokenConsent}
                              onChange={(e) => setRbiTokenConsent(e.target.checked)}
                              className="accent-[#8B6D62] mt-0.5"
                            />
                            <span>
                              Secure this card as per RBI Card Tokenization guidelines. Maison de Petals
                              never stores your 16-digit card number or CVV.
                            </span>
                          </label>

                          <button
                            type="button"
                            disabled={processingState.active}
                            onClick={() => void handlePlaceOrderAndPay(false)}
                            className="w-full sm:w-auto px-7 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            Pay {formatInr(amountPayableNowInr)} Securely
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 3. NET BANKING */}
                    <div
                      className={
                        selectedGroup === 'NETBANKING'
                          ? 'bg-[#FAF5F0]/70 dark:bg-[#261E1B]'
                          : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={selectedGroup === 'NETBANKING'}
                        onClick={() => {
                          setSelectedGroup('NETBANKING');
                          setPaymentError(null);
                        }}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              selectedGroup === 'NETBANKING'
                                ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                                : 'border-[#CBB5A7]'
                            }`}
                          >
                            {selectedGroup === 'NETBANKING' && (
                              <span className="w-2 h-2 rounded-full bg-[#8B6D62] dark:bg-[#D6B8AA]" />
                            )}
                          </span>
                          <Landmark className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              Net Banking
                            </p>
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                              SBI, HDFC, ICICI, Axis, Kotak &amp; 50+ Indian banks
                            </p>
                          </div>
                        </div>
                      </button>

                      {selectedGroup === 'NETBANKING' && (
                        <div className="px-5 pb-5 pt-1 space-y-4 text-xs">
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {POPULAR_INDIAN_BANKS.map((bank) => (
                              <button
                                key={bank}
                                type="button"
                                onClick={() => setSelectedBank(bank)}
                                className={`px-3 py-2.5 rounded-xl border text-left font-medium transition-colors cursor-pointer ${
                                  selectedBank === bank
                                    ? 'bg-[#FFFDFB] dark:bg-[#1E1715] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62] text-[#4A3731] dark:text-[#F9F2EC]'
                                    : 'bg-[#FFFDFB]/60 dark:bg-[#1A1412] border-[#E8DDD3] dark:border-[#3A2E29] text-[#5E4942] dark:text-[#DFCFC6]'
                                }`}
                              >
                                {bank}
                              </button>
                            ))}
                          </div>

                          <div>
                            <label
                              htmlFor="co-other-bank"
                              className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                            >
                              Or choose another bank
                            </label>
                            <select
                              id="co-other-bank"
                              value={selectedBank}
                              onChange={(e) => setSelectedBank(e.target.value)}
                              className="w-full sm:max-w-sm px-3.5 py-2.5 text-sm bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                            >
                              {[...POPULAR_INDIAN_BANKS, ...OTHER_INDIAN_BANKS].map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </div>

                          <button
                            type="button"
                            disabled={processingState.active}
                            onClick={() => void handlePlaceOrderAndPay(false)}
                            className="w-full sm:w-auto px-7 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            Pay {formatInr(amountPayableNowInr)} via {selectedBank}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 4. WALLETS */}
                    <div
                      className={
                        selectedGroup === 'WALLET'
                          ? 'bg-[#FAF5F0]/70 dark:bg-[#261E1B]'
                          : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={selectedGroup === 'WALLET'}
                        onClick={() => {
                          setSelectedGroup('WALLET');
                          setPaymentError(null);
                        }}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              selectedGroup === 'WALLET'
                                ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                                : 'border-[#CBB5A7]'
                            }`}
                          >
                            {selectedGroup === 'WALLET' && (
                              <span className="w-2 h-2 rounded-full bg-[#8B6D62] dark:bg-[#D6B8AA]" />
                            )}
                          </span>
                          <Wallet className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              Wallets (Paytm, Amazon Pay, PhonePe, Mobikwik)
                            </p>
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                              Fast 1-tap OTP checkout using wallet balance
                            </p>
                          </div>
                        </div>
                      </button>

                      {selectedGroup === 'WALLET' && (
                        <div className="px-5 pb-5 pt-1 space-y-4 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {INDIAN_WALLETS.map((w) => (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => setSelectedWallet(w.id)}
                                className={`p-3 rounded-xl border text-left cursor-pointer ${
                                  selectedWallet === w.id
                                    ? 'bg-[#FFFDFB] dark:bg-[#1E1715] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                                    : 'bg-[#FFFDFB]/60 dark:bg-[#1A1412] border-[#E8DDD3] dark:border-[#3A2E29]'
                                }`}
                              >
                                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">{w.label}</p>
                                <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-0.5">{w.note}</p>
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            disabled={processingState.active}
                            onClick={() => void handlePlaceOrderAndPay(false)}
                            className="w-full sm:w-auto px-7 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            Pay {formatInr(amountPayableNowInr)} with {selectedWallet}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 5. EMI (Easy Installments) */}
                    <div
                      className={
                        selectedGroup === 'EMI'
                          ? 'bg-[#FAF5F0]/70 dark:bg-[#261E1B]'
                          : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={selectedGroup === 'EMI'}
                        onClick={() => {
                          setSelectedGroup('EMI');
                          setPaymentError(null);
                        }}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              selectedGroup === 'EMI'
                                ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                                : 'border-[#CBB5A7]'
                            }`}
                          >
                            {selectedGroup === 'EMI' && (
                              <span className="w-2 h-2 rounded-full bg-[#8B6D62] dark:bg-[#D6B8AA]" />
                            )}
                          </span>
                          <Building2 className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              EMI (Easy Installments)
                            </p>
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                              {emiPlans.length > 0
                                ? `No-Cost 3M EMI starting ${formatInr(emiPlans[0].monthlyInstallmentInr)}/mo`
                                : `Available on orders above ${formatInr(EMI_MIN_ORDER_INR)}`}
                            </p>
                          </div>
                        </div>
                      </button>

                      {selectedGroup === 'EMI' && (
                        <div className="px-5 pb-5 pt-1 space-y-4 text-xs">
                          {emiPlans.length === 0 ? (
                            <p className="text-[#786259] dark:text-[#C9B7AE] bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-3.5">
                              Add {formatInr(Math.max(0, EMI_MIN_ORDER_INR - evaluation.grandTotalInr))} more
                              to your bag to unlock 3-Month No-Cost EMI and flexible 6–12 month plans.
                            </p>
                          ) : (
                            <>
                              <div>
                                <label
                                  htmlFor="co-emi-bank"
                                  className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                                >
                                  Select Issuing Bank Card
                                </label>
                                <select
                                  id="co-emi-bank"
                                  value={emiBank}
                                  onChange={(e) => setEmiBank(e.target.value)}
                                  className="w-full sm:max-w-sm px-3.5 py-2.5 text-sm bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl"
                                >
                                  {[
                                    'HDFC Bank Credit Card',
                                    'ICICI Bank Credit Card',
                                    'SBI Credit Card',
                                    'Axis Bank Credit Card',
                                    'Kotak Bank Credit Card',
                                  ].map((b) => (
                                    <option key={b} value={b}>
                                      {b}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {emiPlans.map((plan) => (
                                  <button
                                    key={plan.tenureMonths}
                                    type="button"
                                    onClick={() => setSelectedEmiMonths(plan.tenureMonths)}
                                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                                      selectedEmiMonths === plan.tenureMonths
                                        ? 'bg-[#FFFDFB] dark:bg-[#1E1715] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                                        : 'bg-[#FFFDFB]/60 dark:bg-[#1A1412] border-[#E8DDD3] dark:border-[#3A2E29]'
                                    }`}
                                  >
                                    <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] font-mono tabular-nums">
                                      {formatInr(plan.monthlyInstallmentInr)}/mo × {plan.tenureMonths}m
                                    </p>
                                    <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                                      {plan.noCost
                                        ? 'No-Cost EMI · Zero Interest'
                                        : `${plan.annualInterestPercent}% p.a. · Total ${formatInr(plan.totalPayableInr)}`}
                                    </p>
                                  </button>
                                ))}
                              </div>

                              <button
                                type="button"
                                disabled={processingState.active}
                                onClick={() => void handlePlaceOrderAndPay(false)}
                                className="w-full sm:w-auto px-7 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 transition-colors cursor-pointer"
                              >
                                Confirm {selectedEmiMonths}-Month EMI Plan
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 6. CASH ON DELIVERY (Flipkart 3-Digit Confirmation Pattern) */}
                    <div
                      className={
                        selectedGroup === 'COD'
                          ? 'bg-[#FAF5F0]/70 dark:bg-[#261E1B]'
                          : 'bg-[#FFFDFB] dark:bg-[#211A17]'
                      }
                    >
                      <button
                        type="button"
                        aria-expanded={selectedGroup === 'COD'}
                        onClick={() => {
                          setSelectedGroup('COD');
                          setPaymentError(null);
                        }}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              selectedGroup === 'COD'
                                ? 'border-[#8B6D62] dark:border-[#D6B8AA]'
                                : 'border-[#CBB5A7]'
                            }`}
                          >
                            {selectedGroup === 'COD' && (
                              <span className="w-2 h-2 rounded-full bg-[#8B6D62] dark:bg-[#D6B8AA]" />
                            )}
                          </span>
                          <Package className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                          <div>
                            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              Cash on Delivery (Pay at Doorstep)
                            </p>
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                              {evaluation.codEligible
                                ? 'Pay by cash or courier UPI scanner when your parcel arrives'
                                : 'Unavailable for custom / personalized gifts (30% UPI + 70% COD available)'}
                            </p>
                          </div>
                        </div>
                      </button>

                      {selectedGroup === 'COD' && (
                        <div className="px-5 pb-5 pt-1 space-y-4 text-xs">
                          {!evaluation.codEligible ? (
                            <div className="bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-3">
                              <p className="text-[#5E4942] dark:text-[#DFCFC6] leading-relaxed">
                                {evaluation.codBlockedReason ||
                                  'Personalized gifts and custom 3D gift boxes are crafted specifically for you and require online confirmation.'}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {evaluation.hybridEligible && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPaymentSchedule('HYBRID');
                                      setSelectedGroup('UPI');
                                    }}
                                    className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                                  >
                                    Switch to 30% UPI ({formatInr(evaluation.hybridDepositInr)}) + 70% COD
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPaymentSchedule('FULL');
                                    setSelectedGroup('UPI');
                                  }}
                                  className="px-4 py-2 text-xs font-semibold border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                                >
                                  Pay via UPI Instead
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <p className="text-[#5E4942] dark:text-[#DFCFC6]">
                                Enter the 3-digit verification code below to confirm your Cash on Delivery order of{' '}
                                <strong className="font-mono text-[#4A3731] dark:text-white">
                                  {formatInr(evaluation.grandTotalInr)}
                                </strong>
                                :
                              </p>
                              <div className="flex flex-wrap items-center gap-3">
                                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#4A3731] dark:bg-[#2E2420] text-white font-mono text-lg tracking-[0.28em] select-none">
                                  {codCode}
                                </div>
                                <button
                                  type="button"
                                  aria-label="Refresh 3-digit COD confirmation code"
                                  onClick={() => {
                                    setCodCode(generateCodVerificationCode());
                                    setCodInput('');
                                  }}
                                  className="p-2 rounded-xl border border-[#E8DDD3] dark:border-[#3D312C] text-[#786259] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                                >
                                  <RefreshCw className="w-4 h-4" />
                                </button>
                                <input
                                  id="co-cod-captcha"
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={3}
                                  aria-label="Enter 3-digit COD verification code"
                                  value={codInput}
                                  onChange={(e) => setCodInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
                                  placeholder="Enter code"
                                  className="w-32 px-3.5 py-2 text-sm font-mono bg-[#FFFDFB] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={processingState.active}
                                onClick={() => void handlePlaceOrderAndPay(false)}
                                className="w-full sm:w-auto px-7 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 transition-colors cursor-pointer"
                              >
                                Confirm Cash on Delivery Order ({formatInr(evaluation.grandTotalInr)})
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT 4 COLUMNS: Sticky Price Details & Buyer Protection Sidebar */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#786259] dark:text-[#C9B7AE]">
                  Price Details
                </h2>
              </div>

              <div className="p-5 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#5E4942] dark:text-[#DFCFC6]">
                    Price ({totalItemCount} {totalItemCount === 1 ? 'item' : 'items'})
                  </span>
                  <span className="font-mono tabular-nums font-medium">
                    {formatInr(evaluation.subtotalInr)}
                  </span>
                </div>

                {saturdayDiscount.discountInr > 0 && (
                  <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Saturday Deal ({saturdayDiscount.promoCode})
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      −{formatInr(saturdayDiscount.discountInr)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-[#5E4942] dark:text-[#DFCFC6]">Delivery Charges</span>
                  {evaluation.activeShippingFeeInr === 0 ? (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      FREE
                    </span>
                  ) : (
                    <span className="font-mono tabular-nums">
                      {formatInr(evaluation.activeShippingFeeInr)}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-[#786259] dark:text-[#C9B7AE]">
                  <span>GST &amp; Artisan Packaging</span>
                  <span>Included</span>
                </div>

                <div className="pt-3 border-t border-dashed border-[#DFCFC2] dark:border-[#3D312C] flex items-center justify-between text-base font-semibold">
                  <span>Total Payable</span>
                  <span className="font-mono tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                    {formatInr(evaluation.grandTotalInr)}
                  </span>
                </div>

                {effectivePaymentMethod === 'HYBRID_30_70' && (
                  <div className="bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-3 text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      <span>Pay Now (30% UPI)</span>
                      <span className="font-mono tabular-nums">{formatInr(amountPayableNowInr)}</span>
                    </div>
                    <div className="flex justify-between text-[#786259] dark:text-[#C9B7AE]">
                      <span>Pay Cash at Door (70%)</span>
                      <span className="font-mono tabular-nums">
                        {formatInr(codBalanceOnDeliveryInr)}
                      </span>
                    </div>
                  </div>
                )}

                {totalSavingsInr > 0 && (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-1">
                    You save {formatInr(totalSavingsInr)} on this order
                  </p>
                )}
              </div>
            </div>

            {/* Trust & RBI Security Guarantees */}
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 space-y-3 text-xs text-[#786259] dark:text-[#C9B7AE]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                    Safe &amp; Secure Payments.
                  </strong>{' '}
                  256-bit TLS encryption, PCI-DSS compliant Razorpay routing, and RBI Card Tokenization.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                    7-Day Transit Damage Replacement.
                  </strong>{' '}
                  Every parcel ships in drop-safe double-wall craft cartons with GPS doorstep accuracy.
                </p>
              </div>
              {gatewayMode === 'sandbox' && !backendReachable && (
                <p className="text-[11px] pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                  Running in Interactive Checkout Mode (static storefront preview — no real card charge occurs).
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
