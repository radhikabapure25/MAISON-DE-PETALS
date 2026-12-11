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
import { DEFAULT_STORE_POLICY, IMG_BIRTHDAY_HAMPER } from '../domain/catalog';
import {
  isActiveSubAdminEmail,
  isStrictAdminEmail,
  MAX_SUB_ADMINS,
  normalizeEmail,
  PRIMARY_ADMIN_EMAIL,
  validateSubAdminAddition,
} from '../domain/commerce';
import {
  authLoginApi,
  authRegisterApi,
  authSendOtpApi,
  authVerifyOtpApi,
} from '../domain/apiClient';
import type {
  CorporateQuoteRecord,
  OrderRecord,
  OrderStatus,
  Product,
  Role,
  StorePolicy,
  SubAdminRecord,
  UserProfileRecord,
} from '../domain/types';

const LOCAL_SUB_ADMINS_KEY = 'mdp_sub_admins_v1';
const LOCAL_GUEST_ORDERS_KEY = 'mdp_guest_orders_v1';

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

function readLocalSubAdmins(): SubAdminRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SUB_ADMINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is SubAdminRecord =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          typeof m.email === 'string' &&
          typeof m.displayName === 'string' &&
          typeof m.roleLabel === 'string' &&
          typeof m.active === 'boolean'
      )
      .slice(0, MAX_SUB_ADMINS);
  } catch {
    return [];
  }
}

function writeLocalSubAdmins(members: SubAdminRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_SUB_ADMINS_KEY, JSON.stringify(members.slice(0, MAX_SUB_ADMINS)));
  } catch {
    // Ignore storage quota issues in restricted contexts
  }
}

function parseRegistryMembers(raw: unknown): SubAdminRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: String(item.id || ''),
      email: normalizeEmail(String(item.email || '')),
      displayName: String(item.displayName || '').slice(0, 100),
      roleLabel: String(item.roleLabel || 'Store Sub-Admin').slice(0, 60),
      active: Boolean(item.active),
      addedBy: PRIMARY_ADMIN_EMAIL,
      addedAtIso: String(item.addedAtIso || new Date().toISOString()),
    }))
    .filter((m) => m.id.length > 0 && m.email.length >= 3 && m.displayName.length > 0)
    .slice(0, MAX_SUB_ADMINS);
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
  isSubAdmin: boolean;
  isCloudAdminSynced: boolean;
  subAdmins: SubAdminRecord[];
  subAdminNotice: string | null;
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
  updateAdminProduct: (
    productId: string,
    updates: {
      title: string;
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
  addSubAdmin: (input: { email: string; displayName: string; roleLabel?: string }) => Promise<void>;
  toggleSubAdminActive: (subAdminId: string) => Promise<void>;
  removeSubAdmin: (subAdminId: string) => Promise<void>;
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
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfileRecord[]>([]);
  const [storePolicy, setStorePolicy] = useState<StorePolicy>(DEFAULT_STORE_POLICY);
  const [subAdmins, setSubAdmins] = useState<SubAdminRecord[]>(() => readLocalSubAdmins());
  const [isCloudSubAdmin, setIsCloudSubAdmin] = useState(false);
  const [subAdminNotice, setSubAdminNotice] = useState<string | null>(null);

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
        setIsCloudSubAdmin(false);
        if (!credentialUserRef.current) {
          setProfile(null);
          setOrders(readLocalGuestOrders());
          setQuotes([]);
          setAllUsers([]);
          setSubAdminNotice(null);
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
          firebaseUser.emailVerified && isStrictAdminEmail(firebaseUser.email)
        );
        let verifiedSubAdmin = false;

        if (isSolePrimary || isGoogleProvider) {
          try {
            const regSnap = await getDoc(doc(db, 'adminTeam', 'registry'));
            if (regSnap.exists()) {
              const regData = regSnap.data();
              const parsedMembers = parseRegistryMembers(regData.members);
              const activeEmails: string[] = Array.isArray(regData.activeEmails)
                ? regData.activeEmails.map((e: unknown) => normalizeEmail(String(e)))
                : parsedMembers.filter((m) => m.active).map((m) => normalizeEmail(m.email));
              setSubAdmins(parsedMembers);
              if (!isSolePrimary && isGoogleProvider && firebaseUser.emailVerified) {
                verifiedSubAdmin = isActiveSubAdminEmail(firebaseUser.email, activeEmails);
              }
            } else if (isSolePrimary) {
              setSubAdmins([]);
            }
          } catch {
            // Expected permission-denied for non-admin customers — keep sub-admin roster private
          }
        } else {
          const localActive = readLocalSubAdmins()
            .filter((m) => m.active)
            .map((m) => m.email);
          if (isActiveSubAdminEmail(firebaseUser.email, localActive)) {
            setSubAdminNotice(
              'Your email is listed as a Sub-Admin. Please sign in with Google to unlock the Admin Dashboard.'
            );
          } else {
            setSubAdminNotice(null);
          }
        }

        if (isSolePrimary || verifiedSubAdmin) {
          setSubAdminNotice(null);
        }
        setIsCloudSubAdmin(verifiedSubAdmin);

        const hasAdminPrivilege = isSolePrimary || verifiedSubAdmin;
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

  // Firestore real-time listeners once Firebase auth is ready & authenticated
  useEffect(() => {
    if (!authReady || !user || !profile) return;

    const isPrimaryCloud = Boolean(user.emailVerified && isStrictAdminEmail(user.email));
    const isAdminUser = isPrimaryCloud || isCloudSubAdmin;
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
              imageUrl: IMG_BIRTHDAY_HAMPER,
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
      unsubscribers.push(
        onSnapshot(
          doc(db, 'adminTeam', 'registry'),
          (snapshot) => {
            if (!snapshot.exists()) {
              setSubAdmins([]);
              if (!isPrimaryCloud) setIsCloudSubAdmin(false);
              return;
            }
            const regData = snapshot.data();
            const parsedMembers = parseRegistryMembers(regData.members);
            const activeEmails: string[] = Array.isArray(regData.activeEmails)
              ? regData.activeEmails.map((e: unknown) => normalizeEmail(String(e)))
              : parsedMembers.filter((m) => m.active).map((m) => normalizeEmail(m.email));
            setSubAdmins(parsedMembers);
            if (!isPrimaryCloud) {
              const stillActive = isActiveSubAdminEmail(user.email, activeEmails);
              setIsCloudSubAdmin(stillActive);
            }
          },
          () => {
            if (!isPrimaryCloud) setIsCloudSubAdmin(false);
          }
        )
      );
    }

    return () => {
      unsubscribers.forEach((fn) => fn());
    };
  }, [authReady, user, profile, activeWorkspaceRole, isCloudSubAdmin]);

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
    const isStaticToken = result.token.startsWith('static_');
    const sessionUser: CredentialUserSession = {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email || input.email.trim().toLowerCase(),
      phone: result.user.phone,
      otpVerified: Boolean(result.user.otpVerified),
    };
    const isAdminSession = !isStaticToken && isStrictAdminEmail(sessionUser.email);
    const localActiveEmails = readLocalSubAdmins()
      .filter((m) => m.active)
      .map((m) => m.email);
    if (!isAdminSession && (isStrictAdminEmail(sessionUser.email) || isActiveSubAdminEmail(sessionUser.email, localActiveEmails))) {
      setSubAdminNotice(
        'Please sign in with your Google account to unlock the Admin Dashboard.'
      );
    } else {
      setSubAdminNotice(null);
    }
    const nextProfile: UserProfileRecord = {
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: isAdminSession ? ['CUSTOMER', 'SELLER', 'ADMIN'] : ['CUSTOMER'],
      sellerApproved: isAdminSession,
      ...(isAdminSession
        ? { sellerStudioName: 'Maison de Petals Atelier', pickupPincode: '302001' }
        : {}),
    };
    setSessionToken(String(result.token));
    setCredentialUser(sessionUser);
    setAuthMethod('credentials');
    setProfile(nextProfile);
    if (isAdminSession) {
      setAllUsers((prev) =>
        prev.some((u) => u.uid === nextProfile.uid) ? prev : [nextProfile, ...prev]
      );
    }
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

    const isStaticToken = result.token.startsWith('static_');
    const sessionUser: CredentialUserSession = {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email || input.email.trim().toLowerCase(),
      phone: result.user.phone,
      otpVerified: Boolean(result.user.otpVerified),
    };
    const isAdminSession = !isStaticToken && isStrictAdminEmail(sessionUser.email);
    const localActiveEmails = readLocalSubAdmins()
      .filter((m) => m.active)
      .map((m) => m.email);
    if (!isAdminSession && (isStrictAdminEmail(sessionUser.email) || isActiveSubAdminEmail(sessionUser.email, localActiveEmails))) {
      setSubAdminNotice(
        'Please sign in with your Google account to unlock the Admin Dashboard.'
      );
    } else {
      setSubAdminNotice(null);
    }
    const nextProfile: UserProfileRecord = {
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: isAdminSession ? ['CUSTOMER', 'SELLER', 'ADMIN'] : ['CUSTOMER'],
      sellerApproved: isAdminSession,
      ...(isAdminSession
        ? { sellerStudioName: 'Maison de Petals Atelier', pickupPincode: '302001' }
        : {}),
    };
    setSessionToken(String(result.token));
    setCredentialUser(sessionUser);
    setAuthMethod('credentials');
    setProfile(nextProfile);
    if (isAdminSession) {
      setAllUsers((prev) =>
        prev.some((u) => u.uid === nextProfile.uid) ? prev : [nextProfile, ...prev]
      );
    }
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
      throw new Error(result.error || 'OTP verification failed.');
    }

    if (user) {
      // Upgraded an active Google login session with 2FA OTP verification
      setGoogleOtpVerified(true);
      return;
    }

    const isStaticToken = result.token.startsWith('static_');
    const sessionUser: CredentialUserSession = {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email || '',
      phone: result.user.phone,
      otpVerified: true,
    };
    const isAdminSession = !isStaticToken && isStrictAdminEmail(sessionUser.email);
    const localActiveEmails = readLocalSubAdmins()
      .filter((m) => m.active)
      .map((m) => m.email);
    if (!isAdminSession && (isStrictAdminEmail(sessionUser.email) || isActiveSubAdminEmail(sessionUser.email, localActiveEmails))) {
      setSubAdminNotice(
        'Please sign in with your Google account to unlock the Admin Dashboard.'
      );
    } else {
      setSubAdminNotice(null);
    }
    const nextProfile: UserProfileRecord = {
      uid: sessionUser.uid,
      displayName: sessionUser.displayName,
      email: sessionUser.email,
      roles: isAdminSession ? ['CUSTOMER', 'SELLER', 'ADMIN'] : ['CUSTOMER'],
      sellerApproved: isAdminSession,
      ...(isAdminSession
        ? { sellerStudioName: 'Maison de Petals Atelier', pickupPincode: '302001' }
        : {}),
    };
    setSessionToken(String(result.token));
    setCredentialUser(sessionUser);
    setAuthMethod(sessionUser.uid.startsWith('cred_') ? 'credentials' : 'otp');
    setProfile(nextProfile);
    if (isAdminSession) {
      setAllUsers((prev) =>
        prev.some((u) => u.uid === nextProfile.uid) ? prev : [nextProfile, ...prev]
      );
    }
  };

  const signOutUser = async () => {
    if (user) {
      await signOut(auth);
    }
    setCredentialUser(null);
    setSessionToken(null);
    setAuthMethod(null);
    setGoogleOtpVerified(false);
    setIsCloudSubAdmin(false);
    setSubAdminNotice(null);
    setProfile(null);
    setOrders([]);
    setQuotes([]);
    setAllUsers([]);
    setActiveWorkspaceRole('CUSTOMER');
  };

  const isAuthenticated = Boolean(user || credentialUser);
  const otpVerified = Boolean(credentialUser?.otpVerified || googleOtpVerified);
  const isPrimaryAdmin = Boolean(
    (user?.emailVerified && isStrictAdminEmail(user.email)) ||
      (!user && credentialUser && isStrictAdminEmail(credentialUser.email))
  );
  const isSubAdmin = Boolean(!isPrimaryAdmin && isCloudSubAdmin);
  const isCloudAdminSynced = Boolean(
    user?.emailVerified && (isStrictAdminEmail(user.email) || isCloudSubAdmin)
  );
  const isAdmin = isPrimaryAdmin || isSubAdmin;

  // Never let a non-admin session stay on the ADMIN workspace tab
  useEffect(() => {
    if (!isAdmin && activeWorkspaceRole === 'ADMIN') {
      setActiveWorkspaceRole('CUSTOMER');
    }
  }, [isAdmin, activeWorkspaceRole]);

  const assertAdmin = () => {
    if (!isAdmin) {
      throw new Error(
        `Admin actions are restricted to ${PRIMARY_ADMIN_EMAIL} and verified Google Sub-Admins.`
      );
    }
  };

  const assertPrimaryAdmin = () => {
    if (!isPrimaryAdmin) {
      throw new Error(
        `Only the Primary Owner Admin (${PRIMARY_ADMIN_EMAIL}) can add, pause, or remove Sub-Admins.`
      );
    }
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

    if (!user) {
      const localProduct: Product = {
        id: productId,
        slug: productId,
        sellerId: profile.uid,
        sellerName,
        pickupPincode: profile.pickupPincode || '302001',
        title: trimmedTitle,
        subtitle: `Handcrafted by ${sellerName}`,
        description: `Artisan SKU listed directly via Maison de Petals Admin & Seller Studio (${input.fulfillmentType}).`,
        category: input.category,
        imageUrl: IMG_BIRTHDAY_HAMPER,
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
            label: 'Studio Edition',
            priceInr: input.priceInr,
            weightGrams: 350,
            stockQty: input.stockQty,
          },
        ],
        rating: 4.9,
        reviewCount: 1,
        active: true,
      };
      setSellerProducts((prev) => [localProduct, ...prev]);
      return;
    }

    const path = `products/${productId}`;
    try {
      await setDoc(doc(db, 'products', productId), {
        id: productId,
        sellerId: user.uid,
        sellerName,
        title: trimmedTitle,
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
    if (!user) {
      setSellerProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? {
                ...p,
                title: trimmedTitle,
                category: updates.category,
                fulfillmentType: updates.fulfillmentType,
                craftingLeadDays: updates.craftingLeadDays,
                giftBoxEligible: updates.giftBoxEligible,
                giftBoxSizeSlot: updates.giftBoxSizeSlot,
                isCustomizable: updates.isCustomizable,
                active: updates.active,
                variants: p.variants.map((v, idx) =>
                  idx === 0
                    ? { ...v, priceInr: updates.priceInr, stockQty: updates.stockQty }
                    : v
                ),
              }
            : p
        )
      );
      return;
    }
    const path = `products/${productId}`;
    try {
      await updateDoc(doc(db, 'products', productId), {
        title: trimmedTitle,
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
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteAdminProduct = async (productId: string) => {
    assertAdmin();
    if (!user) {
      setSellerProducts((prev) => prev.filter((p) => p.id !== productId));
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
      setOrders((prev) => [record, ...prev]);
      return record;
    }

    const path = `orders/${orderId}`;
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderNumber: record.orderNumber,
        customerId: record.customerId,
        customerName: record.customerName,
        destPincode: record.destPincode,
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
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...cleaned } : o)));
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
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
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

  const persistSubAdminRoster = async (nextMembers: SubAdminRecord[]) => {
    const cleanMembers: SubAdminRecord[] = nextMembers.slice(0, MAX_SUB_ADMINS).map((m) => ({
      id: m.id.slice(0, 64),
      email: normalizeEmail(m.email).slice(0, 180),
      displayName: m.displayName.trim().slice(0, 100),
      roleLabel: m.roleLabel.trim().slice(0, 60) || 'Store Sub-Admin',
      active: Boolean(m.active),
      addedBy: PRIMARY_ADMIN_EMAIL,
      addedAtIso: m.addedAtIso.slice(0, 40),
    }));
    const activeEmails = cleanMembers
      .filter((m) => m.active)
      .map((m) => normalizeEmail(m.email));

    setSubAdmins(cleanMembers);
    writeLocalSubAdmins(cleanMembers);

    if (!user) return;
    const path = 'adminTeam/registry';
    try {
      await setDoc(doc(db, 'adminTeam', 'registry'), {
        activeEmails,
        members: cleanMembers,
        maxSubAdmins: MAX_SUB_ADMINS,
        updatedBy: PRIMARY_ADMIN_EMAIL,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const addSubAdmin = async (input: {
    email: string;
    displayName: string;
    roleLabel?: string;
  }) => {
    assertPrimaryAdmin();
    const validation = validateSubAdminAddition(input, subAdmins);
    if (!validation.ok) {
      throw new Error(validation.error);
    }
    await persistSubAdminRoster([...subAdmins, validation.record]);
  };

  const toggleSubAdminActive = async (subAdminId: string) => {
    assertPrimaryAdmin();
    const exists = subAdmins.some((m) => m.id === subAdminId);
    if (!exists) return;
    const nextMembers = subAdmins.map((m) =>
      m.id === subAdminId ? { ...m, active: !m.active } : m
    );
    await persistSubAdminRoster(nextMembers);
  };

  const removeSubAdmin = async (subAdminId: string) => {
    assertPrimaryAdmin();
    const nextMembers = subAdmins.filter((m) => m.id !== subAdminId);
    await persistSubAdminRoster(nextMembers);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        credentialUser,
        isAuthenticated,
        isAdmin,
        isPrimaryAdmin,
        isSubAdmin,
        isCloudAdminSynced,
        subAdmins,
        subAdminNotice,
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
        addSubAdmin,
        toggleSubAdminActive,
        removeSubAdmin,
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
