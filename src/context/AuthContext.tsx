import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  githubProvider,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { DEFAULT_STORE_POLICY, IMG_BIRTHDAY_HAMPER, INITIAL_CATALOG } from '../domain/catalog';
import {
  isStrictAdminEmail,
  PRIMARY_ADMIN_EMAIL,
} from '../domain/commerce';
import {
  authLoginApi,
  authRegisterApi,
  authSendOtpApi,
  authVerifyOtpApi,
} from '../domain/apiClient';
import {
  sanitizeGalleryImages,
  validateDeliveryAddress,
  validateSafeImageUrl,
} from '../domain/addressAndMedia';
import type {
  CorporateQuoteRecord,
  DeliveryAddress,
  OrderRecord,
  OrderStatus,
  Product,
  Role,
  SavedAddressRecord,
  StorePolicy,
  UserProfileRecord,
} from '../domain/types';

const LOCAL_GUEST_ORDERS_KEY = 'mdp_guest_orders_v1';
const LOCAL_ADMIN_PRODUCTS_KEY = 'mdp_admin_products_v1';
const LOCAL_STORE_POLICY_KEY = 'mdp_store_policy_v1';
const LOCAL_SAVED_ADDRESSES_KEY = 'mdp_saved_addresses_v1';

function readLocalSavedAddresses(): SavedAddressRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SAVED_ADDRESSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedAddressRecord[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

function writeLocalSavedAddresses(list: SavedAddressRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_SAVED_ADDRESSES_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Ignore storage quota issues
  }
}

function serializeDeliveryAddressForFirestore(addr?: DeliveryAddress): Record<string, unknown> | undefined {
  if (!addr) return undefined;
  const check = validateDeliveryAddress(addr);
  if (!check.valid || !check.sanitized) return undefined;
  const s = check.sanitized;
  return {
    recipientName: s.recipientName,
    phone: s.phone,
    ...(s.alternatePhone ? { alternatePhone: s.alternatePhone } : {}),
    addressType: s.addressType,
    flatOrHouse: s.flatOrHouse,
    streetArea: s.streetArea,
    landmark: s.landmark,
    locality: s.locality,
    city: s.city,
    state: s.state,
    pincode: s.pincode,
    ...(s.deliveryInstructions ? { deliveryInstructions: s.deliveryInstructions } : {}),
    lat: s.lat,
    lng: s.lng,
    pinSource: s.pinSource,
    ...(s.formattedPinAddress ? { formattedPinAddress: s.formattedPinAddress } : {}),
  };
}

function parseDeliveryAddressFromFirestore(raw: unknown): DeliveryAddress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const check = validateDeliveryAddress({
    recipientName: typeof r.recipientName === 'string' ? r.recipientName : '',
    phone: typeof r.phone === 'string' ? r.phone : '',
    alternatePhone: typeof r.alternatePhone === 'string' ? r.alternatePhone : undefined,
    addressType: r.addressType === 'WORK' || r.addressType === 'OTHER' ? r.addressType : 'HOME',
    flatOrHouse: typeof r.flatOrHouse === 'string' ? r.flatOrHouse : '',
    streetArea: typeof r.streetArea === 'string' ? r.streetArea : '',
    landmark: typeof r.landmark === 'string' ? r.landmark : '',
    locality: typeof r.locality === 'string' ? r.locality : '',
    city: typeof r.city === 'string' ? r.city : '',
    state: typeof r.state === 'string' ? r.state : '',
    pincode: typeof r.pincode === 'string' ? r.pincode : '',
    deliveryInstructions:
      typeof r.deliveryInstructions === 'string' ? r.deliveryInstructions : undefined,
    lat: Number(r.lat),
    lng: Number(r.lng),
    pinSource:
      r.pinSource === 'GPS' || r.pinSource === 'MAP_PIN' ? r.pinSource : 'PINCODE_CENTER',
    formattedPinAddress:
      typeof r.formattedPinAddress === 'string' ? r.formattedPinAddress : undefined,
  });
  return check.valid ? check.sanitized : undefined;
}

function readLocalGuestOrders(): OrderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_GUEST_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OrderRecord[]).slice(0, 50) : [];
  } catch {
    return [];
  }
}

function writeLocalGuestOrders(list: OrderRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_GUEST_ORDERS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

function readLocalAdminProducts(): Product[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ADMIN_PRODUCTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Product[]).slice(0, 100) : [];
  } catch {
    return [];
  }
}

function writeLocalAdminProducts(list: Product[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_ADMIN_PRODUCTS_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    // Ignore storage quota issues
  }
}

function readLocalStorePolicy(): StorePolicy {
  if (typeof window === 'undefined') return DEFAULT_STORE_POLICY;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_POLICY_KEY);
    if (!raw) return DEFAULT_STORE_POLICY;
    const parsed = JSON.parse(raw) as Partial<StorePolicy>;
    return {
      allowHybridDeposit:
        typeof parsed.allowHybridDeposit === 'boolean'
          ? parsed.allowHybridDeposit
          : DEFAULT_STORE_POLICY.allowHybridDeposit,
      hybridMinOrderInr:
        typeof parsed.hybridMinOrderInr === 'number'
          ? parsed.hybridMinOrderInr
          : DEFAULT_STORE_POLICY.hybridMinOrderInr,
      hybridDepositPercent:
        typeof parsed.hybridDepositPercent === 'number'
          ? parsed.hybridDepositPercent
          : DEFAULT_STORE_POLICY.hybridDepositPercent,
      freeShippingThresholdInr:
        typeof parsed.freeShippingThresholdInr === 'number'
          ? parsed.freeShippingThresholdInr
          : DEFAULT_STORE_POLICY.freeShippingThresholdInr,
    };
  } catch {
    return DEFAULT_STORE_POLICY;
  }
}

function writeLocalStorePolicy(policy: StorePolicy) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORE_POLICY_KEY, JSON.stringify(policy));
  } catch {
    // Ignore storage quota issues
  }
}


export interface OtpChallengeResponse {
  ok: boolean;
  identifier: string;
  channel: 'email' | 'phone';
  expiresInSec: number;
  deliveryMode: 'live' | 'preview';
  previewOtp?: string;
}

export interface CredentialUserSession {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  otpVerified: boolean;
}

interface AuthContextValue {
  user: User | null;
  credentialUser: CredentialUserSession | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  isCloudAdminSynced: boolean;
  authMethod: 'google' | 'github' | 'credentials' | 'otp' | null;
  otpVerified: boolean;
  profile: UserProfileRecord | null;
  authReady: boolean;
  authError: string | null;
  clearAuthError: () => void;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  activeWorkspaceRole: Role;
  setActiveWorkspaceRole: (role: Role) => void;
  signInWithGoogle: () => Promise<boolean>;
  signInWithGitHub: () => Promise<boolean>;
  registerWithCredentials: (input: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    requireOtp?: boolean;
  }) => Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }>;
  loginWithCredentials: (input: {
    email: string;
    password: string;
    requireOtp?: boolean;
  }) => Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }>;
  sendOtp: (input: {
    identifier: string;
    purpose?: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
    name?: string;
  }) => Promise<OtpChallengeResponse>;
  verifyOtp: (input: { identifier: string; code: string; name?: string }) => Promise<void>;
  signOutUser: () => Promise<void>;
  orders: OrderRecord[];
  quotes: CorporateQuoteRecord[];
  sellerProducts: Product[];
  allUsers: UserProfileRecord[];
  savedAddresses: SavedAddressRecord[];
  storePolicy: StorePolicy;
  saveCustomerAddress: (
    address: DeliveryAddress,
    options?: { id?: string; isDefault?: boolean }
  ) => Promise<SavedAddressRecord>;
  deleteCustomerAddress: (addressId: string) => Promise<void>;
  setDefaultCustomerAddress: (addressId: string) => Promise<void>;
  saveOrderToFirestore: (order: Omit<OrderRecord, 'id' | 'createdAtLabel'>) => Promise<OrderRecord>;
  updateOrderStatusInFirestore: (orderId: string, nextStatus: OrderStatus) => Promise<void>;
  saveCorporateQuote: (quote: Omit<CorporateQuoteRecord, 'id' | 'requesterId' | 'status' | 'createdAtLabel'>) => Promise<void>;
  updateCorporateQuoteStatus: (quoteId: string, status: CorporateQuoteRecord['status']) => Promise<void>;
  createSellerProduct: (input: {
    title: string;
    subtitle?: string;
    description?: string;
    imageUrl?: string;
    galleryImages?: string[];
    variantLabel?: string;
    weightGrams?: number;
    pickupPincode?: string;
    material?: string;
    dimensions?: string;
    careInstructions?: string;
    category: Product['category'];
    priceInr: number;
    fulfillmentType: Product['fulfillmentType'];
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: Product['giftBoxSizeSlot'];
    isCustomizable: boolean;
    stockQty: number;
  }) => Promise<void>;
  updateAdminProduct: (
    productId: string,
    updates: {
      title: string;
      subtitle?: string;
      description?: string;
      imageUrl?: string;
      galleryImages?: string[];
      variantLabel?: string;
      weightGrams?: number;
      pickupPincode?: string;
      material?: string;
      dimensions?: string;
      careInstructions?: string;
      category: Product['category'];
      priceInr: number;
      fulfillmentType: Product['fulfillmentType'];
      craftingLeadDays: number;
      giftBoxEligible: boolean;
      giftBoxSizeSlot: Product['giftBoxSizeSlot'];
      isCustomizable: boolean;
      stockQty: number;
      active: boolean;
    }
  ) => Promise<void>;
  deleteAdminProduct: (productId: string) => Promise<void>;
  createAdminOrder: (input: {
    customerName: string;
    destPincode: string;
    deliveryAddress?: DeliveryAddress;
    itemSummary: string;
    itemCount: number;
    totalInr: number;
    paymentMethod: OrderRecord['paymentMethod'];
    status: OrderStatus;
    estimatedDeliveryText: string;
    hasCustomizableItems: boolean;
  }) => Promise<OrderRecord>;
  updateAdminOrder: (
    orderId: string,
    updates: {
      status: OrderStatus;
      customerName: string;
      destPincode: string;
      estimatedDeliveryText: string;
    }
  ) => Promise<void>;
  deleteAdminOrder: (orderId: string) => Promise<void>;
  updateAdminUser: (
    targetUid: string,
    updates: {
      displayName: string;
      sellerStudioName?: string;
      pickupPincode?: string;
      sellerApproved: boolean;
    }
  ) => Promise<void>;
  deleteAdminUser: (targetUid: string) => Promise<void>;
  updateAdminCorporateQuote: (
    quoteId: string,
    updates: {
      companyName: string;
      contactName: string;
      occasion: string;
      quantity: number;
      budgetPerBoxInr: number;
      deliveryPincode: string;
      notes: string;
      status: CorporateQuoteRecord['status'];
    }
  ) => Promise<void>;
  deleteAdminCorporateQuote: (quoteId: string) => Promise<void>;
  updateStorePolicy: (policy: StorePolicy) => Promise<void>;
  approveSellerRole: (targetUid: string, approved: boolean) => Promise<void>;
  requestSellerOnboarding: (studioName: string, pickupPincode: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [credentialUser, setCredentialUser] = useState<CredentialUserSession | null>(null);
  const credentialUserRef = useRef<CredentialUserSession | null>(null);
  // Bearer token kept strictly in React memory (never persisted to localStorage/sessionStorage)
  const [, setSessionToken] = useState<string | null>(null);
  const [authMethod, setAuthMethod] = useState<'google' | 'github' | 'credentials' | 'otp' | null>(null);
  const [googleOtpVerified, setGoogleOtpVerified] = useState(false);

  useEffect(() => {
    credentialUserRef.current = credentialUser;
  }, [credentialUser]);

  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeWorkspaceRole, setActiveWorkspaceRole] = useState<Role>('CUSTOMER');

  const [orders, setOrders] = useState<OrderRecord[]>(() => readLocalGuestOrders());
  const [quotes, setQuotes] = useState<CorporateQuoteRecord[]>([]);
  const [sellerProducts, setSellerProducts] = useState<Product[]>(() => readLocalAdminProducts());
  const [allUsers, setAllUsers] = useState<UserProfileRecord[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddressRecord[]>(() =>
    readLocalSavedAddresses()
  );
  const [storePolicy, setStorePolicy] = useState<StorePolicy>(() => readLocalStorePolicy());

  // Sync global store policy (publicly readable get on /storeConfig/policy)
  useEffect(() => {
    const policyRef = doc(db, 'storeConfig', 'policy');
    getDoc(policyRef)
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setStorePolicy({
            allowHybridDeposit: Boolean(d.allowHybridDeposit),
            hybridMinOrderInr: Number(d.hybridMinOrderInr ?? 1500),
            hybridDepositPercent: Number(d.hybridDepositPercent ?? 30),
            freeShippingThresholdInr: Number(d.freeShippingThresholdInr ?? 1499),
          });
        }
      })
      .catch((err) => {
        console.error('[Firestore API Error · storeConfig/policy]', {
          message: err instanceof Error ? err.message : String(err),
          code: (err as { code?: string })?.code,
        });
      });
  }, []);

  // Firebase Google Auth state + UserProfile bootstrap in /users/{uid}
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);

      if (!firebaseUser) {
        if (!credentialUserRef.current) {
          setProfile(null);
          setOrders(readLocalGuestOrders());
          setQuotes([]);
          setAllUsers([]);
          setActiveWorkspaceRole('CUSTOMER');
          setAuthMethod(null);
        }
        setAuthReady(true);
        return;
      }

      const isGoogleProvider = firebaseUser.providerData.some(
        (p) => p.providerId === 'google.com'
      );
      const detectedProvider = isGoogleProvider
        ? 'google'
        : firebaseUser.providerData[0]?.providerId === 'github.com'
        ? 'github'
        : 'google';
      setAuthMethod(detectedProvider);
      const userRef = doc(db, 'users', firebaseUser.uid);

      try {
        const isSolePrimary = Boolean(
          firebaseUser.emailVerified && isGoogleProvider && isStrictAdminEmail(firebaseUser.email)
        );
        const hasAdminPrivilege = isSolePrimary;
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          const initialRoles: Role[] = hasAdminPrivilege
            ? ['CUSTOMER', 'SELLER', 'ADMIN']
            : ['CUSTOMER'];

          const payload: Record<string, unknown> = {
            uid: firebaseUser.uid,
            displayName: (firebaseUser.displayName || 'Maison de Petals Member').slice(0, 100),
            email: (firebaseUser.email || 'member@maisondepetals.in').slice(0, 180),
            roles: initialRoles,
            sellerApproved: hasAdminPrivilege,
            ...(isSolePrimary
              ? { sellerStudioName: 'Maison de Petals Atelier', pickupPincode: '302001' }
              : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, payload);
          setProfile({
            uid: firebaseUser.uid,
            displayName: String(payload.displayName),
            email: String(payload.email),
            roles: initialRoles,
            sellerApproved: hasAdminPrivilege,
            sellerStudioName: isSolePrimary ? 'Maison de Petals Atelier' : undefined,
            pickupPincode: isSolePrimary ? '302001' : undefined,
          });
        } else {
          const data = snap.data();
          const rawRoles: Role[] = Array.isArray(data.roles) ? (data.roles as Role[]) : ['CUSTOMER'];
          const sanitizedRoles: Role[] = hasAdminPrivilege
            ? Array.from(new Set<Role>([...rawRoles, 'CUSTOMER', 'SELLER', 'ADMIN']))
            : rawRoles.filter((r) => r !== 'ADMIN');
          if (sanitizedRoles.length === 0) sanitizedRoles.push('CUSTOMER');

          setProfile({
            uid: String(data.uid),
            displayName: String(data.displayName),
            email: String(data.email),
            roles: sanitizedRoles,
            sellerApproved: hasAdminPrivilege ? true : Boolean(data.sellerApproved),
            sellerStudioName: data.sellerStudioName ? String(data.sellerStudioName) : undefined,
            pickupPincode: data.pickupPincode ? String(data.pickupPincode) : undefined,
          });
        }
      } catch (err) {
        console.error('Failed to bootstrap user profile:', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Public real-time Firestore catalog listener (syncs custom SKUs, edits & built-in hides to all shoppers)
  useEffect(() => {
    if (!authReady) return;
    const unsubscribe = onSnapshot(
      query(collection(db, 'products'), where('active', 'in', [true, false])),
      (snapshot) => {
        if (snapshot.docs.length === 0 && !user && readLocalAdminProducts().length > 0) {
          return;
        }
        const mapped: Product[] = snapshot.docs.map((d) => {
          const data = d.data();
          const baseMatch = INITIAL_CATALOG.find((p) => p.id === d.id);
          const rawImage = typeof data.imageUrl === 'string' ? data.imageUrl : '';
          const safePrimary =
            rawImage && validateSafeImageUrl(rawImage).valid
              ? rawImage
              : baseMatch?.imageUrl || IMG_BIRTHDAY_HAMPER;
          const rawGallery = Array.isArray(data.galleryImages)
            ? (data.galleryImages as unknown[]).filter(
                (u): u is string => typeof u === 'string' && validateSafeImageUrl(u).valid
              )
            : [];
          const galleryImages =
            rawGallery.length > 0
              ? rawGallery
              : baseMatch?.galleryImages && safePrimary === baseMatch.imageUrl
              ? baseMatch.galleryImages
              : [safePrimary];
          return {
            id: d.id,
            slug: d.id,
            sellerId: String(data.sellerId),
            sellerName: String(data.sellerName),
            pickupPincode:
              typeof data.pickupPincode === 'string' && data.pickupPincode.length === 6
                ? data.pickupPincode
                : baseMatch?.pickupPincode || '302001',
            title: String(data.title),
            subtitle:
              typeof data.subtitle === 'string' && data.subtitle.trim()
                ? data.subtitle.trim()
                : baseMatch?.subtitle || `Handcrafted by ${String(data.sellerName)}`,
            description:
              typeof data.description === 'string' && data.description.trim()
                ? data.description.trim()
                : baseMatch?.description ||
                  `Artisan SKU listed directly via Maison de Petals Seller Studio (${String(data.fulfillmentType)}).`,
            category: data.category,
            imageUrl: safePrimary,
            galleryImages,
            material: typeof data.material === 'string' ? data.material : baseMatch?.material,
            dimensions: typeof data.dimensions === 'string' ? data.dimensions : baseMatch?.dimensions,
            careInstructions:
              typeof data.careInstructions === 'string'
                ? data.careInstructions
                : baseMatch?.careInstructions,
            fulfillmentType: data.fulfillmentType,
            craftingLeadDays: Number(data.craftingLeadDays),
            giftBoxEligible: Boolean(data.giftBoxEligible),
            giftBoxSizeSlot: data.giftBoxSizeSlot,
            isCustomizable: Boolean(data.isCustomizable),
            customizationSchema: data.isCustomizable
              ? baseMatch?.customizationSchema || {
                  allowGiftNote: true,
                  maxGiftNoteChars: 120,
                  allowEngraving: true,
                  maxEngravingChars: 20,
                }
              : {},
            model3DType: baseMatch?.model3DType || 'photo_frame',
            variants: [
              {
                id: `${d.id}-std`,
                label:
                  typeof data.variantLabel === 'string' && data.variantLabel.trim()
                    ? data.variantLabel.trim()
                    : baseMatch?.variants[0]?.label || 'Studio Edition',
                priceInr: Number(data.priceInr),
                weightGrams:
                  typeof data.weightGrams === 'number' && data.weightGrams >= 50
                    ? Math.round(data.weightGrams)
                    : baseMatch?.variants[0]?.weightGrams || 350,
                stockQty: Number(data.stockQty),
              },
            ],
            rating: baseMatch?.rating ?? 4.9,
            reviewCount: baseMatch?.reviewCount ?? 1,
            active: Boolean(data.active),
          };
        });
        setSellerProducts(mapped);
      },
      (error) => {
        console.error('[Firestore API Error · products snapshot]', {
          code: (error as { code?: string })?.code,
          message: error.message,
        });
      }
    );
    return () => unsubscribe();
  }, [authReady, user]);

  // Firestore real-time listeners once Firebase auth is ready & authenticated
  useEffect(() => {
    if (!authReady || !user || !profile) return;

    const isGoogleCloud = user.providerData.some((p) => p.providerId === 'google.com');
    const isAdminUser = Boolean(
      user.emailVerified && isGoogleCloud && isStrictAdminEmail(user.email)
    );
    const isSellerUser = profile.roles.includes('SELLER') && profile.sellerApproved;

    const unsubscribers: Array<() => void> = [];

    const ordersPath = 'orders';
    const ordersQuery = isAdminUser
      ? query(collection(db, ordersPath))
      : isSellerUser && activeWorkspaceRole === 'SELLER'
      ? query(collection(db, ordersPath), where('sellerIds', 'array-contains', user.uid))
      : query(collection(db, ordersPath), where('customerId', '==', user.uid));

    unsubscribers.push(
      onSnapshot(
        ordersQuery,
        (snapshot) => {
          const mapped: OrderRecord[] = snapshot.docs.map((d) => {
            const data = d.data();
            const created = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
            return {
              id: d.id,
              orderNumber: String(data.orderNumber),
              customerId: String(data.customerId),
              customerName: String(data.customerName),
              destPincode: String(data.destPincode),
              deliveryAddress: parseDeliveryAddressFromFirestore(data.deliveryAddress),
              shippingMode: data.shippingMode,
              hasCustomizableItems: Boolean(data.hasCustomizableItems),
              codEligible: Boolean(data.codEligible),
              paymentMethod: data.paymentMethod,
              totalInr: Number(data.totalInr),
              upfrontPaidInr: Number(data.upfrontPaidInr),
              codBalanceInr: Number(data.codBalanceInr),
              itemCount: Number(data.itemCount),
              itemSummary: String(data.itemSummary),
              sellerIds: Array.isArray(data.sellerIds) ? data.sellerIds : [],
              estimatedDeliveryText: String(data.estimatedDeliveryText),
              status: data.status as OrderStatus,
              createdAtLabel: created.toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
            };
          });
          setOrders(mapped);
        },
        (error) => {
          console.error('Orders snapshot error:', error);
        }
      )
    );

    // Private PII-isolated saved delivery addresses (/users/{uid}/addresses)
    unsubscribers.push(
      onSnapshot(
        collection(db, 'users', user.uid, 'addresses'),
        (snapshot) => {
          const list: SavedAddressRecord[] = [];
          for (const d of snapshot.docs) {
            const raw = d.data();
            const parsed = parseDeliveryAddressFromFirestore(raw);
            if (!parsed) continue;
            list.push({
              ...parsed,
              id: d.id,
              isDefault: Boolean(raw.isDefault),
            });
          }
          list.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
          setSavedAddresses(list);
        },
        (error) => {
          console.error('[Firestore API Error · saved addresses]', {
            code: (error as { code?: string })?.code,
            message: error.message,
          });
        }
      )
    );

    const quotesPath = 'corporateQuotes';
    const quotesQuery = isAdminUser
      ? query(collection(db, quotesPath))
      : query(collection(db, quotesPath), where('requesterId', '==', user.uid));

    unsubscribers.push(
      onSnapshot(
        quotesQuery,
        (snapshot) => {
          const mapped: CorporateQuoteRecord[] = snapshot.docs.map((d) => {
            const data = d.data();
            const created = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
            return {
              id: d.id,
              requesterId: String(data.requesterId),
              companyName: String(data.companyName),
              contactName: String(data.contactName),
              occasion: String(data.occasion),
              quantity: Number(data.quantity),
              budgetPerBoxInr: Number(data.budgetPerBoxInr),
              deliveryPincode: String(data.deliveryPincode),
              notes: String(data.notes || ''),
              status: data.status,
              createdAtLabel: created.toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              }),
            };
          });
          setQuotes(mapped);
        },
        (error) => {
          console.error('Quotes snapshot error:', error);
        }
      )
    );

    if (isAdminUser) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'users')),
          (snapshot) => {
            const list: UserProfileRecord[] = snapshot.docs.map((d) => {
              const data = d.data();
              return {
                uid: String(data.uid),
                displayName: String(data.displayName),
                email: String(data.email),
                roles: Array.isArray(data.roles) ? (data.roles as Role[]) : ['CUSTOMER'],
                sellerApproved: Boolean(data.sellerApproved),
                sellerStudioName: data.sellerStudioName ? String(data.sellerStudioName) : undefined,
                pickupPincode: data.pickupPincode ? String(data.pickupPincode) : undefined,
              };
            });
            setAllUsers(list);
          },
          (error) => {
            console.error('Users snapshot error:', error);
          }
        )
      );
    }

    return () => {
      unsubscribers.forEach((fn) => fn());
    };
  }, [authReady, user, profile, activeWorkspaceRole]);

  const formatFirebasePopupError = (err: unknown, providerLabel: 'Google' | 'GitHub'): string => {
    const code = (err as { code?: string })?.code || '';
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    if (code === 'auth/unauthorized-domain') {
      return `${providerLabel} Sign-In is blocked because "${host}" is not yet in Firebase Authorized domains. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/popup-blocked') {
      return `${providerLabel} sign-in popup was blocked by your browser. Allow popups for "${host}" and try again.`;
    }
    if (code === 'auth/popup-closed-by-user') {
      return `${providerLabel} sign-in window was closed before finishing.`;
    }
    if (code === 'auth/operation-not-allowed') {
      return `${providerLabel} login needs to be enabled in Firebase Console → Authentication → Sign-in method.`;
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'An account with this email already exists via Google. Please sign in with Google instead.';
    }
    return err instanceof Error ? err.message : `${providerLabel} Sign-In was cancelled.`;
  };

  const signInWithGoogle = async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setCredentialUser(null);
      setSessionToken(null);
      setAuthMethod('google');
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code || 'unknown';
      const host = typeof window !== 'undefined' ? window.location.hostname : 'unknown';
      console.error('[Firebase Auth API Error · Google]', {
        provider: 'google.com',
        code,
        hostname: host,
        message: err instanceof Error ? err.message : String(err),
      });
      setAuthError(formatFirebasePopupError(err, 'Google'));
      return false;
    }
  };

  const signInWithGitHub = async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, githubProvider);
      setCredentialUser(null);
      setSessionToken(null);
      setAuthMethod('github');
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code || 'unknown';
      const host = typeof window !== 'undefined' ? window.location.hostname : 'unknown';
      console.error('[Firebase Auth API Error · GitHub]', {
        provider: 'github.com',
        code,
        hostname: host,
        message: err instanceof Error ? err.message : String(err),
      });
      setAuthError(formatFirebasePopupError(err, 'GitHub'));
      return false;
    }
  };

  const registerWithCredentials = async (input: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    requireOtp?: boolean;
  }): Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }> => {
    setAuthError(null);
    const result = await authRegisterApi(input);
    if (!result.ok) {
      console.error('[Auth API Error · Register]', { error: result.error });
      throw new Error(result.error || 'Could not create account.');
    }
    if (result.requiresOtp) {
      return {
        requiresOtp: true,
        challenge: {
          ok: true,
          identifier: result.challenge.identifier,
          channel: result.challenge.identifierType,
          expiresInSec: result.challenge.expiresInSeconds,
          deliveryMode: result.challenge.deliveryMode,
          previewOtp: result.challenge.previewOtp,
        },
      };
    }
    const sessionUser: CredentialUserSession = {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email || input.email.trim().toLowerCase(),
      phone: result.user.phone,
      otpVerified: Boolean(result.user.otpVerified),
    };
    const nextProfile: UserProfileRecord = {
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: ['CUSTOMER'],
      sellerApproved: false,
    };
    setSessionToken(String(result.token));
    setCredentialUser(sessionUser);
    setAuthMethod('credentials');
    setProfile(nextProfile);
    return { requiresOtp: false };
  };

  const loginWithCredentials = async (input: {
    email: string;
    password: string;
    requireOtp?: boolean;
  }): Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }> => {
    setAuthError(null);
    const result = await authLoginApi(input);
    if (!result.ok) {
      console.error('[Auth API Error · Login]', { error: result.error });
      throw new Error(result.error || 'Could not sign in.');
    }
    if (result.requiresOtp) {
      return {
        requiresOtp: true,
        challenge: {
          ok: true,
          identifier: result.challenge.identifier,
          channel: result.challenge.identifierType,
          expiresInSec: result.challenge.expiresInSeconds,
          deliveryMode: result.challenge.deliveryMode,
          previewOtp: result.challenge.previewOtp,
        },
      };
    }

    const sessionUser: CredentialUserSession = {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email || input.email.trim().toLowerCase(),
      phone: result.user.phone,
      otpVerified: Boolean(result.user.otpVerified),
    };
    const nextProfile: UserProfileRecord = {
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: ['CUSTOMER'],
      sellerApproved: false,
    };
    setSessionToken(String(result.token));
    setCredentialUser(sessionUser);
    setAuthMethod('credentials');
    setProfile(nextProfile);
    return { requiresOtp: false };
  };

  const sendOtp = async (input: {
    identifier: string;
    purpose?: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
    name?: string;
  }): Promise<OtpChallengeResponse> => {
    setAuthError(null);
    const result = await authSendOtpApi({
      identifier: input.identifier,
      purpose: input.purpose || 'LOGIN',
      name: input.name,
    });
    if (!result.ok) {
      console.error('[Auth API Error · Send OTP]', { error: result.error });
      throw new Error(result.error || 'Could not send 6-digit OTP.');
    }
    return {
      ok: true,
      identifier: result.data.identifier,
      channel: result.data.identifierType,
      expiresInSec: result.data.expiresInSeconds,
      deliveryMode: result.data.deliveryMode,
      previewOtp: result.data.previewOtp,
    };
  };

  const verifyOtp = async (input: { identifier: string; code: string; name?: string }): Promise<void> => {
    setAuthError(null);
    const result = await authVerifyOtpApi(input);
    if (!result.ok) {
      console.error('[Auth API Error · Verify OTP]', { error: result.error });
      throw new Error(result.error || 'OTP verification failed.');
    }

    if (user) {
      // Upgraded an active Google login session with 2FA OTP verification
      setGoogleOtpVerified(true);
      return;
    }

    const sessionUser: CredentialUserSession = {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email || '',
      phone: result.user.phone,
      otpVerified: true,
    };
    const nextProfile: UserProfileRecord = {
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: ['CUSTOMER'],
      sellerApproved: false,
    };
    setSessionToken(String(result.token));
    setCredentialUser(sessionUser);
    setAuthMethod(sessionUser.uid.startsWith('cred_') ? 'credentials' : 'otp');
    setProfile(nextProfile);
  };

  const signOutUser = async () => {
    setAuthError(null);
    if (user) {
      await signOut(auth);
    }
    setCredentialUser(null);
    setSessionToken(null);
    setAuthMethod(null);
    setGoogleOtpVerified(false);
    setProfile(null);
    setOrders(readLocalGuestOrders());
    setQuotes([]);
    setAllUsers([]);
    setActiveWorkspaceRole('CUSTOMER');
  };

  const isAuthenticated = Boolean(user || credentialUser);
  const otpVerified = Boolean(credentialUser?.otpVerified || googleOtpVerified);
  const isGoogleSession = Boolean(user?.providerData?.some((p) => p.providerId === 'google.com'));
  const isPrimaryAdmin = Boolean(
    user?.emailVerified && isGoogleSession && isStrictAdminEmail(user.email)
  );
  const isCloudAdminSynced = isPrimaryAdmin;
  const isAdmin = isPrimaryAdmin;
  const isApprovedSeller = Boolean(profile?.roles.includes('SELLER') && profile?.sellerApproved);

  // Never let a non-admin or non-seller session stay on ADMIN or SELLER tabs
  useEffect(() => {
    if (!isAdmin && activeWorkspaceRole === 'ADMIN') {
      setActiveWorkspaceRole('CUSTOMER');
    } else if (!isApprovedSeller && !isAdmin && activeWorkspaceRole === 'SELLER') {
      setActiveWorkspaceRole('CUSTOMER');
    }
  }, [isAdmin, isApprovedSeller, activeWorkspaceRole]);

  const assertAdmin = () => {
    if (!isPrimaryAdmin) {
      throw new Error(
        `Admin actions are restricted strictly to ${PRIMARY_ADMIN_EMAIL}.`
      );
    }
  };

  const saveCustomerAddress = async (
    address: DeliveryAddress,
    options?: { id?: string; isDefault?: boolean }
  ): Promise<SavedAddressRecord> => {
    const check = validateDeliveryAddress(address);
    if (!check.valid || !check.sanitized) {
      const firstErr = Object.values(check.errors)[0] || 'Please check all delivery address fields.';
      throw new Error(firstErr);
    }
    const sanitized = check.sanitized;
    const addressId = options?.id || `addr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const makeDefault = options?.isDefault ?? savedAddresses.length === 0;
    const record: SavedAddressRecord = {
      ...sanitized,
      id: addressId,
      isDefault: makeDefault,
    };

    if (!user) {
      setSavedAddresses((prev) => {
        const filtered = prev.filter((a) => a.id !== addressId);
        const normalized = makeDefault
          ? filtered.map((a) => ({ ...a, isDefault: false }))
          : filtered;
        const next = [record, ...normalized];
        writeLocalSavedAddresses(next);
        return next;
      });
      return record;
    }

    const path = `users/${user.uid}/addresses/${addressId}`;
    try {
      const payload = serializeDeliveryAddressForFirestore(sanitized);
      if (makeDefault) {
        const existingDefaults = savedAddresses.filter((a) => a.isDefault && a.id !== addressId);
        await Promise.all(
          existingDefaults.map((prevAddr) =>
            updateDoc(doc(db, 'users', user.uid, 'addresses', prevAddr.id), {
              isDefault: false,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined)
          )
        );
      }
      const existsAlready = savedAddresses.some((a) => a.id === addressId);
      if (existsAlready) {
        await updateDoc(doc(db, 'users', user.uid, 'addresses', addressId), {
          ...payload,
          isDefault: makeDefault,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'addresses', addressId), {
          ...payload,
          id: addressId,
          isDefault: makeDefault,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const deleteCustomerAddress = async (addressId: string) => {
    if (!user) {
      setSavedAddresses((prev) => {
        const next = prev.filter((a) => a.id !== addressId);
        writeLocalSavedAddresses(next);
        return next;
      });
      return;
    }
    const path = `users/${user.uid}/addresses/${addressId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'addresses', addressId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const setDefaultCustomerAddress = async (addressId: string) => {
    if (!user) {
      setSavedAddresses((prev) => {
        const next = prev.map((a) => ({ ...a, isDefault: a.id === addressId }));
        writeLocalSavedAddresses(next);
        return next;
      });
      return;
    }
    const target = savedAddresses.find((a) => a.id === addressId);
    if (!target) return;
    await saveCustomerAddress(target, { id: addressId, isDefault: true });
  };

  const saveOrderToFirestore = async (
    order: Omit<OrderRecord, 'id' | 'createdAtLabel'>
  ): Promise<OrderRecord> => {
    const orderId = `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowLabel = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    if (!user) {
      const localRecord: OrderRecord = {
        ...order,
        id: orderId,
        customerId: credentialUser?.uid || order.customerId || 'guest',
        createdAtLabel: nowLabel,
      };
      setOrders((prev) => {
        const next = [localRecord, ...prev];
        writeLocalGuestOrders(next);
        return next;
      });
      return localRecord;
    }

    const sellerIds = Array.from(new Set(order.sellerIds.filter(Boolean))).slice(0, 10);
    if (sellerIds.length === 0) sellerIds.push('seller-maison-studio');
    const serializedAddr = serializeDeliveryAddressForFirestore(order.deliveryAddress);
    const path = `orders/${orderId}`;
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderNumber: order.orderNumber.slice(0, 40),
        customerId: user.uid,
        customerName: (order.customerName || user.displayName || 'Customer').slice(0, 100),
        destPincode: order.destPincode.slice(0, 6),
        ...(serializedAddr ? { deliveryAddress: serializedAddr } : {}),
        shippingMode: order.shippingMode,
        hasCustomizableItems: order.hasCustomizableItems,
        codEligible: order.codEligible,
        paymentMethod: order.paymentMethod,
        totalInr: order.totalInr,
        upfrontPaidInr: order.upfrontPaidInr,
        codBalanceInr: order.codBalanceInr,
        itemCount: order.itemCount,
        itemSummary: order.itemSummary.slice(0, 500),
        sellerIds,
        estimatedDeliveryText: order.estimatedDeliveryText.slice(0, 140),
        status: 'CONFIRMED',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ...order, id: orderId, customerId: user.uid, sellerIds, createdAtLabel: nowLabel };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateOrderStatusInFirestore = async (orderId: string, nextStatus: OrderStatus) => {
    if (!user) {
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o));
        writeLocalGuestOrders(next);
        return next;
      });
      return;
    }
    const path = `orders/${orderId}`;
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const saveCorporateQuote = async (
    quote: Omit<CorporateQuoteRecord, 'id' | 'requesterId' | 'status' | 'createdAtLabel'>
  ) => {
    const quoteId = `quote-${Date.now()}`;
    const nowLabel = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    if (!user) {
      setQuotes((prev) => [
        {
          ...quote,
          id: quoteId,
          requesterId: credentialUser?.uid || 'guest',
          status: 'NEW',
          createdAtLabel: nowLabel,
        },
        ...prev,
      ]);
      return;
    }
    const path = `corporateQuotes/${quoteId}`;
    try {
      await setDoc(doc(db, 'corporateQuotes', quoteId), {
        requesterId: user.uid,
        companyName: quote.companyName.trim().slice(0, 120),
        contactName: quote.contactName.trim().slice(0, 100),
        occasion: quote.occasion.trim().slice(0, 80),
        quantity: quote.quantity,
        budgetPerBoxInr: quote.budgetPerBoxInr,
        deliveryPincode: quote.deliveryPincode.trim().slice(0, 6),
        notes: quote.notes.trim().slice(0, 600),
        status: 'NEW',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateCorporateQuoteStatus = async (
    quoteId: string,
    status: CorporateQuoteRecord['status']
  ) => {
    assertAdmin();
    if (!user) {
      setQuotes((prev) => prev.map((q) => (q.id === quoteId ? { ...q, status } : q)));
      return;
    }
    const path = `corporateQuotes/${quoteId}`;
    try {
      await updateDoc(doc(db, 'corporateQuotes', quoteId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const createSellerProduct = async (input: {
    title: string;
    subtitle?: string;
    description?: string;
    imageUrl?: string;
    galleryImages?: string[];
    variantLabel?: string;
    weightGrams?: number;
    pickupPincode?: string;
    material?: string;
    dimensions?: string;
    careInstructions?: string;
    category: Product['category'];
    priceInr: number;
    fulfillmentType: Product['fulfillmentType'];
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: Product['giftBoxSizeSlot'];
    isCustomizable: boolean;
    stockQty: number;
  }) => {
    if (!profile) return;
    const canPublish = isAdmin || (profile.roles.includes('SELLER') && profile.sellerApproved);
    if (!canPublish) {
      throw new Error('Only approved sellers or the store admin can publish studio products.');
    }
    const productId = `sku-custom-${Date.now()}`;
    const sellerName = (profile.sellerStudioName || profile.displayName || 'Maison de Petals Atelier').slice(0, 100);
    const trimmedTitle = input.title.trim().slice(0, 120);
    const trimmedSubtitle = (input.subtitle?.trim() || `Handcrafted by ${sellerName}`).slice(0, 180);
    const trimmedDescription = (
      input.description?.trim() ||
      `Artisan SKU listed directly via Maison de Petals Studio (${input.fulfillmentType}).`
    ).slice(0, 800);
    const media = sanitizeGalleryImages(
      input.imageUrl || IMG_BIRTHDAY_HAMPER,
      input.galleryImages,
      IMG_BIRTHDAY_HAMPER
    );
    if (input.imageUrl?.trim() && !validateSafeImageUrl(input.imageUrl).valid) {
      throw new Error(validateSafeImageUrl(input.imageUrl).error || 'Invalid product image URL.');
    }
    if (media.invalidEntries.length > 0) {
      throw new Error(`Blocked unsafe gallery image URL: ${media.invalidEntries[0]}`);
    }
    const safeVariantLabel = (input.variantLabel?.trim() || 'Studio Edition').slice(0, 60);
    const safeWeightGrams = Math.max(50, Math.min(25000, Math.round(input.weightGrams || 350)));
    const safePickupPin =
      input.pickupPincode && /^[1-9][0-9]{5}$/.test(input.pickupPincode.trim())
        ? input.pickupPincode.trim()
        : profile.pickupPincode || '302001';
    const safeMaterial = input.material?.trim().slice(0, 140) || undefined;
    const safeDimensions = input.dimensions?.trim().slice(0, 100) || undefined;
    const safeCare = input.careInstructions?.trim().slice(0, 220) || undefined;

    if (!user) {
      const localProduct: Product = {
        id: productId,
        slug: productId,
        sellerId: profile.uid,
        sellerName,
        pickupPincode: safePickupPin,
        title: trimmedTitle,
        subtitle: trimmedSubtitle,
        description: trimmedDescription,
        category: input.category,
        imageUrl: media.primary,
        galleryImages: media.gallery,
        material: safeMaterial,
        dimensions: safeDimensions,
        careInstructions: safeCare,
        fulfillmentType: input.fulfillmentType,
        craftingLeadDays: input.craftingLeadDays,
        giftBoxEligible: input.giftBoxEligible,
        giftBoxSizeSlot: input.giftBoxSizeSlot,
        isCustomizable: input.isCustomizable,
        customizationSchema: input.isCustomizable
          ? { allowGiftNote: true, maxGiftNoteChars: 120, allowEngraving: true, maxEngravingChars: 20 }
          : {},
        model3DType: 'photo_frame',
        variants: [
          {
            id: `${productId}-std`,
            label: safeVariantLabel,
            priceInr: input.priceInr,
            weightGrams: safeWeightGrams,
            stockQty: input.stockQty,
          },
        ],
        rating: 4.9,
        reviewCount: 1,
        active: true,
      };
      setSellerProducts((prev) => {
        const next = [localProduct, ...prev];
        writeLocalAdminProducts(next);
        return next;
      });
      return;
    }

    const path = `products/${productId}`;
    try {
      await setDoc(doc(db, 'products', productId), {
        id: productId,
        sellerId: user.uid,
        sellerName,
        title: trimmedTitle,
        subtitle: trimmedSubtitle,
        description: trimmedDescription,
        imageUrl: media.primary,
        galleryImages: media.gallery,
        variantLabel: safeVariantLabel,
        weightGrams: safeWeightGrams,
        pickupPincode: safePickupPin,
        ...(safeMaterial ? { material: safeMaterial } : {}),
        ...(safeDimensions ? { dimensions: safeDimensions } : {}),
        ...(safeCare ? { careInstructions: safeCare } : {}),
        category: input.category,
        priceInr: input.priceInr,
        fulfillmentType: input.fulfillmentType,
        craftingLeadDays: input.craftingLeadDays,
        giftBoxEligible: input.giftBoxEligible,
        giftBoxSizeSlot: input.giftBoxSizeSlot,
        isCustomizable: input.isCustomizable,
        stockQty: input.stockQty,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateAdminProduct = async (
    productId: string,
    updates: {
      title: string;
      subtitle?: string;
      description?: string;
      imageUrl?: string;
      galleryImages?: string[];
      variantLabel?: string;
      weightGrams?: number;
      pickupPincode?: string;
      material?: string;
      dimensions?: string;
      careInstructions?: string;
      category: Product['category'];
      priceInr: number;
      fulfillmentType: Product['fulfillmentType'];
      craftingLeadDays: number;
      giftBoxEligible: boolean;
      giftBoxSizeSlot: Product['giftBoxSizeSlot'];
      isCustomizable: boolean;
      stockQty: number;
      active: boolean;
    }
  ) => {
    assertAdmin();
    const trimmedTitle = updates.title.trim().slice(0, 120);
    const existingInSellerList = sellerProducts.some((p) => p.id === productId);
    const existingItem = sellerProducts.find((p) => p.id === productId);
    const baseCatalogItem = INITIAL_CATALOG.find((p) => p.id === productId);
    const fallbackImg = existingItem?.imageUrl || baseCatalogItem?.imageUrl || IMG_BIRTHDAY_HAMPER;

    if (updates.imageUrl?.trim() && !validateSafeImageUrl(updates.imageUrl).valid) {
      throw new Error(validateSafeImageUrl(updates.imageUrl).error || 'Invalid product image URL.');
    }
    const media = sanitizeGalleryImages(
      updates.imageUrl?.trim() || fallbackImg,
      updates.galleryImages,
      fallbackImg
    );
    if (media.invalidEntries.length > 0) {
      throw new Error(`Blocked unsafe gallery image URL: ${media.invalidEntries[0]}`);
    }

    const safeSubtitle = (
      updates.subtitle?.trim() ||
      existingItem?.subtitle ||
      baseCatalogItem?.subtitle ||
      `Handcrafted by ${baseCatalogItem?.sellerName || 'Maison de Petals Atelier'}`
    ).slice(0, 180);
    const safeDescription = (
      updates.description?.trim() ||
      existingItem?.description ||
      baseCatalogItem?.description ||
      'Handcrafted artisan gift curated by Maison de Petals.'
    ).slice(0, 800);
    const safeVariantLabel = (
      updates.variantLabel?.trim() ||
      existingItem?.variants[0]?.label ||
      baseCatalogItem?.variants[0]?.label ||
      'Studio Edition'
    ).slice(0, 60);
    const safeWeightGrams = Math.max(
      50,
      Math.min(
        25000,
        Math.round(
          updates.weightGrams ||
            existingItem?.variants[0]?.weightGrams ||
            baseCatalogItem?.variants[0]?.weightGrams ||
            350
        )
      )
    );
    const safePickupPin =
      updates.pickupPincode && /^[1-9][0-9]{5}$/.test(updates.pickupPincode.trim())
        ? updates.pickupPincode.trim()
        : existingItem?.pickupPincode || baseCatalogItem?.pickupPincode || '302001';
    const safeMaterial = updates.material?.trim().slice(0, 140) || undefined;
    const safeDimensions = updates.dimensions?.trim().slice(0, 100) || undefined;
    const safeCare = updates.careInstructions?.trim().slice(0, 220) || undefined;

    if (!user) {
      setSellerProducts((prev) => {
        let next: Product[];
        if (prev.some((p) => p.id === productId)) {
          next = prev.map((p) =>
            p.id === productId
              ? {
                  ...p,
                  title: trimmedTitle,
                  subtitle: safeSubtitle,
                  description: safeDescription,
                  imageUrl: media.primary,
                  galleryImages: media.gallery,
                  pickupPincode: safePickupPin,
                  material: safeMaterial,
                  dimensions: safeDimensions,
                  careInstructions: safeCare,
                  category: updates.category,
                  fulfillmentType: updates.fulfillmentType,
                  craftingLeadDays: updates.craftingLeadDays,
                  giftBoxEligible: updates.giftBoxEligible,
                  giftBoxSizeSlot: updates.giftBoxSizeSlot,
                  isCustomizable: updates.isCustomizable,
                  active: updates.active,
                  variants: p.variants.map((v, idx) =>
                    idx === 0
                      ? {
                          ...v,
                          label: safeVariantLabel,
                          priceInr: updates.priceInr,
                          weightGrams: safeWeightGrams,
                          stockQty: updates.stockQty,
                        }
                      : v
                  ),
                }
              : p
          );
        } else if (baseCatalogItem) {
          const overridden: Product = {
            ...baseCatalogItem,
            title: trimmedTitle,
            subtitle: safeSubtitle,
            description: safeDescription,
            imageUrl: media.primary,
            galleryImages: media.gallery,
            pickupPincode: safePickupPin,
            material: safeMaterial,
            dimensions: safeDimensions,
            careInstructions: safeCare,
            category: updates.category,
            fulfillmentType: updates.fulfillmentType,
            craftingLeadDays: updates.craftingLeadDays,
            giftBoxEligible: updates.giftBoxEligible,
            giftBoxSizeSlot: updates.giftBoxSizeSlot,
            isCustomizable: updates.isCustomizable,
            active: updates.active,
            variants: baseCatalogItem.variants.map((v, idx) =>
              idx === 0
                ? {
                    ...v,
                    label: safeVariantLabel,
                    priceInr: updates.priceInr,
                    weightGrams: safeWeightGrams,
                    stockQty: updates.stockQty,
                  }
                : v
            ),
          };
          next = [overridden, ...prev];
        } else {
          next = prev;
        }
        writeLocalAdminProducts(next);
        return next;
      });
      return;
    }
    const path = `products/${productId}`;
    const detailFields = {
      subtitle: safeSubtitle,
      description: safeDescription,
      imageUrl: media.primary,
      galleryImages: media.gallery,
      variantLabel: safeVariantLabel,
      weightGrams: safeWeightGrams,
      pickupPincode: safePickupPin,
      ...(safeMaterial ? { material: safeMaterial } : {}),
      ...(safeDimensions ? { dimensions: safeDimensions } : {}),
      ...(safeCare ? { careInstructions: safeCare } : {}),
    };
    try {
      if (existingInSellerList) {
        await updateDoc(doc(db, 'products', productId), {
          title: trimmedTitle,
          ...detailFields,
          category: updates.category,
          priceInr: updates.priceInr,
          fulfillmentType: updates.fulfillmentType,
          craftingLeadDays: updates.craftingLeadDays,
          giftBoxEligible: updates.giftBoxEligible,
          giftBoxSizeSlot: updates.giftBoxSizeSlot,
          isCustomizable: updates.isCustomizable,
          stockQty: updates.stockQty,
          active: updates.active,
          updatedAt: serverTimestamp(),
        });
      } else {
        // First-time Admin edit of a built-in catalog item -> upsert full compliant Firestore document
        await setDoc(doc(db, 'products', productId), {
          id: productId,
          sellerId: baseCatalogItem?.sellerId || user.uid,
          sellerName: (baseCatalogItem?.sellerName || profile?.displayName || 'Maison de Petals Atelier').slice(0, 100),
          title: trimmedTitle,
          ...detailFields,
          category: updates.category,
          priceInr: updates.priceInr,
          fulfillmentType: updates.fulfillmentType,
          craftingLeadDays: updates.craftingLeadDays,
          giftBoxEligible: updates.giftBoxEligible,
          giftBoxSizeSlot: updates.giftBoxSizeSlot,
          isCustomizable: updates.isCustomizable,
          stockQty: updates.stockQty,
          active: updates.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteAdminProduct = async (productId: string) => {
    assertAdmin();
    if (!user) {
      setSellerProducts((prev) => {
        const next = prev.filter((p) => p.id !== productId);
        writeLocalAdminProducts(next);
        return next;
      });
      return;
    }
    const path = `products/${productId}`;
    try {
      await deleteDoc(doc(db, 'products', productId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const createAdminOrder = async (input: {
    customerName: string;
    destPincode: string;
    deliveryAddress?: DeliveryAddress;
    itemSummary: string;
    itemCount: number;
    totalInr: number;
    paymentMethod: OrderRecord['paymentMethod'];
    status: OrderStatus;
    estimatedDeliveryText: string;
    hasCustomizableItems: boolean;
  }): Promise<OrderRecord> => {
    assertAdmin();
    const orderId = `ord-adm-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const orderNumber = `MDP-${String(Date.now()).slice(-6)}`;
    const nowLabel = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const safeCodEligible = !input.hasCustomizableItems;
    const safePaymentMethod: OrderRecord['paymentMethod'] =
      input.hasCustomizableItems && input.paymentMethod === 'COD'
        ? 'PREPAID_RAZORPAY'
        : input.paymentMethod;
    const upfrontPaidInr =
      safePaymentMethod === 'PREPAID_RAZORPAY'
        ? input.totalInr
        : safePaymentMethod === 'HYBRID_30_70'
        ? Math.round(input.totalInr * (storePolicy.hybridDepositPercent / 100))
        : 0;
    const codBalanceInr = Math.max(0, input.totalInr - upfrontPaidInr);
    const ownerUid = user?.uid || profile?.uid || 'admin-atelier';

    const record: OrderRecord = {
      id: orderId,
      orderNumber,
      customerId: ownerUid,
      customerName: input.customerName.trim().slice(0, 100),
      destPincode: input.destPincode.trim().slice(0, 6),
      deliveryAddress: input.deliveryAddress,
      shippingMode: 'CONSOLIDATED',
      hasCustomizableItems: input.hasCustomizableItems,
      codEligible: safeCodEligible,
      paymentMethod: safePaymentMethod,
      totalInr: input.totalInr,
      upfrontPaidInr,
      codBalanceInr,
      itemCount: Math.max(1, input.itemCount),
      itemSummary: input.itemSummary.trim().slice(0, 500),
      sellerIds: [ownerUid],
      estimatedDeliveryText: input.estimatedDeliveryText.trim().slice(0, 140),
      status: input.status,
      createdAtLabel: nowLabel,
    };

    if (!user) {
      setOrders((prev) => {
        const next = [record, ...prev];
        writeLocalGuestOrders(next);
        return next;
      });
      return record;
    }

    const serializedAddr = serializeDeliveryAddressForFirestore(input.deliveryAddress);
    const path = `orders/${orderId}`;
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderNumber: record.orderNumber,
        customerId: record.customerId,
        customerName: record.customerName,
        destPincode: record.destPincode,
        ...(serializedAddr ? { deliveryAddress: serializedAddr } : {}),
        shippingMode: record.shippingMode,
        hasCustomizableItems: record.hasCustomizableItems,
        codEligible: record.codEligible,
        paymentMethod: record.paymentMethod,
        totalInr: record.totalInr,
        upfrontPaidInr: record.upfrontPaidInr,
        codBalanceInr: record.codBalanceInr,
        itemCount: record.itemCount,
        itemSummary: record.itemSummary,
        sellerIds: record.sellerIds,
        estimatedDeliveryText: record.estimatedDeliveryText,
        status: record.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateAdminOrder = async (
    orderId: string,
    updates: {
      status: OrderStatus;
      customerName: string;
      destPincode: string;
      estimatedDeliveryText: string;
    }
  ) => {
    assertAdmin();
    const cleaned = {
      status: updates.status,
      customerName: updates.customerName.trim().slice(0, 100),
      destPincode: updates.destPincode.trim().slice(0, 6),
      estimatedDeliveryText: updates.estimatedDeliveryText.trim().slice(0, 140),
    };
    if (!user) {
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === orderId ? { ...o, ...cleaned } : o));
        writeLocalGuestOrders(next);
        return next;
      });
      return;
    }
    const path = `orders/${orderId}`;
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        ...cleaned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteAdminOrder = async (orderId: string) => {
    assertAdmin();
    if (!user) {
      setOrders((prev) => {
        const next = prev.filter((o) => o.id !== orderId);
        writeLocalGuestOrders(next);
        return next;
      });
      return;
    }
    const path = `orders/${orderId}`;
    try {
      await deleteDoc(doc(db, 'orders', orderId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const updateStorePolicy = async (policy: StorePolicy) => {
    assertAdmin();
    setStorePolicy(policy);
    writeLocalStorePolicy(policy);
    if (!user) return;
    const path = 'storeConfig/policy';
    try {
      await setDoc(doc(db, 'storeConfig', 'policy'), {
        allowHybridDeposit: policy.allowHybridDeposit,
        hybridMinOrderInr: policy.hybridMinOrderInr,
        hybridDepositPercent: policy.hybridDepositPercent,
        freeShippingThresholdInr: policy.freeShippingThresholdInr,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const approveSellerRole = async (targetUid: string, approved: boolean) => {
    assertAdmin();
    const target = allUsers.find((u) => u.uid === targetUid);
    if (!target) return;
    const isTargetPrimaryAdmin = isStrictAdminEmail(target.email);
    if (!isPrimaryAdmin && isTargetPrimaryAdmin) {
      throw new Error('Sub-Admins cannot modify the Primary Owner Admin account.');
    }
    const baseRoles = target.roles.filter((r) => (isTargetPrimaryAdmin ? true : r !== 'ADMIN'));
    const nextRoles: Role[] = approved
      ? Array.from(new Set<Role>([...baseRoles, 'SELLER']))
      : baseRoles.filter((r) => r !== 'SELLER');
    if (nextRoles.length === 0) nextRoles.push('CUSTOMER');

    if (!user) {
      setAllUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUid ? { ...u, roles: nextRoles, sellerApproved: approved } : u
        )
      );
      return;
    }

    const path = `users/${targetUid}`;
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        roles: nextRoles,
        sellerApproved: approved,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const updateAdminUser = async (
    targetUid: string,
    updates: {
      displayName: string;
      sellerStudioName?: string;
      pickupPincode?: string;
      sellerApproved: boolean;
    }
  ) => {
    assertAdmin();
    const target = allUsers.find((u) => u.uid === targetUid);
    if (!target) return;

    const isTargetPrimaryAdmin = isStrictAdminEmail(target.email);
    if (!isPrimaryAdmin && isTargetPrimaryAdmin) {
      throw new Error('Sub-Admins cannot modify the Primary Owner Admin account.');
    }
    const baseRoles = target.roles.filter((r) => (isTargetPrimaryAdmin ? true : r !== 'ADMIN'));
    const nextRoles: Role[] = updates.sellerApproved
      ? Array.from(new Set<Role>([...baseRoles, 'SELLER']))
      : baseRoles.filter((r) => r !== 'SELLER');
    if (nextRoles.length === 0) nextRoles.push('CUSTOMER');

    const trimmedName = updates.displayName.trim().slice(0, 100);
    const trimmedStudio = updates.sellerStudioName?.trim().slice(0, 100) || undefined;
    const trimmedPin = updates.pickupPincode?.trim().slice(0, 6) || undefined;

    if (!user) {
      setAllUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUid
            ? {
                ...u,
                displayName: trimmedName,
                sellerStudioName: trimmedStudio,
                pickupPincode: trimmedPin,
                sellerApproved: updates.sellerApproved,
                roles: nextRoles,
              }
            : u
        )
      );
      if (profile?.uid === targetUid) {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                displayName: trimmedName,
                sellerStudioName: trimmedStudio,
                pickupPincode: trimmedPin,
                sellerApproved: updates.sellerApproved,
                roles: nextRoles,
              }
            : prev
        );
      }
      return;
    }

    const path = `users/${targetUid}`;
    try {
      const firestorePayload: Record<string, unknown> = {
        displayName: trimmedName,
        roles: nextRoles,
        sellerApproved: updates.sellerApproved,
        updatedAt: serverTimestamp(),
      };
      if (trimmedStudio) firestorePayload.sellerStudioName = trimmedStudio;
      if (trimmedPin) firestorePayload.pickupPincode = trimmedPin;
      await updateDoc(doc(db, 'users', targetUid), firestorePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteAdminUser = async (targetUid: string) => {
    assertAdmin();
    const ownUid = user?.uid || profile?.uid;
    if (targetUid === ownUid) {
      throw new Error('Cannot delete the primary admin account.');
    }
    const target = allUsers.find((u) => u.uid === targetUid);
    if (target && isStrictAdminEmail(target.email)) {
      throw new Error('Cannot delete the primary admin account.');
    }
    if (!user) {
      setAllUsers((prev) => prev.filter((u) => u.uid !== targetUid));
      return;
    }
    const path = `users/${targetUid}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const updateAdminCorporateQuote = async (
    quoteId: string,
    updates: {
      companyName: string;
      contactName: string;
      occasion: string;
      quantity: number;
      budgetPerBoxInr: number;
      deliveryPincode: string;
      notes: string;
      status: CorporateQuoteRecord['status'];
    }
  ) => {
    assertAdmin();
    const cleaned = {
      companyName: updates.companyName.trim().slice(0, 120),
      contactName: updates.contactName.trim().slice(0, 100),
      occasion: updates.occasion.trim().slice(0, 80),
      quantity: updates.quantity,
      budgetPerBoxInr: updates.budgetPerBoxInr,
      deliveryPincode: updates.deliveryPincode.trim().slice(0, 6),
      notes: updates.notes.trim().slice(0, 600),
      status: updates.status,
    };
    if (!user) {
      setQuotes((prev) => prev.map((q) => (q.id === quoteId ? { ...q, ...cleaned } : q)));
      return;
    }
    const path = `corporateQuotes/${quoteId}`;
    try {
      await updateDoc(doc(db, 'corporateQuotes', quoteId), {
        ...cleaned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteAdminCorporateQuote = async (quoteId: string) => {
    assertAdmin();
    if (!user) {
      setQuotes((prev) => prev.filter((q) => q.id !== quoteId));
      return;
    }
    const path = `corporateQuotes/${quoteId}`;
    try {
      await deleteDoc(doc(db, 'corporateQuotes', quoteId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const requestSellerOnboarding = async (studioName: string, pickupPincode: string) => {
    const trimmedName = studioName.trim().slice(0, 100);
    const trimmedPin = pickupPincode.trim().slice(0, 6);
    if (!user) {
      if (!credentialUser) return;
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              sellerStudioName: trimmedName,
              pickupPincode: trimmedPin,
            }
          : prev
      );
      return;
    }
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        sellerStudioName: trimmedName,
        pickupPincode: trimmedPin,
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              sellerStudioName: trimmedName,
              pickupPincode: trimmedPin,
            }
          : prev
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        credentialUser,
        isAuthenticated,
        isAdmin,
        isPrimaryAdmin,
        isCloudAdminSynced,
        authMethod,
        otpVerified,
        profile,
        authReady,
        authError,
        clearAuthError: () => setAuthError(null),
        authModalOpen,
        openAuthModal: () => {
          setAuthError(null);
          setAuthModalOpen(true);
        },
        closeAuthModal: () => {
          setAuthError(null);
          setAuthModalOpen(false);
        },
        activeWorkspaceRole,
        setActiveWorkspaceRole: (role: Role) => {
          setAuthError(null);
          if (role === 'ADMIN' && !isAdmin) {
            setActiveWorkspaceRole('CUSTOMER');
            return;
          }
          if (role === 'SELLER' && !isApprovedSeller && !isAdmin) {
            setActiveWorkspaceRole('CUSTOMER');
            return;
          }
          setActiveWorkspaceRole(role);
        },
        signInWithGoogle,
        signInWithGitHub,
        registerWithCredentials,
        loginWithCredentials,
        sendOtp,
        verifyOtp,
        signOutUser,
        orders,
        quotes,
        sellerProducts,
        allUsers,
        savedAddresses,
        storePolicy,
        saveCustomerAddress,
        deleteCustomerAddress,
        setDefaultCustomerAddress,
        saveOrderToFirestore,
        updateOrderStatusInFirestore,
        saveCorporateQuote,
        updateCorporateQuoteStatus,
        createSellerProduct,
        updateAdminProduct,
        deleteAdminProduct,
        createAdminOrder,
        updateAdminOrder,
        deleteAdminOrder,
        updateAdminUser,
        deleteAdminUser,
        updateAdminCorporateQuote,
        deleteAdminCorporateQuote,
        updateStorePolicy,
        approveSellerRole,
        requestSellerOnboarding,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
