import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  LogOut,
  MapPin,
  Navigation,
  Package,
  Phone,
  Plus,
  PlusCircle,
  Shield,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatInr, isValidIndianPincode } from '../domain/commerce';
import {
  buildGoogleMapsPinUrl,
  formatFullDeliveryAddress,
  normalizeIndianPhone,
  resolveIndiaPinHubCoordinates,
  sanitizeGalleryImages,
  STUDIO_IMAGE_PRESETS,
  validateDeliveryAddress,
  validateSafeImageUrl,
} from '../domain/addressAndMedia';
import { getOrderEnrichmentMeta } from '../domain/orderTracking';
import { AddressPinPicker } from './AddressPinPicker';
import { AdminDashboard } from './AdminDashboard';
import { FlipkartOrderDetailView } from './FlipkartOrderDetailView';
import { GoogleLogoMark } from './HandDrawnArt';
import type {
  DeliveryAddress,
  FulfillmentType,
  GiftBoxSizeSlot,
  OrderStatus,
  ProductCategory,
  Role,
  SavedAddressRecord,
} from '../domain/types';

interface MultiRoleWorkspaceProps {
  catalogCount: number;
  onOpenDocs: () => void;
}

export function MultiRoleWorkspace({ catalogCount, onOpenDocs }: MultiRoleWorkspaceProps) {
  const {
    user,
    isAuthenticated,
    isAdmin,
    isPrimaryAdmin,
    authMethod,
    otpVerified,
    profile,
    authReady,
    authError,
    clearAuthError,
    activeWorkspaceRole,
    setActiveWorkspaceRole,
    openAuthModal,
    signOutUser,
    orders,
    sellerProducts,
    savedAddresses,
    saveCustomerAddress,
    deleteCustomerAddress,
    setDefaultCustomerAddress,
    updateOrderStatusInFirestore,
    createSellerProduct,
    requestSellerOnboarding,
  } = useAuth();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder = selectedOrderId ? orders.find((o) => o.id === selectedOrderId) ?? null : null;

  // Customer Saved Address Book state
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState<DeliveryAddress>(() => {
    const hub = resolveIndiaPinHubCoordinates('400001');
    return {
      recipientName: profile?.displayName || user?.displayName || '',
      phone: '',
      alternatePhone: '',
      addressType: 'HOME',
      flatOrHouse: '',
      streetArea: '',
      landmark: '',
      locality: '',
      city: hub.city,
      state: hub.state,
      pincode: '400001',
      deliveryInstructions: '',
      lat: hub.lat,
      lng: hub.lng,
      pinSource: 'PINCODE_CENTER',
    };
  });
  const [addressFormErrors, setAddressFormErrors] = useState<
    Partial<Record<keyof DeliveryAddress, string>>
  >({});
  const [addressNotice, setAddressNotice] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);

  useEffect(() => {
    setSelectedOrderId(null);
  }, [activeWorkspaceRole]);

  // Seller SKU creation form state
  const [skuTitle, setSkuTitle] = useState('');
  const [skuSubtitle, setSkuSubtitle] = useState('');
  const [skuDescription, setSkuDescription] = useState('');
  const [skuImageUrl, setSkuImageUrl] = useState(STUDIO_IMAGE_PRESETS[0]?.url || '');
  const [skuGalleryText, setSkuGalleryText] = useState('');
  const [skuCategory, setSkuCategory] = useState<ProductCategory>('Keepsakes');
  const [skuPrice, setSkuPrice] = useState(799);
  const [skuWeightGrams, setSkuWeightGrams] = useState(350);
  const [skuMaterial, setSkuMaterial] = useState('');
  const [skuDimensions, setSkuDimensions] = useState('');
  const [skuCare, setSkuCare] = useState('');
  const [skuFulfillment, setSkuFulfillment] = useState<FulfillmentType>('MADE_TO_ORDER');
  const [skuLeadDays, setSkuLeadDays] = useState(4);
  const [skuSlot, setSkuSlot] = useState<GiftBoxSizeSlot>('SMALL');
  const [skuGiftBoxEligible, setSkuGiftBoxEligible] = useState(true);
  const [skuCustomizable, setSkuCustomizable] = useState(true);
  const [skuStock, setSkuStock] = useState(25);
  const [skuStatusMsg, setSkuStatusMsg] = useState<string | null>(null);
  const [skuErrorMsg, setSkuErrorMsg] = useState<string | null>(null);

  // Seller onboarding form state (synced cleanly when profile loads asynchronously)
  const [studioName, setStudioName] = useState(profile?.sellerStudioName || '');
  const [pickupPin, setPickupPin] = useState(profile?.pickupPincode || '302001');
  const studioEditedRef = useRef(false);
  const pinEditedRef = useRef(false);
  const [onboardingMsg, setOnboardingMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) {
      studioEditedRef.current = false;
      pinEditedRef.current = false;
      return;
    }
    if (!studioEditedRef.current && profile.sellerStudioName) {
      setStudioName(profile.sellerStudioName);
    }
    if (!pinEditedRef.current && profile.pickupPincode) {
      setPickupPin(profile.pickupPincode);
    }
  }, [profile]);

  const roles: Role[] = profile?.roles ?? ['CUSTOMER'];
  const isApprovedSeller = roles.includes('SELLER') && Boolean(profile?.sellerApproved);

  const openNewAddressForm = () => {
    const hub = resolveIndiaPinHubCoordinates('400001');
    setEditingAddressId(null);
    setAddressFormErrors({});
    setAddressNotice(null);
    setAddressDraft({
      recipientName: profile?.displayName || user?.displayName || '',
      phone: '',
      alternatePhone: '',
      addressType: 'HOME',
      flatOrHouse: '',
      streetArea: '',
      landmark: '',
      locality: '',
      city: hub.city,
      state: hub.state,
      pincode: '400001',
      deliveryInstructions: '',
      lat: hub.lat,
      lng: hub.lng,
      pinSource: 'PINCODE_CENTER',
    });
    setAddressFormOpen(true);
  };

  const openEditAddressForm = (addr: SavedAddressRecord) => {
    setEditingAddressId(addr.id);
    setAddressFormErrors({});
    setAddressNotice(null);
    setAddressDraft({
      recipientName: addr.recipientName,
      phone: normalizeIndianPhone(addr.phone).digits,
      alternatePhone: addr.alternatePhone || '',
      addressType: addr.addressType,
      flatOrHouse: addr.flatOrHouse,
      streetArea: addr.streetArea,
      landmark: addr.landmark,
      locality: addr.locality,
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      deliveryInstructions: addr.deliveryInstructions || '',
      lat: addr.lat,
      lng: addr.lng,
      pinSource: addr.pinSource,
    });
    setAddressFormOpen(true);
  };

  const handleSaveAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressFormErrors({});
    setAddressNotice(null);
    const check = validateDeliveryAddress(addressDraft);
    if (!check.valid || !check.sanitized) {
      setAddressFormErrors(check.errors);
      return;
    }
    setSavingAddress(true);
    try {
      await saveCustomerAddress(check.sanitized, {
        ...(editingAddressId ? { id: editingAddressId } : {}),
        isDefault: savedAddresses.length === 0,
      });
      setAddressFormOpen(false);
      setEditingAddressId(null);
      setAddressNotice('Delivery address & doorstep map pin saved.');
      window.setTimeout(() => setAddressNotice(null), 3000);
    } catch (err) {
      setAddressNotice(err instanceof Error ? err.message : 'Could not save address.');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleCreateSku = async (e: React.FormEvent) => {
    e.preventDefault();
    setSkuStatusMsg(null);
    setSkuErrorMsg(null);
    if (skuTitle.trim().length < 2) return;
    if (skuImageUrl.trim()) {
      const urlCheck = validateSafeImageUrl(skuImageUrl);
      if (!urlCheck.valid) {
        setSkuErrorMsg(urlCheck.error || 'Please choose a valid HTTPS or studio image URL.');
        return;
      }
    }
    const mediaResult = sanitizeGalleryImages(skuImageUrl, skuGalleryText);
    if (mediaResult.invalidEntries.length > 0) {
      setSkuErrorMsg(`Invalid gallery URL blocked: ${mediaResult.invalidEntries[0]}`);
      return;
    }
    await createSellerProduct({
      title: skuTitle,
      subtitle: skuSubtitle.trim() || undefined,
      description: skuDescription.trim() || undefined,
      imageUrl: mediaResult.primary,
      galleryImages: mediaResult.gallery,
      category: skuCategory,
      priceInr: skuPrice,
      weightGrams: skuWeightGrams,
      material: skuMaterial.trim() || undefined,
      dimensions: skuDimensions.trim() || undefined,
      careInstructions: skuCare.trim() || undefined,
      fulfillmentType: skuFulfillment,
      craftingLeadDays: skuFulfillment === 'READY_TO_SHIP' ? 1 : skuLeadDays,
      giftBoxEligible: skuGiftBoxEligible,
      giftBoxSizeSlot: skuSlot,
      isCustomizable: skuCustomizable,
      stockQty: skuStock,
    });
    setSkuTitle('');
    setSkuSubtitle('');
    setSkuDescription('');
    setSkuGalleryText('');
    setSkuMaterial('');
    setSkuDimensions('');
    setSkuCare('');
    setSkuStatusMsg('Item saved with photos and craft details and published live to the storefront.');
  };

  const handleRequestSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingMsg(null);
    if (studioName.trim().length < 2 || !isValidIndianPincode(pickupPin)) {
      setOnboardingMsg('Enter a studio name and valid 6-digit Indian pickup PIN.');
      return;
    }
    await requestSellerOnboarding(studioName, pickupPin);
    setOnboardingMsg('Workshop application received. A store admin will review and approve your seller role.');
  };

  return (
    <div className="bg-[#FAF5F0] dark:bg-[#161110] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-6xl mx-auto px-6 py-10 space-y-8">
        {/* Account & Multi-Role Switcher Header */}
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA] mb-1">
              {isAdmin
                ? 'Admin Control Center · Customer · Seller · Admin'
                : isApprovedSeller
                ? 'Your Maison de Petals Account · Customer · Seller Studio'
                : 'Your Maison de Petals Account · Orders & Delivery'}
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              {isAuthenticated ? `Hello, ${profile?.displayName || user?.displayName || 'Friend'}` : 'My Orders & Account'}
            </h1>
            <p className="text-sm text-[#786259] dark:text-[#C9B7AE] mt-1">
              {isAuthenticated
                ? `${profile?.email || user?.email || ''}${
                    isPrimaryAdmin
                      ? ' · Store Admin'
                      : isApprovedSeller
                      ? ' · Verified Craft Seller'
                      : ''
                  }${otpVerified ? ' · OTP Verified' : ''}${
                    authMethod ? ` (${authMethod.toUpperCase()})` : ''
                  }`
                : 'Sign in with Google, Password, GitHub, or 6-Digit OTP to track orders and view invoices.'}
            </p>
            {authError && (
              <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={clearAuthError}
                  aria-label="Dismiss sign-in notice"
                  className="p-0.5 rounded-full hover:bg-rose-200/60 dark:hover:bg-rose-900/60 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="text-xs text-[#786259] dark:text-[#C9B7AE]">Loading your account…</span>
            ) : isAuthenticated ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] shadow-xs cursor-pointer"
              >
                <GoogleLogoMark className="w-4 h-4 bg-white rounded-full p-0.5" />
                Login with Google / Password / OTP
              </button>
            )}
          </div>
        </div>

        {/* Multi-Role Workspace Tabs (Hidden for Customers & Guests — Seller & Admin panels only shown to approved Sellers & bapureradhika6@gmail.com) */}
        {(isApprovedSeller || isAdmin) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#E8DDD3] dark:border-[#3A2E29] pb-3">
            {(
              [
                { id: 'CUSTOMER' as const, label: 'My Orders', icon: User },
                { id: 'SELLER' as const, label: 'Seller Studio', icon: Store },
                ...(isAdmin
                  ? [
                      {
                        id: 'ADMIN' as const,
                        label: 'Admin Dashboard',
                        icon: Shield,
                      },
                    ]
                  : []),
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveWorkspaceRole(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-full transition-colors cursor-pointer ${
                    activeWorkspaceRole === tab.id
                      ? 'bg-[#8B6D62] text-white'
                      : 'bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* TAB 1: CUSTOMER ORDERS (Flipkart-Style Order List & Detail View) */}
        {activeWorkspaceRole === 'CUSTOMER' && (
          <div className="space-y-4">
            {selectedOrder ? (
              <FlipkartOrderDetailView
                order={selectedOrder}
                onBack={() => setSelectedOrderId(null)}
                canCancel
                onCancelOrder={(orderId) => updateOrderStatusInFirestore(orderId, 'CANCELLED')}
              />
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    Your Orders ({orders.length})
                  </h2>
                  <span className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                    {isAuthenticated
                      ? 'Signed in · Click any order for live tracking & invoice'
                      : 'Login with Google, Password, or OTP to sync orders across devices'}
                  </span>
                </div>

                {orders.length === 0 ? (
                  <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-10 text-center space-y-2">
                    <Package className="w-8 h-8 text-[#9B857B] mx-auto" />
                    <p className="font-display text-lg text-[#4A3731] dark:text-[#F9F2EC]">No orders yet</p>
                    <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
                      Pick a handmade gift or build a 3D box and place an order to see Flipkart-style tracking right here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {orders.map((order) => {
                      const meta = getOrderEnrichmentMeta(order.orderNumber);
                      const thumb = meta?.itemsSnapshot?.[0]?.imageUrl;
                      return (
                        <div
                          key={order.id}
                          className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] hover:border-[#C4A295] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors"
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={order.itemSummary}
                                className="w-16 h-16 rounded-xl object-cover bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
                              />
                            ) : (
                              <div className="w-16 h-16 rounded-xl bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] flex items-center justify-center shrink-0">
                                <Package className="w-6 h-6 text-[#8B6D62] dark:text-[#D6B8AA]" />
                              </div>
                            )}
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#786259] dark:text-[#C9B7AE]">
                                <span className="font-mono font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                  {order.orderNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{order.createdAtLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                                    order.status === 'DELIVERED'
                                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                      : order.status === 'CANCELLED'
                                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                      : 'bg-[#F4ECE4] dark:bg-[#2E2420] text-[#8B6D62] dark:text-[#E5C9BC]'
                                  }`}
                                >
                                  {order.status}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>PIN {order.destPincode}</span>
                              </div>
                              <p className="text-sm font-medium text-[#4A3731] dark:text-[#F9F2EC] truncate">
                                {order.itemSummary}
                              </p>
                              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                                {order.estimatedDeliveryText} · Paid {formatInr(order.upfrontPaidInr)}
                                {order.codBalanceInr > 0
                                  ? `, Cash on Delivery ${formatInr(order.codBalanceInr)}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <span className="font-mono text-base font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] mr-1">
                              {formatInr(order.totalInr)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedOrderId(order.id)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                            >
                              View Order Details
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            {order.status === 'CONFIRMED' && (
                              <button
                                type="button"
                                onClick={() => void updateOrderStatusInFirestore(order.id, 'CANCELLED')}
                                className="px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Saved Doorstep Delivery Addresses & Interactive Map Pin Book */}
                <div className="pt-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                        Saved Delivery Addresses ({savedAddresses.length})
                      </h2>
                      <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                        Pin your exact doorstep once for faster, zero-confusion Indian courier deliveries.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => (addressFormOpen ? setAddressFormOpen(false) : openNewAddressForm())}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {addressFormOpen ? 'Close Address Form' : 'Pin New Address'}
                    </button>
                  </div>

                  {addressNotice && (
                    <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{addressNotice}</span>
                    </div>
                  )}

                  {addressFormOpen && (
                    <form
                      onSubmit={(e) => void handleSaveAddressSubmit(e)}
                      className="space-y-3"
                      noValidate
                    >
                      <AddressPinPicker
                        value={addressDraft}
                        onChange={(next) => {
                          setAddressDraft(next);
                          if (Object.keys(addressFormErrors).length > 0) {
                            setAddressFormErrors({});
                          }
                        }}
                        errors={addressFormErrors}
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAddressFormOpen(false)}
                          className="px-4 py-2 text-xs font-medium border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingAddress}
                          className="px-5 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer"
                        >
                          {savingAddress
                            ? 'Saving Address…'
                            : editingAddressId
                            ? 'Update Pinned Address'
                            : 'Save Doorstep Address'}
                        </button>
                      </div>
                    </form>
                  )}

                  {savedAddresses.length === 0 ? (
                    <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-6 text-center space-y-2">
                      <MapPin className="w-7 h-7 text-[#9B857B] mx-auto" />
                      <p className="text-sm font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                        No saved doorstep addresses yet
                      </p>
                      <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                        Save your home or office address with a verified map pin for 1-tap checkout.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {savedAddresses.map((addr) => (
                        <div
                          key={addr.id}
                          className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                {addr.recipientName}
                              </span>
                              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#F4ECE4] dark:bg-[#2E2420] text-[#8B6D62] dark:text-[#E5C9BC]">
                                {addr.addressType}
                              </span>
                              {addr.isDefault && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                  Default
                                </span>
                              )}
                            </div>
                            {buildGoogleMapsPinUrl(addr.lat, addr.lng) && (
                              <a
                                href={buildGoogleMapsPinUrl(addr.lat, addr.lng) ?? undefined}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline shrink-0"
                              >
                                Open Pin
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>

                          <p className="text-[#4A3731] dark:text-[#E5D7CE] leading-relaxed">
                            {formatFullDeliveryAddress(addr)}
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE]">
                            <span className="font-medium">Landmark:</span> {addr.landmark}
                          </p>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3" /> +91 {addr.phone}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400">
                              <Navigation className="w-3 h-3" />
                              {addr.lat.toFixed(5)}, {addr.lng.toFixed(5)}
                            </span>
                          </div>
                          {addr.deliveryInstructions && (
                            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] italic">
                              Note: {addr.deliveryInstructions}
                            </p>
                          )}

                          <div className="pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center gap-2">
                            {!addr.isDefault && (
                              <button
                                type="button"
                                onClick={() => void setDefaultCustomerAddress(addr.id)}
                                className="px-3 py-1 text-[11px] font-medium border border-[#E8DDD3] dark:border-[#3D312C] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditAddressForm(addr)}
                              className="px-3 py-1 text-[11px] font-medium border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                            >
                              Edit / Re-pin
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteCustomerAddress(addr.id)}
                              aria-label={`Delete saved address for ${addr.recipientName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer ml-auto"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: SELLER STUDIO (Strictly approved Sellers or Admin only; never shown to Customers) */}
        {activeWorkspaceRole === 'SELLER' && (isApprovedSeller || isAdmin) && (
          <div className="space-y-6">
            {!isAuthenticated ? (
              <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-8 text-center space-y-3">
                <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
                  Sign In to Open Seller Studio
                </p>
                <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
                  Indian craft makers can apply to sell, add their handmade products, and manage orders here.
                </p>
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                >
                  <GoogleLogoMark className="w-4 h-4 bg-white rounded-full p-0.5" />
                  Open Login Window
                </button>
              </div>
            ) : !isApprovedSeller && !isAdmin ? (
              <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-8 max-w-xl space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Apply to Sell Your Handmade Crafts
                </h2>
                <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
                  Right now you are signed in as a <strong className="text-[#4A3731] dark:text-[#F9F2EC]">Customer</strong>.
                  Share your workshop name and 6-digit pickup pin code so our team can approve your seller account.
                </p>
                <form onSubmit={handleRequestSeller} className="space-y-3">
                  <div>
                    <label htmlFor="seller-studio-name" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                      Your Shop / Workshop Name
                    </label>
                    <input
                      id="seller-studio-name"
                      type="text"
                      required
                      value={studioName}
                      onChange={(e) => {
                        studioEditedRef.current = true;
                        setStudioName(e.target.value);
                      }}
                      placeholder="e.g. Udaipur Clay Craft House"
                      className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                    />
                  </div>
                  <div>
                    <label htmlFor="seller-pickup-pin" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                      6-Digit Pickup Pin Code (Where Couriers Collect Boxes)
                    </label>
                    <input
                      id="seller-pickup-pin"
                      type="text"
                      maxLength={6}
                      required
                      value={pickupPin}
                      onChange={(e) => {
                        pinEditedRef.current = true;
                        setPickupPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                  >
                    Send Seller Request
                  </button>
                  {onboardingMsg && <p className="text-xs text-[#8B6D62] dark:text-[#D6B8AA]">{onboardingMsg}</p>}
                </form>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Create Seller Item */}
                <form
                  onSubmit={handleCreateSku}
                  className="lg:col-span-5 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-[#8B6D62] dark:text-[#D6B8AA]">
                    <PlusCircle className="w-4 h-4" />
                    <h2 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      Add a New Handmade Item
                    </h2>
                  </div>

                  <div>
                    <label htmlFor="sku-title" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                      Item Name
                    </label>
                    <input
                      id="sku-title"
                      type="text"
                      required
                      value={skuTitle}
                      onChange={(e) => setSkuTitle(e.target.value)}
                      placeholder="e.g. Hand-Painted Blue Pottery Trinket Tray"
                      className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                    />
                  </div>

                  <div>
                    <label htmlFor="sku-subtitle" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                      Short Subtitle (optional)
                    </label>
                    <input
                      id="sku-subtitle"
                      type="text"
                      maxLength={120}
                      value={skuSubtitle}
                      onChange={(e) => setSkuSubtitle(e.target.value)}
                      placeholder="e.g. Hand-glazed ceramic tray with gold rim"
                      className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                    />
                  </div>

                  {/* Primary Photo URL + Safe Preview + Studio Presets */}
                  <div className="space-y-2">
                    <label htmlFor="sku-image-url" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE]">
                      Product Photo (HTTPS URL or Studio Preset)
                    </label>
                    <div className="flex items-center gap-2.5">
                      {skuImageUrl && validateSafeImageUrl(skuImageUrl).valid ? (
                        <img
                          src={skuImageUrl}
                          alt="Product preview"
                          className="w-12 h-12 rounded-lg object-cover border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] flex items-center justify-center shrink-0">
                          <ImageIcon className="w-4 h-4 text-[#9B857B]" />
                        </div>
                      )}
                      <input
                        id="sku-image-url"
                        type="text"
                        value={skuImageUrl}
                        onChange={(e) => setSkuImageUrl(e.target.value)}
                        placeholder="https://... or select a studio photo below"
                        className="flex-1 px-3 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {STUDIO_IMAGE_PRESETS.slice(0, 10).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSkuImageUrl(preset.url)}
                          title={preset.label}
                          className={`w-10 h-10 rounded-lg overflow-hidden border shrink-0 cursor-pointer ${
                            skuImageUrl === preset.url
                              ? 'border-[#8B6D62] ring-2 ring-[#8B6D62]'
                              : 'border-[#E8DDD3] dark:border-[#3D312C] opacity-80 hover:opacity-100'
                          }`}
                        >
                          <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="sku-gallery" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                      Extra Gallery Photo URLs (comma-separated, up to 5)
                    </label>
                    <input
                      id="sku-gallery"
                      type="text"
                      value={skuGalleryText}
                      onChange={(e) => setSkuGalleryText(e.target.value)}
                      placeholder="https://... , https://..."
                      className="w-full px-3 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                    />
                  </div>

                  <div>
                    <label htmlFor="sku-desc" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                      Item Description
                    </label>
                    <textarea
                      id="sku-desc"
                      rows={2}
                      maxLength={500}
                      value={skuDescription}
                      onChange={(e) => setSkuDescription(e.target.value)}
                      placeholder="Describe the craftsmanship, fragrance, or finish…"
                      className="w-full px-3 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sku-cat" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        Category
                      </label>
                      <select
                        id="sku-cat"
                        value={skuCategory}
                        onChange={(e) => setSkuCategory(e.target.value as ProductCategory)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      >
                        <option>Bouquets</option>
                        <option>Crochet</option>
                        <option>Ceramics &amp; Candles</option>
                        <option>Hampers</option>
                        <option>Keepsakes</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sku-price" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        Price (₹)
                      </label>
                      <input
                        id="sku-price"
                        type="number"
                        min={49}
                        max={500000}
                        value={skuPrice}
                        onChange={(e) => setSkuPrice(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sku-fulfill" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        How Is It Made?
                      </label>
                      <select
                        id="sku-fulfill"
                        value={skuFulfillment}
                        onChange={(e) => setSkuFulfillment(e.target.value as FulfillmentType)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      >
                        <option value="READY_TO_SHIP">Ready to Send (1 day)</option>
                        <option value="MADE_TO_ORDER">Made Fresh on Order</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sku-lead" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        Days to Make
                      </label>
                      <input
                        id="sku-lead"
                        type="number"
                        min={1}
                        max={30}
                        disabled={skuFulfillment === 'READY_TO_SHIP'}
                        value={skuFulfillment === 'READY_TO_SHIP' ? 1 : skuLeadDays}
                        onChange={(e) => setSkuLeadDays(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg disabled:bg-[#F4ECE4] dark:disabled:bg-[#1A1412]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label htmlFor="sku-slot" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        Box Size
                      </label>
                      <select
                        id="sku-slot"
                        value={skuSlot}
                        onChange={(e) => setSkuSlot(e.target.value as GiftBoxSizeSlot)}
                        className="w-full px-2.5 py-2 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      >
                        <option value="TINY">TINY (1)</option>
                        <option value="SMALL">SMALL (1)</option>
                        <option value="MEDIUM">MEDIUM (2)</option>
                        <option value="LARGE">LARGE (3)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sku-stock" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        Stock Qty
                      </label>
                      <input
                        id="sku-stock"
                        type="number"
                        min={0}
                        max={10000}
                        value={skuStock}
                        onChange={(e) => setSkuStock(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="sku-weight" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                        Weight (g)
                      </label>
                      <input
                        id="sku-weight"
                        type="number"
                        min={20}
                        max={20000}
                        value={skuWeightGrams}
                        onChange={(e) => setSkuWeightGrams(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      maxLength={120}
                      value={skuMaterial}
                      onChange={(e) => setSkuMaterial(e.target.value)}
                      placeholder="Materials (e.g. Satin ribbon, Soy wax)"
                      aria-label="Product materials"
                      className="px-3 py-1.5 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={skuDimensions}
                      onChange={(e) => setSkuDimensions(e.target.value)}
                      placeholder="Dimensions (e.g. 18 × 12 × 6 cm)"
                      aria-label="Product dimensions"
                      className="px-3 py-1.5 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    value={skuCare}
                    onChange={(e) => setSkuCare(e.target.value)}
                    placeholder="Care instructions (e.g. Keep dry, wipe gently with soft cloth)"
                    aria-label="Care instructions"
                    className="w-full px-3 py-1.5 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />

                  <div className="flex flex-wrap items-center gap-5 text-xs text-[#4A3731] dark:text-[#E5D7CE]">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={skuGiftBoxEligible}
                        onChange={(e) => setSkuGiftBoxEligible(e.target.checked)}
                        className="accent-[#8B6D62]"
                      />
                      Can go inside Gift Box
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={skuCustomizable}
                        onChange={(e) => setSkuCustomizable(e.target.checked)}
                        className="accent-[#8B6D62]"
                      />
                      Custom made (Pay online only)
                    </label>
                  </div>

                  {skuErrorMsg && (
                    <p className="text-xs text-rose-700 dark:text-rose-400">{skuErrorMsg}</p>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                  >
                    Publish Item to Store
                  </button>

                  {skuStatusMsg && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {skuStatusMsg}
                    </p>
                  )}
                </form>

                {/* Seller Fulfillment Queue */}
                <div className="lg:col-span-7 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-6 space-y-4">
                  {selectedOrder ? (
                    <FlipkartOrderDetailView
                      order={selectedOrder}
                      onBack={() => setSelectedOrderId(null)}
                      canManageStatus
                      onUpdateStatus={(orderId, nextStatus) =>
                        updateOrderStatusInFirestore(orderId, nextStatus)
                      }
                    />
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                          Orders to Make &amp; Send ({orders.length})
                        </h2>
                        <span className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                          Your Listed Items: {sellerProducts.length}
                        </span>
                      </div>

                      {orders.length === 0 ? (
                        <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
                          When customers order your handmade pieces, they will show up right here so you can update crafting and delivery status.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {orders.map((order) => (
                            <div
                              key={order.id}
                              className="border border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0] dark:bg-[#2B221E] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="text-xs space-y-1">
                                <p className="font-mono font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                  {order.orderNumber} · {order.status}
                                </p>
                                <p className="text-[#4A3731] dark:text-[#E5D7CE]">{order.itemSummary}</p>
                                <p className="text-[#786259] dark:text-[#C9B7AE]">{order.estimatedDeliveryText}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrderId(order.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-full hover:bg-[#8B6D62] hover:text-white cursor-pointer"
                                >
                                  Inspect
                                </button>
                                {order.status !== 'DELIVERED' &&
                                  order.status !== 'CANCELLED' &&
                                  (['CRAFTING', 'SHIPPED', 'DELIVERED'] as OrderStatus[]).map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={order.status === st}
                                      onClick={() => void updateOrderStatusInFirestore(order.id, st)}
                                      className="px-2.5 py-1 text-[11px] font-medium border border-[#E8DDD3] dark:border-[#3D312C] rounded-full bg-[#FFFDFB] dark:bg-[#211A17] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#8B6D62] hover:text-white disabled:opacity-40 cursor-pointer"
                                    >
                                      {st}
                                    </button>
                                  ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ADMIN DASHBOARD (STRICTLY bapureradhika6@gmail.com ONLY) */}
        {activeWorkspaceRole === 'ADMIN' && isAdmin && (
          <AdminDashboard catalogCount={catalogCount} onOpenDocs={onOpenDocs} />
        )}
      </div>
    </div>
  );
}
