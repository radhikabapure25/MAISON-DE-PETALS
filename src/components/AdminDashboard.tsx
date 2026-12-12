import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { INITIAL_CATALOG } from '../domain/catalog';
import {
  fetchAdminSystemHealth,
  fetchPaymentGatewayStatus,
  type AdminHealthCheckItem,
  type AdminSystemHealthReport,
} from '../domain/apiClient';
import {
  buildGoogleMapsPinUrl,
  formatFullDeliveryAddress,
  sanitizeGalleryImages,
  STUDIO_IMAGE_PRESETS,
  validateSafeImageUrl,
} from '../domain/addressAndMedia';
import {
  buildOrdersCsv,
  getOrderEnrichmentMeta,
  mergeCatalogWithAdminProducts,
} from '../domain/orderTracking';
import { downloadOrderInvoicePdf } from '../domain/invoicePdf';
import {
  formatInr,
  isStrictAdminEmail,
  isValidIndianPincode,
  PRIMARY_ADMIN_EMAIL,
} from '../domain/commerce';
import { AdminProductMediaPicker } from './AdminProductMediaPicker';
import { FlipkartOrderDetailView } from './FlipkartOrderDetailView';
import type {
  CorporateQuoteRecord,
  FulfillmentType,
  GiftBoxSizeSlot,
  OrderRecord,
  OrderStatus,
  Product,
  ProductCategory,
} from '../domain/types';

interface AdminDashboardProps {
  catalogCount: number;
  onOpenDocs: () => void;
}

type AdminSection = 'products' | 'orders' | 'users' | 'quotes' | 'health' | 'policy';

const CATEGORIES: ProductCategory[] = [
  'Bouquets',
  'Crochet',
  'Ceramics & Candles',
  'Hampers',
  'Keepsakes',
];

const ORDER_STATUSES: OrderStatus[] = [
  'CONFIRMED',
  'CRAFTING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

const QUOTE_STATUSES: CorporateQuoteRecord['status'][] = [
  'NEW',
  'REVIEWING',
  'QUOTED',
  'CLOSED',
];

export function AdminDashboard({ catalogCount, onOpenDocs }: AdminDashboardProps) {
  const {
    user,
    isAdmin,
    isPrimaryAdmin,
    isCloudAdminSynced,
    signInWithGoogle,
    profile,
    orders,
    quotes,
    sellerProducts,
    allUsers,
    storePolicy,
    createSellerProduct,
    updateAdminProduct,
    deleteAdminProduct,
    createAdminOrder,
    updateAdminOrder,
    deleteAdminOrder,
    approveSellerRole,
    updateAdminUser,
    deleteAdminUser,
    updateCorporateQuoteStatus,
    updateAdminCorporateQuote,
    deleteAdminCorporateQuote,
    updateStorePolicy,
  } = useAuth();

  const [section, setSection] = useState<AdminSection>('products');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // --- Products CRUD State (Built-in 20 Catalog + Custom SKUs) ---
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState<'ALL' | ProductCategory>('ALL');
  const [productVisibilityFilter, setProductVisibilityFilter] = useState<'ALL' | 'PUBLISHED' | 'HIDDEN'>('ALL');
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const [newProdTitle, setNewProdTitle] = useState('');
  const [newProdSubtitle, setNewProdSubtitle] = useState('');
  const [newProdDescription, setNewProdDescription] = useState('');
  const [newProdImageUrl, setNewProdImageUrl] = useState(STUDIO_IMAGE_PRESETS[0]?.url || '');
  const [newProdGalleryImages, setNewProdGalleryImages] = useState<string[]>(
    STUDIO_IMAGE_PRESETS[0]?.url ? [STUDIO_IMAGE_PRESETS[0].url] : []
  );
  const [newProdCategory, setNewProdCategory] = useState<ProductCategory>('Keepsakes');
  const [newProdPrice, setNewProdPrice] = useState(899);
  const [newProdVariantLabel, setNewProdVariantLabel] = useState('Standard');
  const [newProdWeightGrams, setNewProdWeightGrams] = useState(350);
  const [newProdPickupPin, setNewProdPickupPin] = useState('302001');
  const [newProdMaterial, setNewProdMaterial] = useState('');
  const [newProdDimensions, setNewProdDimensions] = useState('');
  const [newProdCare, setNewProdCare] = useState('');
  const [newProdFulfillment, setNewProdFulfillment] = useState<FulfillmentType>('MADE_TO_ORDER');
  const [newProdLeadDays, setNewProdLeadDays] = useState(3);
  const [newProdSlot, setNewProdSlot] = useState<GiftBoxSizeSlot>('SMALL');
  const [newProdBoxEligible, setNewProdBoxEligible] = useState(true);
  const [newProdCustomizable, setNewProdCustomizable] = useState(true);
  const [newProdStock, setNewProdStock] = useState(25);

  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editProdForm, setEditProdForm] = useState<{
    title: string;
    subtitle: string;
    description: string;
    imageUrl: string;
    galleryImages: string[];
    category: ProductCategory;
    priceInr: number;
    variantLabel: string;
    weightGrams: number;
    pickupPincode: string;
    material: string;
    dimensions: string;
    careInstructions: string;
    fulfillmentType: FulfillmentType;
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: GiftBoxSizeSlot;
    isCustomizable: boolean;
    stockQty: number;
    active: boolean;
  } | null>(null);

  // --- Orders CRUD State ---
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [inspectingOrderId, setInspectingOrderId] = useState<string | null>(null);
  const [showCreateOrder, setShowCreateOrder] = useState(false);
  const [newOrderCustomer, setNewOrderCustomer] = useState('');
  const [newOrderPin, setNewOrderPin] = useState('560001');
  const [newOrderSummary, setNewOrderSummary] = useState('');
  const [newOrderCount, setNewOrderCount] = useState(1);
  const [newOrderTotal, setNewOrderTotal] = useState(1499);
  const [newOrderMethod, setNewOrderMethod] = useState<OrderRecord['paymentMethod']>('PREPAID_RAZORPAY');
  const [newOrderStatus, setNewOrderStatus] = useState<OrderStatus>('CONFIRMED');
  const [newOrderEta, setNewOrderEta] = useState('Arrives in 4–5 business days');
  const [newOrderCustom, setNewOrderCustom] = useState(false);

  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editOrderForm, setEditOrderForm] = useState<{
    customerName: string;
    destPincode: string;
    estimatedDeliveryText: string;
    status: OrderStatus;
  } | null>(null);

  // --- Users CRUD State ---
  const [userSearch, setUserSearch] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserForm, setEditUserForm] = useState<{
    displayName: string;
    sellerStudioName: string;
    pickupPincode: string;
    sellerApproved: boolean;
  } | null>(null);

  // --- Quotes CRUD State ---
  const [quoteSearch, setQuoteSearch] = useState('');
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [editQuoteForm, setEditQuoteForm] = useState<{
    companyName: string;
    contactName: string;
    occasion: string;
    quantity: number;
    budgetPerBoxInr: number;
    deliveryPincode: string;
    notes: string;
    status: CorporateQuoteRecord['status'];
  } | null>(null);

  // --- Store Policy Form State (synced live when Firestore / local policy loads) ---
  const [policyAllowHybrid, setPolicyAllowHybrid] = useState(storePolicy.allowHybridDeposit);
  const [policyMinOrder, setPolicyMinOrder] = useState(storePolicy.hybridMinOrderInr);
  const [policyDepositPct, setPolicyDepositPct] = useState(storePolicy.hybridDepositPercent);
  const [policyFreeShipping, setPolicyFreeShipping] = useState(storePolicy.freeShippingThresholdInr);
  const [gatewayDiag, setGatewayDiag] = useState<{
    mode: 'live' | 'sandbox';
    backendReachable: boolean;
  } | null>(null);
  const [healthReport, setHealthReport] = useState<AdminSystemHealthReport | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const runHealthChecks = useCallback(async (liveProbes: boolean = true) => {
    setHealthLoading(true);
    try {
      const report = await fetchAdminSystemHealth(liveProbes);
      setHealthReport(report);
    } catch (err) {
      console.error('[Admin System Health Exception]', err);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    setPolicyAllowHybrid(storePolicy.allowHybridDeposit);
    setPolicyMinOrder(storePolicy.hybridMinOrderInr);
    setPolicyDepositPct(storePolicy.hybridDepositPercent);
    setPolicyFreeShipping(storePolicy.freeShippingThresholdInr);
  }, [storePolicy]);

  useEffect(() => {
    void runHealthChecks(false);
  }, [runHealthChecks]);

  useEffect(() => {
    if (section === 'health') {
      void runHealthChecks(true);
    }
  }, [section, runHealthChecks]);

  useEffect(() => {
    if (section !== 'policy') return;
    let active = true;
    void fetchPaymentGatewayStatus().then((status) => {
      if (active) setGatewayDiag(status);
    });
    return () => {
      active = false;
    };
  }, [section]);


  const flash = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'CANCELLED')
        .reduce((sum, o) => sum + o.totalInr, 0),
    [orders]
  );

  const builtInIds = useMemo(() => new Set(INITIAL_CATALOG.map((p) => p.id)), []);
  const overriddenBuiltInIds = useMemo(
    () => new Set(sellerProducts.filter((p) => builtInIds.has(p.id)).map((p) => p.id)),
    [sellerProducts, builtInIds]
  );

  // Full store catalog (all 20 built-in items merged with live Admin edits/hides + newly created SKUs)
  const allManagedProducts = useMemo(
    () => mergeCatalogWithAdminProducts(INITIAL_CATALOG, sellerProducts, { includeHidden: true }),
    [sellerProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return allManagedProducts.filter((p) => {
      if (productCategoryFilter !== 'ALL' && p.category !== productCategoryFilter) return false;
      if (productVisibilityFilter === 'PUBLISHED' && !p.active) return false;
      if (productVisibilityFilter === 'HIDDEN' && p.active) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sellerName.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [allManagedProducts, productSearch, productCategoryFilter, productVisibilityFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'ALL' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.itemSummary.toLowerCase().includes(q) ||
        o.destPincode.includes(q) ||
        (o.deliveryAddress?.phone?.includes(q) ?? false) ||
        (o.deliveryAddress?.city?.toLowerCase().includes(q) ?? false) ||
        (o.deliveryAddress?.streetArea?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return allUsers;
    return allUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.sellerStudioName?.toLowerCase().includes(q) ?? false)
    );
  }, [allUsers, userSearch]);

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    if (!q) return quotes;
    return quotes.filter(
      (item) =>
        item.companyName.toLowerCase().includes(q) ||
        item.contactName.toLowerCase().includes(q) ||
        item.occasion.toLowerCase().includes(q)
    );
  }, [quotes, quoteSearch]);

  // Strict single-email Admin guard: never expose any admin markup to customers, guests, or sellers
  if (!isAdmin || !isPrimaryAdmin || !isStrictAdminEmail(user?.email ?? profile?.email)) {
    return null;
  }

  // --- Handlers ---
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newProdTitle.trim().length < 2) {
      flash('err', 'Product title must be at least 2 characters.');
      return;
    }
    if (newProdPrice < 49 || newProdPrice > 500000) {
      flash('err', 'Price must be between ₹49 and ₹5,00,000.');
      return;
    }
    if (newProdImageUrl.trim()) {
      const imgCheck = validateSafeImageUrl(newProdImageUrl);
      if (!imgCheck.valid) {
        flash('err', imgCheck.error || 'Please provide a valid HTTPS or studio image URL.');
        return;
      }
    }
    if (newProdPickupPin.trim() && !isValidIndianPincode(newProdPickupPin.trim())) {
      flash('err', 'Pickup PIN must be a valid 6-digit Indian PIN code.');
      return;
    }
    const mediaResult = sanitizeGalleryImages(newProdImageUrl, newProdGalleryImages);
    if (mediaResult.invalidEntries.length > 0) {
      flash('err', `Blocked unsafe gallery URL: ${mediaResult.invalidEntries[0]}`);
      return;
    }
    try {
      await createSellerProduct({
        title: newProdTitle,
        subtitle: newProdSubtitle.trim() || undefined,
        description: newProdDescription.trim() || undefined,
        imageUrl: mediaResult.primary,
        galleryImages: mediaResult.gallery,
        category: newProdCategory,
        priceInr: newProdPrice,
        variantLabel: newProdVariantLabel.trim() || 'Standard',
        weightGrams: newProdWeightGrams,
        pickupPincode: newProdPickupPin.trim() || '302001',
        material: newProdMaterial.trim() || undefined,
        dimensions: newProdDimensions.trim() || undefined,
        careInstructions: newProdCare.trim() || undefined,
        fulfillmentType: newProdFulfillment,
        craftingLeadDays: newProdFulfillment === 'READY_TO_SHIP' ? 1 : newProdLeadDays,
        giftBoxEligible: newProdBoxEligible,
        giftBoxSizeSlot: newProdSlot,
        isCustomizable: newProdCustomizable,
        stockQty: newProdStock,
      });
      setNewProdTitle('');
      setNewProdSubtitle('');
      setNewProdDescription('');
      setNewProdImageUrl(STUDIO_IMAGE_PRESETS[0]?.url || '');
      setNewProdGalleryImages(STUDIO_IMAGE_PRESETS[0]?.url ? [STUDIO_IMAGE_PRESETS[0].url] : []);
      setNewProdMaterial('');
      setNewProdDimensions('');
      setNewProdCare('');
      setShowCreateProduct(false);
      flash('ok', 'Studio product created with photos and details and added to catalog.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not create product.');
    }
  };

  const startEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setEditProdForm({
      title: p.title,
      subtitle: p.subtitle || '',
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      galleryImages:
        p.galleryImages && p.galleryImages.length > 0
          ? p.galleryImages
          : p.imageUrl
          ? [p.imageUrl]
          : [],
      category: p.category,
      priceInr: p.variants[0]?.priceInr ?? 799,
      variantLabel: p.variants[0]?.label || 'Standard',
      weightGrams: p.variants[0]?.weightGrams ?? 350,
      pickupPincode: p.pickupPincode || '302001',
      material: p.material || '',
      dimensions: p.dimensions || '',
      careInstructions: p.careInstructions || '',
      fulfillmentType: p.fulfillmentType,
      craftingLeadDays: p.craftingLeadDays,
      giftBoxEligible: p.giftBoxEligible,
      giftBoxSizeSlot: p.giftBoxSizeSlot,
      isCustomizable: p.isCustomizable,
      stockQty: p.variants[0]?.stockQty ?? 10,
      active: p.active,
    });
  };

  const handleSaveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProductId || !editProdForm) return;
    if (editProdForm.title.trim().length < 2) {
      flash('err', 'Product title must be at least 2 characters.');
      return;
    }
    if (editProdForm.imageUrl.trim()) {
      const imgCheck = validateSafeImageUrl(editProdForm.imageUrl);
      if (!imgCheck.valid) {
        flash('err', imgCheck.error || 'Please provide a valid HTTPS or studio image URL.');
        return;
      }
    }
    if (editProdForm.pickupPincode.trim() && !isValidIndianPincode(editProdForm.pickupPincode.trim())) {
      flash('err', 'Pickup PIN must be a valid 6-digit Indian PIN code.');
      return;
    }
    const mediaResult = sanitizeGalleryImages(editProdForm.imageUrl, editProdForm.galleryImages);
    if (mediaResult.invalidEntries.length > 0) {
      flash('err', `Blocked unsafe gallery URL: ${mediaResult.invalidEntries[0]}`);
      return;
    }
    try {
      await updateAdminProduct(editingProductId, {
        title: editProdForm.title,
        subtitle: editProdForm.subtitle.trim() || undefined,
        description: editProdForm.description.trim() || undefined,
        imageUrl: mediaResult.primary,
        galleryImages: mediaResult.gallery,
        category: editProdForm.category,
        priceInr: editProdForm.priceInr,
        variantLabel: editProdForm.variantLabel.trim() || 'Standard',
        weightGrams: editProdForm.weightGrams,
        pickupPincode: editProdForm.pickupPincode.trim() || '302001',
        material: editProdForm.material.trim() || undefined,
        dimensions: editProdForm.dimensions.trim() || undefined,
        careInstructions: editProdForm.careInstructions.trim() || undefined,
        fulfillmentType: editProdForm.fulfillmentType,
        craftingLeadDays: editProdForm.craftingLeadDays,
        giftBoxEligible: editProdForm.giftBoxEligible,
        giftBoxSizeSlot: editProdForm.giftBoxSizeSlot,
        isCustomizable: editProdForm.isCustomizable,
        stockQty: editProdForm.stockQty,
        active: editProdForm.active,
      });
      setEditingProductId(null);
      setEditProdForm(null);
      flash('ok', 'Product photos and details updated live.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update product.');
    }
  };

  const handleToggleProductActive = async (p: Product) => {
    try {
      await updateAdminProduct(p.id, {
        title: p.title,
        subtitle: p.subtitle,
        description: p.description,
        imageUrl: p.imageUrl,
        galleryImages: p.galleryImages,
        category: p.category,
        priceInr: p.variants[0]?.priceInr ?? 799,
        variantLabel: p.variants[0]?.label,
        weightGrams: p.variants[0]?.weightGrams,
        pickupPincode: p.pickupPincode,
        material: p.material,
        dimensions: p.dimensions,
        careInstructions: p.careInstructions,
        fulfillmentType: p.fulfillmentType,
        craftingLeadDays: p.craftingLeadDays,
        giftBoxEligible: p.giftBoxEligible,
        giftBoxSizeSlot: p.giftBoxSizeSlot,
        isCustomizable: p.isCustomizable,
        stockQty: p.variants[0]?.stockQty ?? 10,
        active: !p.active,
      });
      flash('ok', p.active ? 'Product hidden from storefront.' : 'Product published to storefront.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to toggle product visibility.');
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    try {
      if (builtInIds.has(product.id)) {
        // For built-in catalog items, removing from storefront marks them hidden cleanly
        await updateAdminProduct(product.id, {
          title: product.title,
          subtitle: product.subtitle,
          description: product.description,
          imageUrl: product.imageUrl,
          galleryImages: product.galleryImages,
          category: product.category,
          priceInr: product.variants[0]?.priceInr ?? 799,
          variantLabel: product.variants[0]?.label,
          weightGrams: product.variants[0]?.weightGrams,
          pickupPincode: product.pickupPincode,
          material: product.material,
          dimensions: product.dimensions,
          careInstructions: product.careInstructions,
          fulfillmentType: product.fulfillmentType,
          craftingLeadDays: product.craftingLeadDays,
          giftBoxEligible: product.giftBoxEligible,
          giftBoxSizeSlot: product.giftBoxSizeSlot,
          isCustomizable: product.isCustomizable,
          stockQty: product.variants[0]?.stockQty ?? 10,
          active: false,
        });
        setConfirmDeleteKey(null);
        flash('ok', `"${product.title}" removed from live storefront (can be re-published anytime).`);
        return;
      }
      await deleteAdminProduct(product.id);
      setConfirmDeleteKey(null);
      flash('ok', 'Custom product permanently deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  const handleResetBuiltInProduct = async (productId: string, title: string) => {
    try {
      await deleteAdminProduct(productId);
      flash('ok', `"${title}" restored to original catalog defaults.`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to reset product defaults.');
    }
  };

  const handleExportOrdersCsv = () => {
    try {
      const csv = buildOrdersCsv(filteredOrders);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maison-de-petals-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      flash('ok', `Exported ${filteredOrders.length} orders to CSV.`);
    } catch (err) {
      console.error('[Admin CSV Export Error]', err);
      flash('err', 'Could not export orders CSV in this browser.');
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newOrderCustomer.trim().length < 2 || newOrderSummary.trim().length < 2) {
      flash('err', 'Enter customer name and item summary.');
      return;
    }
    if (!isValidIndianPincode(newOrderPin)) {
      flash('err', 'Enter a valid 6-digit Indian PIN code.');
      return;
    }
    try {
      await createAdminOrder({
        customerName: newOrderCustomer,
        destPincode: newOrderPin,
        itemSummary: newOrderSummary,
        itemCount: newOrderCount,
        totalInr: newOrderTotal,
        paymentMethod: newOrderMethod,
        status: newOrderStatus,
        estimatedDeliveryText: newOrderEta,
        hasCustomizableItems: newOrderCustom,
      });
      setNewOrderCustomer('');
      setNewOrderSummary('');
      setShowCreateOrder(false);
      flash('ok', 'Manual studio order created.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to create order.');
    }
  };

  const startEditOrder = (order: OrderRecord) => {
    setEditingOrderId(order.id);
    setEditOrderForm({
      customerName: order.customerName,
      destPincode: order.destPincode,
      estimatedDeliveryText: order.estimatedDeliveryText,
      status: order.status,
    });
  };

  const handleSaveOrderEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrderId || !editOrderForm) return;
    if (!isValidIndianPincode(editOrderForm.destPincode)) {
      flash('err', 'Delivery PIN must be a valid 6-digit Indian PIN code.');
      return;
    }
    try {
      await updateAdminOrder(editingOrderId, editOrderForm);
      setEditingOrderId(null);
      setEditOrderForm(null);
      flash('ok', 'Order details updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update order.');
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteAdminOrder(orderId);
      setConfirmDeleteKey(null);
      flash('ok', 'Order deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to delete order.');
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUserId || !editUserForm) return;
    if (
      editUserForm.pickupPincode.trim() &&
      !isValidIndianPincode(editUserForm.pickupPincode.trim())
    ) {
      flash('err', 'Pickup PIN must be a valid 6-digit Indian PIN code.');
      return;
    }
    try {
      await updateAdminUser(editingUserId, {
        displayName: editUserForm.displayName,
        sellerStudioName: editUserForm.sellerStudioName,
        pickupPincode: editUserForm.pickupPincode,
        sellerApproved: editUserForm.sellerApproved,
      });
      setEditingUserId(null);
      setEditUserForm(null);
      flash('ok', 'User profile updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  const handleDeleteUser = async (uid: string) => {
    try {
      await deleteAdminUser(uid);
      setConfirmDeleteKey(null);
      flash('ok', 'User profile deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to delete user.');
    }
  };

  const handleSaveQuoteEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuoteId || !editQuoteForm) return;
    if (!isValidIndianPincode(editQuoteForm.deliveryPincode)) {
      flash('err', 'Delivery PIN must be a valid 6-digit Indian PIN code.');
      return;
    }
    try {
      await updateAdminCorporateQuote(editingQuoteId, editQuoteForm);
      setEditingQuoteId(null);
      setEditQuoteForm(null);
      flash('ok', 'Bulk quote updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update quote.');
    }
  };

  const handleDeleteQuote = async (quoteId: string) => {
    try {
      await deleteAdminCorporateQuote(quoteId);
      setConfirmDeleteKey(null);
      flash('ok', 'Bulk quote deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to delete quote.');
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateStorePolicy({
        allowHybridDeposit: policyAllowHybrid,
        hybridMinOrderInr: Math.max(500, Math.min(50000, policyMinOrder)),
        hybridDepositPercent: Math.max(10, Math.min(90, policyDepositPct)),
        freeShippingThresholdInr: Math.max(0, Math.min(25000, policyFreeShipping)),
      });
      flash('ok', 'Global store payment and shipping policy saved.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update store policy.');
    }
  };

  const combinedHealthChecks: AdminHealthCheckItem[] = useMemo(() => {
    const serverChecks = healthReport?.checks ?? [];
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'server';
    const firebaseCheck: AdminHealthCheckItem = {
      id: 'firebase_firestore',
      name: 'Cloud Firestore & Firebase Auth',
      category: 'Core & Data',
      status: isCloudAdminSynced ? 'working' : 'sandbox',
      summary: isCloudAdminSynced
        ? 'Connected & Synced Live'
        : 'Local Session (Google Sign-In Needed for Cloud Sync)',
      detail: `Active host: ${currentHost}. Admin lock strictly enforced for ${PRIMARY_ADMIN_EMAIL}.`,
      latencyMs: 1,
      actionHint: isCloudAdminSynced
        ? undefined
        : `Ensure "${currentHost}" is added under Firebase Console → Auth → Settings → Authorized domains.`,
    };
    return [firebaseCheck, ...serverChecks];
  }, [healthReport, isCloudAdminSynced]);

  const healthSummaryCounts = useMemo(() => {
    const working = combinedHealthChecks.filter((c) => c.status === 'working').length;
    const failing = combinedHealthChecks.filter((c) => c.status === 'failing').length;
    const sandboxOrFallback = combinedHealthChecks.length - working - failing;
    return { working, sandboxOrFallback, failing };
  }, [combinedHealthChecks]);

  const navItems: Array<{
    id: AdminSection;
    label: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'products', label: 'Products', badge: String(allManagedProducts.length), icon: Package },
    { id: 'orders', label: 'Orders', badge: String(orders.length), icon: ShoppingBag },
    { id: 'users', label: 'Users & Sellers', badge: String(allUsers.length), icon: Users },
    { id: 'quotes', label: 'Bulk Quotes', badge: String(quotes.length), icon: Briefcase },
    {
      id: 'health',
      label: 'System Health',
      badge:
        healthSummaryCounts.failing > 0
          ? `${healthSummaryCounts.failing} Issue${healthSummaryCounts.failing === 1 ? '' : 's'}`
          : 'OK',
      icon: Activity,
    },
    { id: 'policy', label: 'Store Policy', icon: Settings },
  ];

  return (
    <div className="space-y-6">
      {/* Verified Admin Console Banner */}
      <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[#F4ECE4] dark:bg-[#2E2420] text-[#8B6D62] dark:text-[#D6B8AA] shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA]">
              Store Owner Admin · Strictly Restricted Access
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Maison de Petals Admin Dashboard
            </h2>
            <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-0.5">
              Signed in as{' '}
              <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                {profile?.email || PRIMARY_ADMIN_EMAIL}
              </strong>
              {isCloudAdminSynced
                ? ' · Connected live to Cloud Firestore'
                : ' · Sign in with Google to sync changes to Cloud Firestore'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection('health')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-full border cursor-pointer ${
              healthSummaryCounts.failing > 0
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            {healthSummaryCounts.failing > 0
              ? `${healthSummaryCounts.failing} Service Failing`
              : `${healthSummaryCounts.working} Working · ${healthSummaryCounts.sandboxOrFallback} Sandbox`}
          </button>
          {!isCloudAdminSynced && (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
            >
              Sync with Google Cloud
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDocs}
            className="px-4 py-2 text-xs font-medium border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
          >
            Technical Docs
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4">
          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Order Revenue</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] mt-1">
            {formatInr(totalRevenue)}
          </p>
        </div>
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4">
          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Active Store SKUs</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] mt-1">
            {catalogCount}
          </p>
        </div>
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4">
          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Tracked Orders</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] mt-1">
            {orders.length}
          </p>
        </div>
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4">
          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Registered Users</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] mt-1">
            {allUsers.length}
          </p>
        </div>
        <div className="col-span-2 md:col-span-1 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4">
          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Bulk Quotes</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC] mt-1">
            {quotes.length}
          </p>
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Admin CRUD Sections"
        className="flex flex-wrap items-center gap-2 border-b border-[#E8DDD3] dark:border-[#3A2E29] pb-3"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSection(item.id);
                setConfirmDeleteKey(null);
                setInspectingOrderId(null);
                setEditingProductId(null);
                setEditProdForm(null);
                setEditingOrderId(null);
                setEditOrderForm(null);
                setEditingUserId(null);
                setEditUserForm(null);
                setEditingQuoteId(null);
                setEditQuoteForm(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-full transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                  : 'bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="font-mono text-[11px] opacity-80">({item.badge})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== 1. PRODUCTS CRUD (ALL 20 BUILT-IN + CUSTOM SKUs) ==================== */}
      {section === 'products' && (
        <section className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[#8B6D62] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search all 20+ catalog & custom SKUs…"
                  aria-label="Search store catalog products"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC]"
                />
              </div>
              <select
                aria-label="Filter products by category"
                value={productCategoryFilter}
                onChange={(e) => setProductCategoryFilter(e.target.value as 'ALL' | ProductCategory)}
                className="px-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter products by visibility"
                value={productVisibilityFilter}
                onChange={(e) =>
                  setProductVisibilityFilter(e.target.value as 'ALL' | 'PUBLISHED' | 'HIDDEN')
                }
                className="px-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
              >
                <option value="ALL">All Visibility</option>
                <option value="PUBLISHED">Published Only</option>
                <option value="HIDDEN">Hidden Only</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateProduct((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showCreateProduct ? 'Close Form' : 'Add Studio Product'}
            </button>
          </div>

          {showCreateProduct && (
            <form
              onSubmit={(e) => void handleCreateProduct(e)}
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Create New Studio Product
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="adm-prod-title" className="block text-xs font-medium mb-1">
                    Product Title
                  </label>
                  <input
                    id="adm-prod-title"
                    type="text"
                    required
                    value={newProdTitle}
                    onChange={(e) => setNewProdTitle(e.target.value)}
                    placeholder="e.g., Pressed Lavender Brass Keepsake Frame"
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-prod-category" className="block text-xs font-medium mb-1">
                    Category
                  </label>
                  <select
                    id="adm-prod-category"
                    value={newProdCategory}
                    onChange={(e) => setNewProdCategory(e.target.value as ProductCategory)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="adm-prod-price" className="block text-xs font-medium mb-1">
                    Price (INR)
                  </label>
                  <input
                    id="adm-prod-price"
                    type="number"
                    min={49}
                    max={500000}
                    required
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-prod-stock" className="block text-xs font-medium mb-1">
                    Stock Qty
                  </label>
                  <input
                    id="adm-prod-stock"
                    type="number"
                    min={0}
                    max={10000}
                    required
                    value={newProdStock}
                    onChange={(e) => setNewProdStock(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-prod-fulfillment" className="block text-xs font-medium mb-1">
                    Fulfillment Type
                  </label>
                  <select
                    id="adm-prod-fulfillment"
                    value={newProdFulfillment}
                    onChange={(e) => setNewProdFulfillment(e.target.value as FulfillmentType)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  >
                    <option value="READY_TO_SHIP">Ready to Ship (1 day)</option>
                    <option value="MADE_TO_ORDER">Made to Order</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="adm-prod-lead" className="block text-xs font-medium mb-1">
                    Crafting Lead Days
                  </label>
                  <input
                    id="adm-prod-lead"
                    type="number"
                    min={1}
                    max={30}
                    value={newProdFulfillment === 'READY_TO_SHIP' ? 1 : newProdLeadDays}
                    disabled={newProdFulfillment === 'READY_TO_SHIP'}
                    onChange={(e) => setNewProdLeadDays(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg disabled:opacity-50"
                  />
                </div>
                <div>
                  <label htmlFor="adm-prod-slot" className="block text-xs font-medium mb-1">
                    3D Gift Box Slot Size
                  </label>
                  <select
                    id="adm-prod-slot"
                    value={newProdSlot}
                    onChange={(e) => setNewProdSlot(e.target.value as GiftBoxSizeSlot)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  >
                    <option value="TINY">TINY (1 pt)</option>
                    <option value="SMALL">SMALL (1 pt)</option>
                    <option value="MEDIUM">MEDIUM (2 pts)</option>
                    <option value="LARGE">LARGE (3 pts)</option>
                  </select>
                </div>
                <div className="flex flex-col justify-center gap-2 pt-2 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newProdBoxEligible}
                      onChange={(e) => setNewProdBoxEligible(e.target.checked)}
                    />
                    Eligible for 3D Gift Box
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newProdCustomizable}
                      onChange={(e) => setNewProdCustomizable(e.target.checked)}
                    />
                    Customizable (Prepaid / Hybrid only)
                  </label>
                </div>

                {/* Visual Product Photo Picker & Craft Details */}
                <div className="md:col-span-3 pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29] space-y-3">
                  <AdminProductMediaPicker
                    idPrefix="new-prod"
                    primaryImageUrl={newProdImageUrl}
                    galleryImages={newProdGalleryImages}
                    onChange={({ primaryImageUrl, galleryImages }) => {
                      setNewProdImageUrl(primaryImageUrl);
                      setNewProdGalleryImages(galleryImages);
                    }}
                  />
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">

                    <div>
                      <label htmlFor="adm-prod-subtitle" className="block font-medium mb-1">
                        Subtitle
                      </label>
                      <input
                        id="adm-prod-subtitle"
                        type="text"
                        maxLength={120}
                        value={newProdSubtitle}
                        onChange={(e) => setNewProdSubtitle(e.target.value)}
                        placeholder="e.g., Hand-pressed floral brass keepsake"
                        className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-prod-variant" className="block font-medium mb-1">
                        Size / Variant Label
                      </label>
                      <input
                        id="adm-prod-variant"
                        type="text"
                        maxLength={60}
                        value={newProdVariantLabel}
                        onChange={(e) => setNewProdVariantLabel(e.target.value)}
                        placeholder="e.g., Standard / Gift Box"
                        className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="adm-prod-weight" className="block font-medium mb-1">
                          Weight (g)
                        </label>
                        <input
                          id="adm-prod-weight"
                          type="number"
                          min={20}
                          max={20000}
                          value={newProdWeightGrams}
                          onChange={(e) => setNewProdWeightGrams(Number(e.target.value))}
                          className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor="adm-prod-pin" className="block font-medium mb-1">
                          Pickup PIN
                        </label>
                        <input
                          id="adm-prod-pin"
                          type="text"
                          maxLength={6}
                          value={newProdPickupPin}
                          onChange={(e) => setNewProdPickupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          className="w-full px-3 py-2 font-mono bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <label htmlFor="adm-prod-desc" className="block font-medium mb-1">
                        Description
                      </label>
                      <textarea
                        id="adm-prod-desc"
                        rows={2}
                        maxLength={500}
                        value={newProdDescription}
                        onChange={(e) => setNewProdDescription(e.target.value)}
                        placeholder="Story, scent profile, finish, and gifting highlights…"
                        className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>

                    <div>
                      <label htmlFor="adm-prod-material" className="block font-medium mb-1">
                        Materials
                      </label>
                      <input
                        id="adm-prod-material"
                        type="text"
                        maxLength={120}
                        value={newProdMaterial}
                        onChange={(e) => setNewProdMaterial(e.target.value)}
                        placeholder="e.g., Brass frame, dried lavender"
                        className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-prod-dimensions" className="block font-medium mb-1">
                        Dimensions
                      </label>
                      <input
                        id="adm-prod-dimensions"
                        type="text"
                        maxLength={120}
                        value={newProdDimensions}
                        onChange={(e) => setNewProdDimensions(e.target.value)}
                        placeholder="e.g., 16 × 12 × 3 cm"
                        className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-prod-care" className="block font-medium mb-1">
                        Care Instructions
                      </label>
                      <input
                        id="adm-prod-care"
                        type="text"
                        maxLength={200}
                        value={newProdCare}
                        onChange={(e) => setNewProdCare(e.target.value)}
                        placeholder="e.g., Keep away from direct moisture"
                        className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateProduct(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                >
                  Save Studio Product
                </button>
              </div>
            </form>
          )}

          {filteredProducts.length === 0 ? (
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-8 text-center space-y-2">
              <Package className="w-7 h-7 text-[#9B857B] mx-auto" />
              <p className="font-display text-lg text-[#4A3731] dark:text-[#F9F2EC]">
                No custom studio SKUs yet
              </p>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                The 20 built-in Maison de Petals catalog items are always live. Click{' '}
                <strong>Add Studio Product</strong> above to create, edit, hide, or delete new
                products here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredProducts.map((p) => {
                const isEditing = editingProductId === p.id && editProdForm;
                const deleteKey = `prod:${p.id}`;
                return (
                  <div
                    key={p.id}
                    className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-3"
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => void handleSaveProductEdit(e)}
                        className="space-y-3"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                          <div className="md:col-span-2">
                            <label htmlFor={`edit-title-${p.id}`} className="block font-medium mb-1">
                              Title
                            </label>
                            <input
                              id={`edit-title-${p.id}`}
                              type="text"
                              required
                              value={editProdForm.title}
                              onChange={(e) =>
                                setEditProdForm({ ...editProdForm, title: e.target.value })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`edit-cat-${p.id}`} className="block font-medium mb-1">
                              Category
                            </label>
                            <select
                              id={`edit-cat-${p.id}`}
                              value={editProdForm.category}
                              onChange={(e) =>
                                setEditProdForm({
                                  ...editProdForm,
                                  category: e.target.value as ProductCategory,
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            >
                              {CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={`edit-price-${p.id}`} className="block font-medium mb-1">
                              Price (INR)
                            </label>
                            <input
                              id={`edit-price-${p.id}`}
                              type="number"
                              min={49}
                              max={500000}
                              value={editProdForm.priceInr}
                              onChange={(e) =>
                                setEditProdForm({
                                  ...editProdForm,
                                  priceInr: Number(e.target.value),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`edit-stock-${p.id}`} className="block font-medium mb-1">
                              Stock
                            </label>
                            <input
                              id={`edit-stock-${p.id}`}
                              type="number"
                              min={0}
                              max={10000}
                              value={editProdForm.stockQty}
                              onChange={(e) =>
                                setEditProdForm({
                                  ...editProdForm,
                                  stockQty: Number(e.target.value),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`edit-lead-${p.id}`} className="block font-medium mb-1">
                              Lead Days
                            </label>
                            <input
                              id={`edit-lead-${p.id}`}
                              type="number"
                              min={1}
                              max={30}
                              value={editProdForm.craftingLeadDays}
                              onChange={(e) =>
                                setEditProdForm({
                                  ...editProdForm,
                                  craftingLeadDays: Number(e.target.value),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div className="md:col-span-2 flex flex-wrap items-center gap-4 pt-4">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editProdForm.active}
                                onChange={(e) =>
                                  setEditProdForm({ ...editProdForm, active: e.target.checked })
                                }
                              />
                              Visible on Storefront
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editProdForm.isCustomizable}
                                onChange={(e) =>
                                  setEditProdForm({
                                    ...editProdForm,
                                    isCustomizable: e.target.checked,
                                  })
                                }
                              />
                              Customizable
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editProdForm.giftBoxEligible}
                                onChange={(e) =>
                                  setEditProdForm({
                                    ...editProdForm,
                                    giftBoxEligible: e.target.checked,
                                  })
                                }
                              />
                              Gift Box Eligible
                            </label>
                          </div>

                          {/* Visual Product Photo Picker & Details Editor */}
                          <div className="md:col-span-4 pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29] space-y-3">
                            <AdminProductMediaPicker
                              idPrefix={`edit-${p.id}`}
                              primaryImageUrl={editProdForm.imageUrl}
                              galleryImages={editProdForm.galleryImages}
                              onChange={({ primaryImageUrl, galleryImages }) =>
                                setEditProdForm({
                                  ...editProdForm,
                                  imageUrl: primaryImageUrl,
                                  galleryImages,
                                })
                              }
                            />
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">

                              <div className="md:col-span-2">
                                <label htmlFor={`edit-sub-${p.id}`} className="block font-medium mb-1">
                                  Subtitle
                                </label>
                                <input
                                  id={`edit-sub-${p.id}`}
                                  type="text"
                                  maxLength={120}
                                  value={editProdForm.subtitle}
                                  onChange={(e) =>
                                    setEditProdForm({ ...editProdForm, subtitle: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                />
                              </div>
                              <div>
                                <label htmlFor={`edit-var-${p.id}`} className="block font-medium mb-1">
                                  Variant Label
                                </label>
                                <input
                                  id={`edit-var-${p.id}`}
                                  type="text"
                                  maxLength={60}
                                  value={editProdForm.variantLabel}
                                  onChange={(e) =>
                                    setEditProdForm({
                                      ...editProdForm,
                                      variantLabel: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label htmlFor={`edit-wt-${p.id}`} className="block font-medium mb-1">
                                    Weight (g)
                                  </label>
                                  <input
                                    id={`edit-wt-${p.id}`}
                                    type="number"
                                    min={20}
                                    max={20000}
                                    value={editProdForm.weightGrams}
                                    onChange={(e) =>
                                      setEditProdForm({
                                        ...editProdForm,
                                        weightGrams: Number(e.target.value),
                                      })
                                    }
                                    className="w-full px-2 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                  />
                                </div>
                                <div>
                                  <label htmlFor={`edit-pin-${p.id}`} className="block font-medium mb-1">
                                    Pickup PIN
                                  </label>
                                  <input
                                    id={`edit-pin-${p.id}`}
                                    type="text"
                                    maxLength={6}
                                    value={editProdForm.pickupPincode}
                                    onChange={(e) =>
                                      setEditProdForm({
                                        ...editProdForm,
                                        pickupPincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                                      })
                                    }
                                    className="w-full px-2 py-1.5 font-mono bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                  />
                                </div>
                              </div>

                              <div className="md:col-span-4">
                                <label htmlFor={`edit-desc-${p.id}`} className="block font-medium mb-1">
                                  Description
                                </label>
                                <textarea
                                  id={`edit-desc-${p.id}`}
                                  rows={2}
                                  maxLength={500}
                                  value={editProdForm.description}
                                  onChange={(e) =>
                                    setEditProdForm({
                                      ...editProdForm,
                                      description: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                />
                              </div>

                              <div>
                                <label htmlFor={`edit-mat-${p.id}`} className="block font-medium mb-1">
                                  Materials
                                </label>
                                <input
                                  id={`edit-mat-${p.id}`}
                                  type="text"
                                  maxLength={120}
                                  value={editProdForm.material}
                                  onChange={(e) =>
                                    setEditProdForm({ ...editProdForm, material: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                />
                              </div>
                              <div>
                                <label htmlFor={`edit-dim-${p.id}`} className="block font-medium mb-1">
                                  Dimensions
                                </label>
                                <input
                                  id={`edit-dim-${p.id}`}
                                  type="text"
                                  maxLength={120}
                                  value={editProdForm.dimensions}
                                  onChange={(e) =>
                                    setEditProdForm({ ...editProdForm, dimensions: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label htmlFor={`edit-care-${p.id}`} className="block font-medium mb-1">
                                  Care Instructions
                                </label>
                                <input
                                  id={`edit-care-${p.id}`}
                                  type="text"
                                  maxLength={200}
                                  value={editProdForm.careInstructions}
                                  onChange={(e) =>
                                    setEditProdForm({
                                      ...editProdForm,
                                      careInstructions: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProductId(null);
                              setEditProdForm(null);
                            }}
                            className="px-3.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-4 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                          >
                            Save Changes
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <img
                            src={p.imageUrl}
                            alt={p.title}
                            className="w-12 h-12 rounded-xl object-cover bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
                          />
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                                {p.title}
                              </p>
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                  p.active
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                                }`}
                              >
                                {p.active ? 'Published' : 'Hidden'}
                              </span>
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259] dark:text-[#D6B8AA]">
                                {builtInIds.has(p.id)
                                  ? overriddenBuiltInIds.has(p.id)
                                    ? 'Catalog · Edited'
                                    : 'Catalog SKU'
                                  : 'Custom SKU'}
                              </span>
                            </div>
                            <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                              {p.category} · {formatInr(p.variants[0]?.priceInr ?? 0)} · Stock:{' '}
                              {p.variants[0]?.stockQty ?? 0} · {p.fulfillmentType} ({p.craftingLeadDays}d) ·
                              Studio: {p.sellerName}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleProductActive(p)}
                            aria-label={`${p.active ? 'Hide' : 'Publish'} ${p.title}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                          >
                            {p.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            {p.active ? 'Hide' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditProduct(p)}
                            aria-label={`Edit ${p.title}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#8B6D62] text-[#8B6D62] dark:text-[#D6B8AA] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {builtInIds.has(p.id) && overriddenBuiltInIds.has(p.id) && (
                            <button
                              type="button"
                              onClick={() => void handleResetBuiltInProduct(p.id, p.title)}
                              aria-label={`Reset ${p.title} to defaults`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 rounded-full hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reset
                            </button>
                          )}
                          {(!builtInIds.has(p.id) || p.active) &&
                            (confirmDeleteKey === deleteKey ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteProduct(p)}
                                  className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 cursor-pointer"
                                >
                                  {builtInIds.has(p.id) ? 'Confirm Remove' : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-2.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(deleteKey)}
                                aria-label={`Delete ${p.title}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {builtInIds.has(p.id) ? 'Remove' : 'Delete'}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== 2. ORDERS CRUD + FLIPKART ORDER INSPECTOR ==================== */}
      {section === 'orders' && (
        <section className="space-y-5">
          {inspectingOrderId && orders.find((o) => o.id === inspectingOrderId) ? (
            <FlipkartOrderDetailView
              order={orders.find((o) => o.id === inspectingOrderId)!}
              onBack={() => setInspectingOrderId(null)}
              canManageStatus
              onUpdateStatus={async (orderId, nextStatus) => {
                const target = orders.find((o) => o.id === orderId);
                if (!target) return;
                await updateAdminOrder(orderId, {
                  status: nextStatus,
                  customerName: target.customerName,
                  destPincode: target.destPincode,
                  estimatedDeliveryText: target.estimatedDeliveryText,
                });
                flash('ok', `Order ${target.orderNumber} marked ${nextStatus}.`);
              }}
            />
          ) : (
            <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[#8B6D62] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order #, customer, PIN…"
                  aria-label="Search orders"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
                />
              </div>
              <select
                aria-label="Filter orders by status"
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value as 'ALL' | OrderStatus)}
                className="px-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
              >
                <option value="ALL">All Statuses</option>
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filteredOrders.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportOrdersCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCreateOrder((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {showCreateOrder ? 'Close Form' : 'Create Studio Order'}
              </button>
            </div>
          </div>

          {showCreateOrder && (
            <form
              onSubmit={(e) => void handleCreateOrder(e)}
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Create Manual / Offline Studio Order
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label htmlFor="adm-ord-cust" className="block font-medium mb-1">
                    Customer Name
                  </label>
                  <input
                    id="adm-ord-cust"
                    type="text"
                    required
                    value={newOrderCustomer}
                    onChange={(e) => setNewOrderCustomer(e.target.value)}
                    placeholder="e.g., Ananya Sharma"
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-ord-pin" className="block font-medium mb-1">
                    Delivery PIN
                  </label>
                  <input
                    id="adm-ord-pin"
                    type="text"
                    maxLength={6}
                    required
                    value={newOrderPin}
                    onChange={(e) => setNewOrderPin(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-ord-total" className="block font-medium mb-1">
                    Total Amount (INR)
                  </label>
                  <input
                    id="adm-ord-total"
                    type="number"
                    min={99}
                    required
                    value={newOrderTotal}
                    onChange={(e) => setNewOrderTotal(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="adm-ord-summary" className="block font-medium mb-1">
                    Items Summary
                  </label>
                  <input
                    id="adm-ord-summary"
                    type="text"
                    required
                    value={newOrderSummary}
                    onChange={(e) => setNewOrderSummary(e.target.value)}
                    placeholder="e.g., Satin Rose Bouquet x1 + Lavender Candle x1"
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-ord-count" className="block font-medium mb-1">
                    Item Count
                  </label>
                  <input
                    id="adm-ord-count"
                    type="number"
                    min={1}
                    max={100}
                    value={newOrderCount}
                    onChange={(e) => setNewOrderCount(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="adm-ord-method" className="block font-medium mb-1">
                    Payment Method
                  </label>
                  <select
                    id="adm-ord-method"
                    value={newOrderMethod}
                    onChange={(e) =>
                      setNewOrderMethod(e.target.value as OrderRecord['paymentMethod'])
                    }
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  >
                    <option value="PREPAID_RAZORPAY">Prepaid (UPI / Razorpay)</option>
                    <option value="HYBRID_30_70">Hybrid Deposit (30/70)</option>
                    <option value="COD">Cash on Delivery</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="adm-ord-status" className="block font-medium mb-1">
                    Order Status
                  </label>
                  <select
                    id="adm-ord-status"
                    value={newOrderStatus}
                    onChange={(e) => setNewOrderStatus(e.target.value as OrderStatus)}
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  >
                    {ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="adm-ord-eta" className="block font-medium mb-1">
                    Delivery ETA Note
                  </label>
                  <input
                    id="adm-ord-eta"
                    type="text"
                    required
                    value={newOrderEta}
                    onChange={(e) => setNewOrderEta(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={newOrderCustom}
                  onChange={(e) => setNewOrderCustom(e.target.checked)}
                />
                Contains customizable gift items (automatically enforces Prepaid/Hybrid)
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateOrder(false)}
                  className="px-4 py-2 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                >
                  Save Order
                </button>
              </div>
            </form>
          )}

          {filteredOrders.length === 0 ? (
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-8 text-center space-y-2">
              <ShoppingBag className="w-7 h-7 text-[#9B857B] mx-auto" />
              <p className="font-display text-lg">No matching orders</p>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                Checkout orders and manually created studio orders will appear here for full status,
                delivery, and cleanup management.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const isEditing = editingOrderId === order.id && editOrderForm;
                const deleteKey = `order:${order.id}`;
                return (
                  <div
                    key={order.id}
                    className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-3"
                  >
                    {isEditing ? (
                      <form onSubmit={(e) => void handleSaveOrderEdit(e)} className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                          <div>
                            <label htmlFor={`ord-cust-${order.id}`} className="block font-medium mb-1">
                              Customer Name
                            </label>
                            <input
                              id={`ord-cust-${order.id}`}
                              type="text"
                              required
                              value={editOrderForm.customerName}
                              onChange={(e) =>
                                setEditOrderForm({ ...editOrderForm, customerName: e.target.value })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`ord-pin-${order.id}`} className="block font-medium mb-1">
                              Delivery PIN
                            </label>
                            <input
                              id={`ord-pin-${order.id}`}
                              type="text"
                              maxLength={6}
                              required
                              value={editOrderForm.destPincode}
                              onChange={(e) =>
                                setEditOrderForm({
                                  ...editOrderForm,
                                  destPincode: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`ord-eta-${order.id}`} className="block font-medium mb-1">
                              ETA Text
                            </label>
                            <input
                              id={`ord-eta-${order.id}`}
                              type="text"
                              required
                              value={editOrderForm.estimatedDeliveryText}
                              onChange={(e) =>
                                setEditOrderForm({
                                  ...editOrderForm,
                                  estimatedDeliveryText: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`ord-st-${order.id}`} className="block font-medium mb-1">
                              Status
                            </label>
                            <select
                              id={`ord-st-${order.id}`}
                              value={editOrderForm.status}
                              onChange={(e) =>
                                setEditOrderForm({
                                  ...editOrderForm,
                                  status: e.target.value as OrderStatus,
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrderId(null);
                              setEditOrderForm(null);
                            }}
                            className="px-3.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-4 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                          >
                            Save Order
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              {order.orderNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{order.deliveryAddress?.recipientName || order.customerName}</span>
                            {order.deliveryAddress?.phone && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-mono text-[#5E4942] dark:text-[#DFCFC6]">
                                  <Phone className="w-3 h-3" />
                                  +91 {order.deliveryAddress.phone}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>PIN {order.destPincode}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-semibold text-[#8B6D62] dark:text-[#D6B8AA]">
                              {formatInr(order.totalInr)}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                            {order.itemSummary}
                          </p>
                          {order.deliveryAddress && (
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E4942] dark:text-[#DFCFC6]">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA] shrink-0" />
                                {formatFullDeliveryAddress(order.deliveryAddress)} (Near{' '}
                                {order.deliveryAddress.landmark})
                              </span>
                              {buildGoogleMapsPinUrl(
                                order.deliveryAddress.lat,
                                order.deliveryAddress.lng
                              ) && (
                                <a
                                  href={
                                    buildGoogleMapsPinUrl(
                                      order.deliveryAddress.lat,
                                      order.deliveryAddress.lng
                                    ) ?? undefined
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6D62] dark:text-[#E5C9BC] hover:underline shrink-0"
                                >
                                  Open Pin
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}
                          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                            {order.estimatedDeliveryText} · {order.paymentMethod} · Created{' '}
                            {order.createdAtLabel}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setInspectingOrderId(order.id)}
                            aria-label={`View details for order ${order.orderNumber}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-full hover:opacity-90 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View Details
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                const filename = downloadOrderInvoicePdf(
                                  order,
                                  getOrderEnrichmentMeta(order.orderNumber)
                                );
                                flash('ok', `Downloaded PDF invoice (${filename}).`);
                              } catch (err) {
                                console.error('[Admin PDF Invoice Error]', err);
                                flash('err', 'Could not generate PDF invoice.');
                              }
                            }}
                            aria-label={`Download PDF invoice for order ${order.orderNumber}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#8B6D62] text-[#8B6D62] dark:text-[#E5C9BC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF Invoice
                          </button>
                          <select
                            aria-label={`Status for order ${order.orderNumber}`}
                            value={order.status}
                            onChange={(e) =>
                              void updateAdminOrder(order.id, {
                                status: e.target.value as OrderStatus,
                                customerName: order.customerName,
                                destPincode: order.destPincode,
                                estimatedDeliveryText: order.estimatedDeliveryText,
                              }).then(() => flash('ok', `Order ${order.orderNumber} marked ${e.target.value}.`))
                            }
                            className="px-2.5 py-1.5 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                          >
                            {ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => startEditOrder(order)}
                            aria-label={`Edit order ${order.orderNumber}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#8B6D62] text-[#8B6D62] dark:text-[#D6B8AA] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {confirmDeleteKey === deleteKey ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteOrder(order.id)}
                                className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(deleteKey)}
                              aria-label={`Delete order ${order.orderNumber}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
            </>
          )}
        </section>
      )}

      {/* ==================== 3. USERS & SELLERS CRUD ==================== */}
      {section === 'users' && (
        <section className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[#8B6D62] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users by name, email, studio…"
              aria-label="Search users"
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
            />
          </div>

          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
            Admin Panel access is permanently locked to{' '}
            <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{PRIMARY_ADMIN_EMAIL}</strong>.
            Only approved Sellers gain Seller Studio access, and Customers never see Seller or Admin tools.
          </p>

          <div className="space-y-3">
            {filteredUsers.map((member) => {
              const isPrimaryAdminRow =
                member.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL ||
                member.uid === profile?.uid;
              const isEditing = editingUserId === member.uid && editUserForm;
              const deleteKey = `user:${member.uid}`;

              return (
                <div
                  key={member.uid}
                  className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-3"
                >
                  {isEditing ? (
                    <form onSubmit={(e) => void handleSaveUserEdit(e)} className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label htmlFor={`usr-name-${member.uid}`} className="block font-medium mb-1">
                            Display Name
                          </label>
                          <input
                            id={`usr-name-${member.uid}`}
                            type="text"
                            required
                            value={editUserForm.displayName}
                            onChange={(e) =>
                              setEditUserForm({ ...editUserForm, displayName: e.target.value })
                            }
                            className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                          />
                        </div>
                        <div>
                          <label htmlFor={`usr-studio-${member.uid}`} className="block font-medium mb-1">
                            Seller Studio Name
                          </label>
                          <input
                            id={`usr-studio-${member.uid}`}
                            type="text"
                            value={editUserForm.sellerStudioName}
                            onChange={(e) =>
                              setEditUserForm({ ...editUserForm, sellerStudioName: e.target.value })
                            }
                            className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                          />
                        </div>
                        <div>
                          <label htmlFor={`usr-pin-${member.uid}`} className="block font-medium mb-1">
                            Pickup PIN
                          </label>
                          <input
                            id={`usr-pin-${member.uid}`}
                            type="text"
                            maxLength={6}
                            value={editUserForm.pickupPincode}
                            onChange={(e) =>
                              setEditUserForm({
                                ...editUserForm,
                                pickupPincode: e.target.value.replace(/\D/g, ''),
                              })
                            }
                            className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                          />
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editUserForm.sellerApproved}
                          onChange={(e) =>
                            setEditUserForm({ ...editUserForm, sellerApproved: e.target.checked })
                          }
                        />
                        Approved Craft Seller
                      </label>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUserId(null);
                            setEditUserForm(null);
                          }}
                          className="px-3.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                        >
                          Save User
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            {member.displayName}
                          </p>
                          {isPrimaryAdminRow && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#4A3731] text-white">
                              Primary Admin
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                          {member.email} · Roles: {member.roles.join(' · ')}
                          {member.sellerStudioName ? ` · Studio: ${member.sellerStudioName}` : ''}
                          {member.pickupPincode ? ` · PIN ${member.pickupPincode}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(!isPrimaryAdminRow || isPrimaryAdmin) && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void approveSellerRole(member.uid, !member.sellerApproved).then(() =>
                                  flash(
                                    'ok',
                                    member.sellerApproved
                                      ? `Seller role revoked for ${member.displayName}.`
                                      : `Seller role approved for ${member.displayName}.`
                                  )
                                )
                              }
                              className="px-3 py-1.5 text-xs font-medium border border-[#8B6D62] text-[#8B6D62] dark:text-[#D6B8AA] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                            >
                              {member.sellerApproved ? 'Revoke Seller' : 'Approve Seller'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUserId(member.uid);
                                setEditUserForm({
                                  displayName: member.displayName,
                                  sellerStudioName: member.sellerStudioName || '',
                                  pickupPincode: member.pickupPincode || '',
                                  sellerApproved: member.sellerApproved,
                                });
                              }}
                              aria-label={`Edit user ${member.displayName}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          </>
                        )}
                        {!isPrimaryAdminRow &&
                          (confirmDeleteKey === deleteKey ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteUser(member.uid)}
                                className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(deleteKey)}
                              aria-label={`Delete user ${member.displayName}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== 4. BULK QUOTES CRUD ==================== */}
      {section === 'quotes' && (
        <section className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[#8B6D62] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quoteSearch}
              onChange={(e) => setQuoteSearch(e.target.value)}
              placeholder="Search company, contact, occasion…"
              aria-label="Search bulk quotes"
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
            />
          </div>

          {filteredQuotes.length === 0 ? (
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-8 text-center space-y-2">
              <Briefcase className="w-7 h-7 text-[#9B857B] mx-auto" />
              <p className="font-display text-lg">No bulk gift quotes yet</p>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                Requests submitted from the Bulk Gifts page will appear here for editing, status
                updates, and cleanup.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQuotes.map((q) => {
                const isEditing = editingQuoteId === q.id && editQuoteForm;
                const deleteKey = `quote:${q.id}`;
                return (
                  <div
                    key={q.id}
                    className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-3"
                  >
                    {isEditing ? (
                      <form onSubmit={(e) => void handleSaveQuoteEdit(e)} className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                          <div>
                            <label htmlFor={`qt-co-${q.id}`} className="block font-medium mb-1">
                              Company / Event
                            </label>
                            <input
                              id={`qt-co-${q.id}`}
                              type="text"
                              required
                              value={editQuoteForm.companyName}
                              onChange={(e) =>
                                setEditQuoteForm({ ...editQuoteForm, companyName: e.target.value })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`qt-ct-${q.id}`} className="block font-medium mb-1">
                              Contact Name
                            </label>
                            <input
                              id={`qt-ct-${q.id}`}
                              type="text"
                              required
                              value={editQuoteForm.contactName}
                              onChange={(e) =>
                                setEditQuoteForm({ ...editQuoteForm, contactName: e.target.value })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`qt-occ-${q.id}`} className="block font-medium mb-1">
                              Occasion
                            </label>
                            <input
                              id={`qt-occ-${q.id}`}
                              type="text"
                              required
                              value={editQuoteForm.occasion}
                              onChange={(e) =>
                                setEditQuoteForm({ ...editQuoteForm, occasion: e.target.value })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`qt-qty-${q.id}`} className="block font-medium mb-1">
                              Quantity
                            </label>
                            <input
                              id={`qt-qty-${q.id}`}
                              type="number"
                              min={10}
                              max={50000}
                              value={editQuoteForm.quantity}
                              onChange={(e) =>
                                setEditQuoteForm({
                                  ...editQuoteForm,
                                  quantity: Number(e.target.value),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`qt-bdg-${q.id}`} className="block font-medium mb-1">
                              Budget / Box (INR)
                            </label>
                            <input
                              id={`qt-bdg-${q.id}`}
                              type="number"
                              min={199}
                              max={50000}
                              value={editQuoteForm.budgetPerBoxInr}
                              onChange={(e) =>
                                setEditQuoteForm({
                                  ...editQuoteForm,
                                  budgetPerBoxInr: Number(e.target.value),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`qt-pin-${q.id}`} className="block font-medium mb-1">
                              Delivery PIN
                            </label>
                            <input
                              id={`qt-pin-${q.id}`}
                              type="text"
                              maxLength={6}
                              value={editQuoteForm.deliveryPincode}
                              onChange={(e) =>
                                setEditQuoteForm({
                                  ...editQuoteForm,
                                  deliveryPincode: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                          <div className="md:col-span-3">
                            <label htmlFor={`qt-notes-${q.id}`} className="block font-medium mb-1">
                              Notes
                            </label>
                            <input
                              id={`qt-notes-${q.id}`}
                              type="text"
                              value={editQuoteForm.notes}
                              onChange={(e) =>
                                setEditQuoteForm({ ...editQuoteForm, notes: e.target.value })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor={`qt-st-${q.id}`} className="block font-medium mb-1">
                              Status
                            </label>
                            <select
                              id={`qt-st-${q.id}`}
                              value={editQuoteForm.status}
                              onChange={(e) =>
                                setEditQuoteForm({
                                  ...editQuoteForm,
                                  status: e.target.value as CorporateQuoteRecord['status'],
                                })
                              }
                              className="w-full px-3 py-1.5 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                            >
                              {QUOTE_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuoteId(null);
                              setEditQuoteForm(null);
                            }}
                            className="px-3.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-4 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                          >
                            Save Quote
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="text-xs space-y-1">
                          <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            {q.companyName} · {q.occasion}
                          </p>
                          <p className="text-[#786259] dark:text-[#C9B7AE] tabular-nums">
                            {q.quantity} boxes @ {formatInr(q.budgetPerBoxInr)} · PIN{' '}
                            {q.deliveryPincode} · Contact: {q.contactName}
                          </p>
                          {q.notes && <p className="text-[#786259] dark:text-[#C9B7AE]">{q.notes}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`Status for ${q.companyName}`}
                            value={q.status}
                            onChange={(e) =>
                              void updateCorporateQuoteStatus(
                                q.id,
                                e.target.value as CorporateQuoteRecord['status']
                              ).then(() =>
                                flash('ok', `Quote for ${q.companyName} set to ${e.target.value}.`)
                              )
                            }
                            className="px-2.5 py-1.5 text-xs bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                          >
                            {QUOTE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuoteId(q.id);
                              setEditQuoteForm({
                                companyName: q.companyName,
                                contactName: q.contactName,
                                occasion: q.occasion,
                                quantity: q.quantity,
                                budgetPerBoxInr: q.budgetPerBoxInr,
                                deliveryPincode: q.deliveryPincode,
                                notes: q.notes,
                                status: q.status,
                              });
                            }}
                            aria-label={`Edit quote ${q.companyName}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#8B6D62] text-[#8B6D62] dark:text-[#D6B8AA] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {confirmDeleteKey === deleteKey ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteQuote(q.id)}
                                className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2.5 py-1.5 text-xs border border-[#E8DDD3] dark:border-[#3D312C] rounded-full cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(deleteKey)}
                              aria-label={`Delete quote ${q.companyName}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}


      {/* ==================== 5. LIVE SYSTEM HEALTH MONITOR ==================== */}
      {section === 'health' && (
        <section className="space-y-5" aria-label="Live System Health Diagnostics">
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Live Infrastructure &amp; Integration Health Checks
                </h3>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">
                  Real-time connectivity checks for Payment Gateway (Razorpay), Google Maps &amp;
                  Geocoding, Gemini AI, Cloud Firestore, Logistics PIN Engine, and Webhooks. All
                  failures also log diagnostics to your browser &amp; server console.
                </p>
              </div>
              <button
                type="button"
                disabled={healthLoading}
                onClick={() => void runHealthChecks(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
                {healthLoading ? 'Probing Live APIs…' : 'Re-run All Live Checks'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800">
                <p className="text-emerald-800 dark:text-emerald-300 font-medium">Working Live</p>
                <p className="font-mono text-2xl font-semibold text-emerald-900 dark:text-emerald-200 mt-0.5">
                  {healthSummaryCounts.working}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800">
                <p className="text-amber-800 dark:text-amber-300 font-medium">Sandbox / Fallback</p>
                <p className="font-mono text-2xl font-semibold text-amber-900 dark:text-amber-200 mt-0.5">
                  {healthSummaryCounts.sandboxOrFallback}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800">
                <p className="text-rose-800 dark:text-rose-300 font-medium">Failing / Action Needed</p>
                <p className="font-mono text-2xl font-semibold text-rose-900 dark:text-rose-200 mt-0.5">
                  {healthSummaryCounts.failing}
                </p>
              </div>
            </div>

            {healthReport && (
              <p className="text-[11px] font-mono text-[#786259] dark:text-[#C9B7AE]">
                Last checked: {new Date(healthReport.checkedAt).toLocaleTimeString()} · Total probe
                time: {healthReport.totalDurationMs}ms · Env: {healthReport.environment}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {combinedHealthChecks.map((item) => {
              const isWorking = item.status === 'working';
              const isFailing = item.status === 'failing';
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-5 space-y-2.5 bg-[#FFFDFB] dark:bg-[#211A17] ${
                    isFailing
                      ? 'border-rose-300 dark:border-rose-800'
                      : isWorking
                      ? 'border-emerald-200 dark:border-emerald-900'
                      : 'border-amber-200 dark:border-amber-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8B6D62] dark:text-[#D6B8AA]">
                        {item.category}
                      </span>
                      <h4 className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                        {item.name}
                      </h4>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase rounded-full shrink-0 ${
                        isFailing
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                          : isWorking
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isFailing ? (
                        <XCircle className="w-3 h-3" />
                      ) : isWorking ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {item.status}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F1E6DF]">
                    {item.summary}
                  </p>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                    {item.detail}
                  </p>

                  {item.actionHint && (
                    <div className="p-2.5 rounded-xl bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-[11px] text-[#5E4942] dark:text-[#DFCFC6]">
                      <strong>Next step:</strong> {item.actionHint}
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-between text-[10.5px] font-mono text-[#9B857B]">
                    <span>Check ID: {item.id}</span>
                    <span>Latency: {item.latencyMs}ms</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== 6. STORE POLICY ==================== */}
      {section === 'policy' && (
        <section className="space-y-6">
          <form
            onSubmit={(e) => void handleSavePolicy(e)}
            className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-5"
          >
            <div>
              <h3 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Global Checkout, Shipping &amp; Hybrid Deposit Rules
              </h3>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">
                Changes immediately govern storefront cart calculations and persist to{' '}
                <code className="font-mono">/storeConfig/policy</code> when synced to Cloud Firestore.
              </p>
            </div>

            <label className="flex items-center gap-3 p-4 rounded-xl bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={policyAllowHybrid}
                onChange={(e) => setPolicyAllowHybrid(e.target.checked)}
              />
              <span>
                <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                  Allow Hybrid UPI Deposit + Cash at Door
                </strong>{' '}
                for custom handcrafted orders above the minimum threshold
              </span>
            </label>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label htmlFor="pol-min" className="block font-medium mb-1">
                  Hybrid Min Order (INR)
                </label>
                <input
                  id="pol-min"
                  type="number"
                  min={500}
                  max={50000}
                  value={policyMinOrder}
                  onChange={(e) => setPolicyMinOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="pol-pct" className="block font-medium mb-1">
                  Hybrid Upfront UPI (%)
                </label>
                <input
                  id="pol-pct"
                  type="number"
                  min={10}
                  max={90}
                  value={policyDepositPct}
                  onChange={(e) => setPolicyDepositPct(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="pol-ship" className="block font-medium mb-1">
                  Free Shipping Threshold (INR)
                </label>
                <input
                  id="pol-ship"
                  type="number"
                  min={0}
                  max={25000}
                  value={policyFreeShipping}
                  onChange={(e) => setPolicyFreeShipping(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
              >
                Save Store Policy
              </button>
            </div>
          </form>

          {/* Live Razorpay & Endpoint Readiness Diagnostics */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Live Payment Gateway &amp; API Diagnostics
              </h3>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-[#8B6D62] dark:text-[#E5C9BC]">
                Host: {typeof window !== 'undefined' ? window.location.hostname : 'server'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1">
                <p className="font-semibold">
                  1. Razorpay Mode:{' '}
                  <span className="font-mono text-[#8B6D62] dark:text-[#E5C9BC]">
                    {gatewayDiag
                      ? gatewayDiag.mode === 'live'
                        ? 'LIVE KEYS ACTIVE'
                        : 'SANDBOX READY'
                      : 'Checking…'}
                  </span>
                </p>
                <p className="text-[#786259] dark:text-[#C9B7AE]">
                  Add <code className="font-mono">RAZORPAY_KEY_ID</code> &amp;{' '}
                  <code className="font-mono">RAZORPAY_KEY_SECRET</code> in server secrets for live
                  HMAC settlement. All API errors are logged to the browser &amp; server console.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1">
                <p className="font-semibold">
                  2. API Runtime:{' '}
                  <span className="font-mono text-[#8B6D62] dark:text-[#E5C9BC]">
                    {gatewayDiag
                      ? gatewayDiag.backendReachable
                        ? 'EXPRESS API ONLINE'
                        : 'STATIC ZERO-BILLING ENGINE'
                      : 'Checking…'}
                  </span>
                </p>
                <p className="text-[#786259] dark:text-[#C9B7AE]">
                  Automatically switches between Express API routes and zero-billing client engines
                  on GitHub Pages without JSON parse errors.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1">
                <p className="font-semibold">
                  3. Cloud Firestore:{' '}
                  <span className="font-mono text-[#8B6D62] dark:text-[#E5C9BC]">
                    {isCloudAdminSynced ? 'SYNCED' : 'LOCAL SESSION'}
                  </span>
                </p>
                <p className="text-[#786259] dark:text-[#C9B7AE]">
                  Ensure this hostname is listed under Firebase Console → Auth → Settings →
                  Authorized domains for Google/GitHub sign-in.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
