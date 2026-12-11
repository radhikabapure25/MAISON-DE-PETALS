import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  formatInr,
  isValidIndianPincode,
  MAX_SUB_ADMINS,
  PRIMARY_ADMIN_EMAIL,
} from '../domain/commerce';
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

type AdminSection = 'products' | 'orders' | 'users' | 'quotes' | 'subadmins' | 'policy';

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
    isAdmin,
    isPrimaryAdmin,
    isSubAdmin,
    isCloudAdminSynced,
    subAdmins,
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
    addSubAdmin,
    toggleSubAdminActive,
    removeSubAdmin,
  } = useAuth();

  const [section, setSection] = useState<AdminSection>('products');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // --- Products CRUD State ---
  const [productSearch, setProductSearch] = useState('');
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const [newProdTitle, setNewProdTitle] = useState('');
  const [newProdCategory, setNewProdCategory] = useState<ProductCategory>('Keepsakes');
  const [newProdPrice, setNewProdPrice] = useState(899);
  const [newProdFulfillment, setNewProdFulfillment] = useState<FulfillmentType>('MADE_TO_ORDER');
  const [newProdLeadDays, setNewProdLeadDays] = useState(3);
  const [newProdSlot, setNewProdSlot] = useState<GiftBoxSizeSlot>('SMALL');
  const [newProdBoxEligible, setNewProdBoxEligible] = useState(true);
  const [newProdCustomizable, setNewProdCustomizable] = useState(true);
  const [newProdStock, setNewProdStock] = useState(25);

  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editProdForm, setEditProdForm] = useState<{
    title: string;
    category: ProductCategory;
    priceInr: number;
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

  // --- Store Policy Form State ---
  const [policyAllowHybrid, setPolicyAllowHybrid] = useState(storePolicy.allowHybridDeposit);
  const [policyMinOrder, setPolicyMinOrder] = useState(storePolicy.hybridMinOrderInr);
  const [policyDepositPct, setPolicyDepositPct] = useState(storePolicy.hybridDepositPercent);
  const [policyFreeShipping, setPolicyFreeShipping] = useState(storePolicy.freeShippingThresholdInr);

  // --- Sub-Admin Team Form State (up to 10 Google accounts) ---
  const [newSubEmail, setNewSubEmail] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubRole, setNewSubRole] = useState('Operations Lead');
  const [subSubmitting, setSubSubmitting] = useState(false);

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

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return sellerProducts;
    return sellerProducts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sellerName.toLowerCase().includes(q)
    );
  }, [sellerProducts, productSearch]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'ALL' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.itemSummary.toLowerCase().includes(q) ||
        o.destPincode.includes(q)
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

  // Strict Primary Admin + verified Google Sub-Admin guard
  if (!isAdmin) {
    return (
      <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-8 text-center space-y-2">
        <Shield className="w-8 h-8 text-[#8B6D62] dark:text-[#D6B8AA] mx-auto" />
        <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
          Restricted Admin Dashboard
        </p>
        <p className="text-sm text-[#786259] dark:text-[#C9B7AE] max-w-md mx-auto">
          Admin dashboard access is reserved for{' '}
          <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{PRIMARY_ADMIN_EMAIL}</strong> and
          up to {MAX_SUB_ADMINS} authorized Sub-Admins signed in with their Google accounts.
        </p>
      </div>
    );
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
    try {
      await createSellerProduct({
        title: newProdTitle,
        category: newProdCategory,
        priceInr: newProdPrice,
        fulfillmentType: newProdFulfillment,
        craftingLeadDays: newProdFulfillment === 'READY_TO_SHIP' ? 1 : newProdLeadDays,
        giftBoxEligible: newProdBoxEligible,
        giftBoxSizeSlot: newProdSlot,
        isCustomizable: newProdCustomizable,
        stockQty: newProdStock,
      });
      setNewProdTitle('');
      setShowCreateProduct(false);
      flash('ok', 'Studio product created and added to catalog.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not create product.');
    }
  };

  const startEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setEditProdForm({
      title: p.title,
      category: p.category,
      priceInr: p.variants[0]?.priceInr ?? 799,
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
    try {
      await updateAdminProduct(editingProductId, editProdForm);
      setEditingProductId(null);
      setEditProdForm(null);
      flash('ok', 'Product updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update product.');
    }
  };

  const handleToggleProductActive = async (p: Product) => {
    try {
      await updateAdminProduct(p.id, {
        title: p.title,
        category: p.category,
        priceInr: p.variants[0]?.priceInr ?? 799,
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

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteAdminProduct(productId);
      setConfirmDeleteKey(null);
      flash('ok', 'Product permanently deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to delete product.');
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

  const handleAddSubAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubSubmitting(true);
    try {
      await addSubAdmin({
        email: newSubEmail,
        displayName: newSubName,
        roleLabel: newSubRole,
      });
      setNewSubEmail('');
      setNewSubName('');
      setNewSubRole('Operations Lead');
      flash(
        'ok',
        'Sub-Admin added! They can now sign in via Continue with Google to access this dashboard.'
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Unable to add Sub-Admin.');
    } finally {
      setSubSubmitting(false);
    }
  };

  const handleToggleSubAdmin = async (id: string, currentActive: boolean, name: string) => {
    try {
      await toggleSubAdminActive(id);
      flash(
        'ok',
        currentActive
          ? `${name} paused — their Google Sub-Admin access is suspended.`
          : `${name} reactivated — their Google Sub-Admin access is restored.`
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Unable to update Sub-Admin status.');
    }
  };

  const handleRemoveSubAdmin = async (id: string, name: string) => {
    try {
      await removeSubAdmin(id);
      setConfirmDeleteKey(null);
      flash('ok', `${name} removed from the Sub-Admin team.`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Unable to remove Sub-Admin.');
    }
  };

  const navItems: Array<{
    id: AdminSection;
    label: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'products', label: 'Products', badge: String(sellerProducts.length), icon: Package },
    { id: 'orders', label: 'Orders', badge: String(orders.length), icon: ShoppingBag },
    { id: 'users', label: 'Users & Sellers', badge: String(allUsers.length), icon: Users },
    { id: 'quotes', label: 'Bulk Quotes', badge: String(quotes.length), icon: Briefcase },
    {
      id: 'subadmins',
      label: 'Sub-Admins',
      badge: `${subAdmins.length}/${MAX_SUB_ADMINS}`,
      icon: UserPlus,
    },
    { id: 'policy', label: 'Store Policy', icon: Settings },
  ];

  const activeSubAdminCount = subAdmins.filter((m) => m.active).length;
  const remainingSubSlots = Math.max(0, MAX_SUB_ADMINS - subAdmins.length);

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
              {isPrimaryAdmin
                ? `Primary Owner Admin · ${subAdmins.length}/${MAX_SUB_ADMINS} Google Sub-Admins`
                : `Google Sub-Admin · Authorized by ${PRIMARY_ADMIN_EMAIL}`}
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Maison de Petals Admin Dashboard
            </h2>
            <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-0.5">
              Signed in as{' '}
              <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                {profile?.email || PRIMARY_ADMIN_EMAIL}
              </strong>
              {isSubAdmin
                ? ' · Verified via Google Account (Store CRUD Enabled)'
                : isCloudAdminSynced
                ? ' · Connected live to Cloud Firestore'
                : ' · Local admin session (Sign in with Google to sync changes & Sub-Admins to Cloud Firestore)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

      {/* ==================== 1. PRODUCTS CRUD ==================== */}
      {section === 'products' && (
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#8B6D62] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search studio products…"
                aria-label="Search studio products"
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC]"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowCreateProduct((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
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
                        <div className="space-y-1">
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
                          </div>
                          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                            {p.category} · {formatInr(p.variants[0]?.priceInr ?? 0)} · Stock:{' '}
                            {p.variants[0]?.stockQty ?? 0} · {p.fulfillmentType} ({p.craftingLeadDays}d) ·
                            Studio: {p.sellerName}
                          </p>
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
                          {confirmDeleteKey === deleteKey ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteProduct(p.id)}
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
                              aria-label={`Delete ${p.title}`}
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

      {/* ==================== 2. ORDERS CRUD ==================== */}
      {section === 'orders' && (
        <section className="space-y-5">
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

            <button
              type="button"
              onClick={() => setShowCreateOrder((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {showCreateOrder ? 'Close Form' : 'Create Studio Order'}
            </button>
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
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                              {order.orderNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{order.customerName}</span>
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
                          <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                            {order.estimatedDeliveryText} · {order.paymentMethod} · Created{' '}
                            {order.createdAtLabel}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
            Primary Owner Admin is permanently locked to{' '}
            <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{PRIMARY_ADMIN_EMAIL}</strong>.
            To invite up to {MAX_SUB_ADMINS} Google-authenticated Sub-Admins, open the{' '}
            <button
              type="button"
              onClick={() => setSection('subadmins')}
              className="font-semibold text-[#8B6D62] dark:text-[#D6B8AA] underline cursor-pointer"
            >
              Sub-Admins ({subAdmins.length}/{MAX_SUB_ADMINS})
            </button>{' '}
            tab.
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

      {/* ==================== 5. GOOGLE SUB-ADMINS (UP TO 10) ==================== */}
      {section === 'subadmins' && (
        <section className="space-y-5">
          {/* Capacity Overview Card */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Google-Authenticated Sub-Admin Team ({subAdmins.length}/{MAX_SUB_ADMINS})
                </h3>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">
                  Invited Sub-Admins must sign in using their <strong>Google Account</strong>{' '}
                  (verified email via Google OAuth). Active Sub-Admins can manage products, orders,
                  users, bulk quotes, and store policy — only Primary Owner Admin (
                  <strong>{PRIMARY_ADMIN_EMAIL}</strong>) can add, pause, or remove Sub-Admins.
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC] tabular-nums">
                  {activeSubAdminCount} Active · {remainingSubSlots} Slots Left
                </p>
                <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                  Strict Firestore cap: max {MAX_SUB_ADMINS} people
                </p>
              </div>
            </div>

            {/* Slot Usage Bar */}
            <div className="w-full h-2.5 rounded-full bg-[#F4ECE4] dark:bg-[#2B221E] overflow-hidden">
              <div
                className="h-full bg-[#8B6D62] dark:bg-[#D6B8AA] transition-all duration-300"
                style={{ width: `${Math.min(100, (subAdmins.length / MAX_SUB_ADMINS) * 100)}%` }}
              />
            </div>

            {!isPrimaryAdmin && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                You are viewing the Sub-Admin roster in read-only mode. Only Primary Owner Admin (
                <strong>{PRIMARY_ADMIN_EMAIL}</strong>) can add, pause, or remove Sub-Admins.
              </div>
            )}
          </div>

          {/* Add Sub-Admin Form (Primary Owner Admin Only) */}
          {isPrimaryAdmin && (
            <form
              onSubmit={(e) => void handleAddSubAdmin(e)}
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  Invite New Google Sub-Admin
                </h4>
                {remainingSubSlots === 0 && (
                  <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                    All {MAX_SUB_ADMINS} slots filled — remove a member to add another
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label htmlFor="subadmin-email" className="block font-medium mb-1">
                    Google Account Email
                  </label>
                  <input
                    id="subadmin-email"
                    type="email"
                    required
                    disabled={remainingSubSlots === 0 || subSubmitting}
                    value={newSubEmail}
                    onChange={(e) => setNewSubEmail(e.target.value)}
                    placeholder="e.g., operations@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg disabled:opacity-50"
                  />
                </div>
                <div>
                  <label htmlFor="subadmin-name" className="block font-medium mb-1">
                    Full Name
                  </label>
                  <input
                    id="subadmin-name"
                    type="text"
                    required
                    disabled={remainingSubSlots === 0 || subSubmitting}
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder="e.g., Aarav Mehta"
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg disabled:opacity-50"
                  />
                </div>
                <div>
                  <label htmlFor="subadmin-role" className="block font-medium mb-1">
                    Role / Responsibility
                  </label>
                  <input
                    id="subadmin-role"
                    type="text"
                    disabled={remainingSubSlots === 0 || subSubmitting}
                    value={newSubRole}
                    onChange={(e) => setNewSubRole(e.target.value)}
                    placeholder="Operations Lead / Catalog Manager"
                    className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                  Once added, ask them to open <strong>Sign In → Continue with Google</strong> using
                  the exact email above.
                </p>
                <button
                  type="submit"
                  disabled={remainingSubSlots === 0 || subSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  {subSubmitting ? 'Saving…' : 'Add Google Sub-Admin'}
                </button>
              </div>
            </form>
          )}

          {/* Sub-Admin Roster List */}
          {subAdmins.length === 0 ? (
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-8 text-center space-y-2">
              <UserPlus className="w-7 h-7 text-[#9B857B] mx-auto" />
              <p className="font-display text-lg text-[#4A3731] dark:text-[#F9F2EC]">
                No Sub-Admins invited yet
              </p>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] max-w-md mx-auto">
                Add up to {MAX_SUB_ADMINS} trusted team members above. Each Sub-Admin authenticates
                with their Google account and gets real-time store CRUD access.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {subAdmins.map((member, index) => {
                const deleteKey = `subadmin:${member.id}`;
                return (
                  <div
                    key={member.id}
                    className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-[#8B6D62] dark:text-[#D6B8AA]">
                          #{index + 1}
                        </span>
                        <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                          {member.displayName}
                        </p>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            member.active
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {member.active ? 'Active' : 'Paused'}
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259] dark:text-[#D6B8AA]">
                          Google Login Required
                        </span>
                      </div>
                      <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                        <span className="font-mono text-[#4A3731] dark:text-[#E5D7CE]">
                          {member.email}
                        </span>{' '}
                        · {member.roleLabel} · Added{' '}
                        {new Date(member.addedAtIso).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>

                    {isPrimaryAdmin && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleSubAdmin(member.id, member.active, member.displayName)
                          }
                          aria-label={`${member.active ? 'Pause' : 'Reactivate'} ${member.displayName}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#8B6D62] text-[#8B6D62] dark:text-[#D6B8AA] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] cursor-pointer"
                        >
                          {member.active ? (
                            <PauseCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5" />
                          )}
                          {member.active ? 'Pause' : 'Reactivate'}
                        </button>

                        {confirmDeleteKey === deleteKey ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleRemoveSubAdmin(member.id, member.displayName)
                              }
                              className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-full hover:bg-rose-800 cursor-pointer"
                            >
                              Confirm Remove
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
                            aria-label={`Remove ${member.displayName}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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

          {/* Razorpay Go-Live Reference */}
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Razorpay Live Payments Checklist
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1">
                <p className="font-semibold">1. Complete Razorpay KYC</p>
                <p className="text-[#786259] dark:text-[#C9B7AE]">
                  Activate UPI, Cards, and NetBanking inside your verified Razorpay dashboard.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1">
                <p className="font-semibold">2. Add Server Secrets</p>
                <p className="text-[#786259] dark:text-[#C9B7AE]">
                  Configure <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                  <code className="font-mono">RAZORPAY_KEY_SECRET</code> in server environment
                  secrets.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1">
                <p className="font-semibold">3. Live HMAC Verification</p>
                <p className="text-[#786259] dark:text-[#C9B7AE]">
                  Checkout switches automatically from preview mode to verified live Razorpay orders.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
