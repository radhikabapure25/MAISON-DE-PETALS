import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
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
import { DEFAULT_STORE_POLICY } from '../domain/catalog';
import type {
  CorporateQuoteRecord,
  OrderRecord,
  OrderStatus,
  Product,
  Role,
  StorePolicy,
  UserProfileRecord,
} from '../domain/types';

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'bapureradhika6@gmail.com',
  'roshanrdrheal@gmail.com',
]);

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
  authMethod: 'google' | 'github' | 'credentials' | 'otp' | null;
  otpVerified: boolean;
  profile: UserProfileRecord | null;
  authReady: boolean;
  authError: string | null;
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
  storePolicy: StorePolicy;
  saveOrderToFirestore: (order: Omit<OrderRecord, 'id' | 'createdAtLabel'>) => Promise<OrderRecord>;
  updateOrderStatusInFirestore: (orderId: string, nextStatus: OrderStatus) => Promise<void>;
  saveCorporateQuote: (quote: Omit<CorporateQuoteRecord, 'id' | 'requesterId' | 'status' | 'createdAtLabel'>) => Promise<void>;
  updateCorporateQuoteStatus: (quoteId: string, status: CorporateQuoteRecord['status']) => Promise<void>;
  createSellerProduct: (input: {
    title: string;
    category: Product['category'];
    priceInr: number;
    fulfillmentType: Product['fulfillmentType'];
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: Product['giftBoxSizeSlot'];
    isCustomizable: boolean;
    stockQty: number;
  }) => Promise<void>;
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

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [quotes, setQuotes] = useState<CorporateQuoteRecord[]>([]);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfileRecord[]>([]);
  const [storePolicy, setStorePolicy] = useState<StorePolicy>(DEFAULT_STORE_POLICY);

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
      .catch(() => {
        // Default policy remains active if doc not yet seeded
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
          setOrders([]);
          setQuotes([]);
          setAllUsers([]);
          setActiveWorkspaceRole('CUSTOMER');
          setAuthMethod(null);
        }
        setAuthReady(true);
        return;
      }

      const detectedProvider =
        firebaseUser.providerData[0]?.providerId === 'github.com' ? 'github' : 'google';
      setAuthMethod(detectedProvider);
      const userRef = doc(db, 'users', firebaseUser.uid);

      try {
        const snap = await getDoc(userRef);
        const isBootstrap = Boolean(
          firebaseUser.emailVerified &&
            firebaseUser.email &&
            BOOTSTRAP_ADMIN_EMAILS.has(firebaseUser.email.toLowerCase())
        );

        if (!snap.exists()) {
          const initialRoles: Role[] = isBootstrap
            ? ['CUSTOMER', 'SELLER', 'ADMIN']
            : ['CUSTOMER'];

          const payload: Record<string, unknown> = {
            uid: firebaseUser.uid,
            displayName: (firebaseUser.displayName || 'Maison de Petals Member').slice(0, 100),
            email: (firebaseUser.email || 'member@maisondepetals.in').slice(0, 180),
            roles: initialRoles,
            sellerApproved: isBootstrap,
            ...(isBootstrap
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
            sellerApproved: isBootstrap,
            sellerStudioName: isBootstrap ? 'Maison de Petals Atelier' : undefined,
            pickupPincode: isBootstrap ? '302001' : undefined,
          });
        } else {
          const data = snap.data();
          setProfile({
            uid: String(data.uid),
            displayName: String(data.displayName),
            email: String(data.email),
            roles: Array.isArray(data.roles) ? (data.roles as Role[]) : ['CUSTOMER'],
            sellerApproved: Boolean(data.sellerApproved),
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

  // Firestore real-time listeners once Firebase auth is ready & authenticated
  useEffect(() => {
    if (!authReady || !user || !profile) return;

    const isAdminUser = profile.roles.includes('ADMIN');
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

    const productsQuery = isAdminUser
      ? query(collection(db, 'products'))
      : query(collection(db, 'products'), where('active', '==', true));

    unsubscribers.push(
      onSnapshot(
        productsQuery,
        (snapshot) => {
          const mapped: Product[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              slug: d.id,
              sellerId: String(data.sellerId),
              sellerName: String(data.sellerName),
              pickupPincode: '302001',
              title: String(data.title),
              subtitle: `Handcrafted by ${String(data.sellerName)}`,
              description: `Artisan SKU listed directly via Maison de Petals Seller Studio (${String(data.fulfillmentType)}).`,
              category: data.category,
              imageUrl: '/src/assets/images/product_birthday_hamper_1796026173138.jpg',
              fulfillmentType: data.fulfillmentType,
              craftingLeadDays: Number(data.craftingLeadDays),
              giftBoxEligible: Boolean(data.giftBoxEligible),
              giftBoxSizeSlot: data.giftBoxSizeSlot,
              isCustomizable: Boolean(data.isCustomizable),
              customizationSchema: data.isCustomizable
                ? { allowGiftNote: true, maxGiftNoteChars: 120, allowEngraving: true, maxEngravingChars: 20 }
                : {},
              model3DType: 'photo_frame',
              variants: [
                {
                  id: `${d.id}-std`,
                  label: 'Studio Edition',
                  priceInr: Number(data.priceInr),
                  weightGrams: 350,
                  stockQty: Number(data.stockQty),
                },
              ],
              rating: 4.9,
              reviewCount: 1,
              active: Boolean(data.active),
            };
          });
          setSellerProducts(mapped);
        },
        (error) => {
          console.error('Products snapshot error:', error);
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

  const signInWithGoogle = async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setCredentialUser(null);
      setSessionToken(null);
      setAuthMethod('google');
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In was cancelled.');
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
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setAuthError('GitHub login needs to be enabled in Firebase Console → Authentication → Sign-in method.');
      } else if (code === 'auth/account-exists-with-different-credential') {
        setAuthError('An account with this email already exists via Google. Please sign in with Google instead.');
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('GitHub sign-in window was closed before finishing.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'GitHub Sign-In was cancelled.');
      }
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
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not create account.');
    }
    if (data.requiresOtp) {
      return { requiresOtp: true, challenge: data as OtpChallengeResponse };
    }
    const sessionUser = data.user as CredentialUserSession;
    setSessionToken(String(data.token));
    setCredentialUser(sessionUser);
    setAuthMethod('credentials');
    setProfile({
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: ['CUSTOMER'],
      sellerApproved: false,
    });
    return { requiresOtp: false };
  };

  const loginWithCredentials = async (input: {
    email: string;
    password: string;
    requireOtp?: boolean;
  }): Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }> => {
    setAuthError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not sign in.');
    }
    if (data.requiresOtp) {
      return { requiresOtp: true, challenge: data as OtpChallengeResponse };
    }

    const sessionUser = data.user as CredentialUserSession;
    setSessionToken(String(data.token));
    setCredentialUser(sessionUser);
    setAuthMethod('credentials');
    setProfile({
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: ['CUSTOMER'],
      sellerApproved: false,
    });
    return { requiresOtp: false };
  };

  const sendOtp = async (input: {
    identifier: string;
    purpose?: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
    name?: string;
  }): Promise<OtpChallengeResponse> => {
    setAuthError(null);
    const res = await fetch('/api/auth/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: input.identifier,
        purpose: input.purpose || 'LOGIN',
        name: input.name,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not send 6-digit OTP.');
    }
    return data as OtpChallengeResponse;
  };

  const verifyOtp = async (input: { identifier: string; code: string; name?: string }): Promise<void> => {
    setAuthError(null);
    const res = await fetch('/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'OTP verification failed.');
    }

    if (user) {
      // Upgraded an active Google login session with 2FA OTP verification
      setGoogleOtpVerified(true);
      return;
    }

    const sessionUser = data.user as CredentialUserSession;
    setSessionToken(String(data.token));
    setCredentialUser(sessionUser);
    setAuthMethod(sessionUser.uid.startsWith('cred_') ? 'credentials' : 'otp');
    setProfile({
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: ['CUSTOMER'],
      sellerApproved: false,
    });
  };

  const signOutUser = async () => {
    if (user) {
      await signOut(auth);
    }
    setCredentialUser(null);
    setSessionToken(null);
    setAuthMethod(null);
    setGoogleOtpVerified(false);
    setProfile(null);
    setOrders([]);
    setQuotes([]);
    setAllUsers([]);
    setActiveWorkspaceRole('CUSTOMER');
  };

  const isAuthenticated = Boolean(user || credentialUser);
  const otpVerified = Boolean(credentialUser?.otpVerified || googleOtpVerified);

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
      setOrders((prev) => [localRecord, ...prev]);
      return localRecord;
    }

    const sellerIds = Array.from(new Set(order.sellerIds.filter(Boolean))).slice(0, 10);
    if (sellerIds.length === 0) sellerIds.push('seller-maison-studio');
    const path = `orders/${orderId}`;
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderNumber: order.orderNumber.slice(0, 40),
        customerId: user.uid,
        customerName: (order.customerName || user.displayName || 'Customer').slice(0, 100),
        destPincode: order.destPincode.slice(0, 6),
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
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
      );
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
    if (!user) return;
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
    category: Product['category'];
    priceInr: number;
    fulfillmentType: Product['fulfillmentType'];
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: Product['giftBoxSizeSlot'];
    isCustomizable: boolean;
    stockQty: number;
  }) => {
    if (!user || !profile) return;
    const productId = `sku-custom-${Date.now()}`;
    const path = `products/${productId}`;
    try {
      await setDoc(doc(db, 'products', productId), {
        id: productId,
        sellerId: user.uid,
        sellerName: (profile.sellerStudioName || profile.displayName || 'Artisan Studio').slice(0, 100),
        title: input.title.trim().slice(0, 120),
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

  const updateStorePolicy = async (policy: StorePolicy) => {
    setStorePolicy(policy);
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
    if (!user) return;
    const target = allUsers.find((u) => u.uid === targetUid);
    if (!target) return;
    const nextRoles: Role[] = approved
      ? Array.from(new Set<Role>([...target.roles, 'SELLER']))
      : target.roles.filter((r) => r !== 'SELLER');
    if (nextRoles.length === 0) nextRoles.push('CUSTOMER');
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
        authMethod,
        otpVerified,
        profile,
        authReady,
        authError,
        authModalOpen,
        openAuthModal: () => setAuthModalOpen(true),
        closeAuthModal: () => setAuthModalOpen(false),
        activeWorkspaceRole,
        setActiveWorkspaceRole,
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
        storePolicy,
        saveOrderToFirestore,
        updateOrderStatusInFirestore,
        saveCorporateQuote,
        updateCorporateQuoteStatus,
        createSellerProduct,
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
