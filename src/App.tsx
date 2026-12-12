import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Moon, Shield, ShoppingBag, Sun, UserCircle2, X } from 'lucide-react';
import { INITIAL_CATALOG } from './domain/catalog';
import { computeCompositeCartKey, formatInr } from './domain/commerce';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BoutiqueStorefront } from './components/BoutiqueStorefront';
import { ProductDetailModal } from './components/ProductDetailModal';
import { GiftBox3DStudio } from './components/GiftBox3DStudio';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutPage } from './components/CheckoutPage';
import { DemoQrApprovalPage } from './components/DemoQrApprovalPage';
import { OfferLandingPage } from './components/OfferLandingPage';
import { CorporateGiftingPage } from './components/CorporateGiftingPage';
import { ArtisanMapView } from './components/ArtisanMapView';
import { MultiRoleWorkspace } from './components/MultiRoleWorkspace';
import { GeminiConciergeDrawer } from './components/GeminiConciergeDrawer';
import { AuthModal } from './components/AuthModal';
import { BlogPage } from './components/BlogPage';
import { DocumentationPage } from './components/DocumentationPage';
import { LegalPoliciesPage, type LegalTab } from './components/LegalPoliciesPage';
import { NotificationCenter } from './components/NotificationCenter';
import { ScrollProgressThread } from './components/HandDrawnArt';
import { evaluateSaturdayOffer } from './domain/saturdayOffers';
import { applyRouteSeo } from './domain/seo';
import { checkPincodeServiceability } from './domain/apiClient';
import { mergeCatalogWithAdminProducts } from './domain/orderTracking';
import { parseAppHash, type AppRouteId } from './domain/checkoutFlow';
import type { CartLineItem, PinCodeServiceability, Product } from './domain/types';

type ActiveRoute = AppRouteId;

function parseCurrentWindowHash(currentRoute: ActiveRoute = 'boutique'): {
  route: ActiveRoute;
  legalTab: LegalTab;
  anchorId: string | null;
} {
  if (typeof window === 'undefined') {
    return { route: 'boutique', legalTab: 'security', anchorId: null };
  }
  const parsed = parseAppHash(window.location.hash, currentRoute);
  return {
    route: parsed.route,
    legalTab: parsed.legalTab as LegalTab,
    anchorId: parsed.anchorId,
  };
}

function MaisonDePetalsAppShell() {
  const {
    isAuthenticated,
    isAdmin,
    profile,
    sellerProducts,
    storePolicy,
    openAuthModal,
    clearAuthError,
    setActiveWorkspaceRole,
  } = useAuth();
  const initialHash = useMemo(() => parseCurrentWindowHash('boutique'), []);
  const [route, setRoute] = useState<ActiveRoute>(initialHash.route);
  const [legalTab, setLegalTab] = useState<LegalTab>(initialHash.legalTab);
  const [pendingAnchorId, setPendingAnchorId] = useState<string | null>(initialHash.anchorId);
  const [rawHash, setRawHash] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash : ''
  );
  const routeRef = useRef<ActiveRoute>(initialHash.route);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const openLegalPage = (tab: LegalTab) => {
    setLegalTab(tab);
    setRoute('legal');
  };

  useEffect(() => {
    routeRef.current = route;
    if (pendingAnchorId) {
      const targetId = pendingAnchorId;
      const timer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        setPendingAnchorId(null);
      }, 60);
      applyRouteSeo(route, legalTab);
      clearAuthError();
      return () => window.clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    applyRouteSeo(route, legalTab);
    clearAuthError();
  }, [route, legalTab, pendingAnchorId, clearAuthError]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseCurrentWindowHash(routeRef.current);
      setRawHash(window.location.hash);
      setRoute(parsed.route);
      setLegalTab(parsed.legalTab);
      setPendingAnchorId(parsed.anchorId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved =
        window.localStorage.getItem('mdp_dark_mode') ??
        window.localStorage.getItem('handicraft_dark_mode');
      return saved === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('mdp_dark_mode', String(darkMode));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [darkMode]);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const [pincode, setPincode] = useState('560001');
  const [pinInfo, setPinInfo] = useState<PinCodeServiceability | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const [bagToast, setBagToast] = useState<{
    title: string;
    imageUrl: string;
    addedCount: number;
    bagCount: number;
    subtotalInr: number;
  } | null>(null);
  const bagToastTimerRef = useRef<number | null>(null);
  const [cartItems, setCartItems] = useState<CartLineItem[]>(() => {
    try {
      const saved =
        window.localStorage.getItem('mdp_cart_v1') ??
        window.localStorage.getItem('handicraft_cart_v1');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? (parsed as CartLineItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const compact = cartItems.map((item) => ({
        ...item,
        customizationPayload: {
          ...item.customizationPayload,
          uploadedPhotoDataUrl: undefined,
        },
      }));
      window.localStorage.setItem('mdp_cart_v1', JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
  }, [cartItems]);

  const [previewSaturday, setPreviewSaturday] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const saturdayOffer = useMemo(
    () => evaluateSaturdayOffer(new Date(clockTick), previewSaturday),
    [clockTick, previewSaturday]
  );

  // Combine built-in catalog + live Admin/Seller edits, hides, and newly created SKUs
  const allProducts = useMemo(
    () => mergeCatalogWithAdminProducts(INITIAL_CATALOG, sellerProducts),
    [sellerProducts]
  );

  const handleOpenProductBySlug = (slug: string) => {
    const match = allProducts.find((p) => p.slug === slug);
    setRoute('boutique');
    if (match) setSelectedProduct(match);
  };

  // Pre-fetch default Bengaluru pin code ETA on initial load (works on both Express and static GitHub Pages)
  useEffect(() => {
    void checkPincodeServiceability('560001', 500).then((res) => {
      if (res.ok && res.data.serviceable) {
        setPinInfo(res.data);
      }
    });
  }, []);

  const totalBagCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  // Close open cart drawer cleanly whenever route changes
  useEffect(() => {
    setCartOpen(false);
  }, [route]);

  useEffect(() => {
    return () => {
      if (bagToastTimerRef.current) {
        window.clearTimeout(bagToastTimerRef.current);
      }
    };
  }, []);

  const upsertCartItems = (incoming: CartLineItem[]) => {
    if (incoming.length === 0) return;
    const nextCart = [...cartItems];
    for (const item of incoming) {
      const idx = nextCart.findIndex((x) => x.compositeKey === item.compositeKey);
      if (idx >= 0) {
        nextCart[idx] = { ...nextCart[idx], quantity: nextCart[idx].quantity + item.quantity };
      } else {
        nextCart.push(item);
      }
    }
    setCartItems(nextCart);
    setSelectedProduct(null);

    // Keep shopping uninterrupted: never force-open CartDrawer on Add to Bag.
    // Show a compact non-blocking floating confirmation toast instead.
    if (!cartOpen) {
      const addedCount = incoming.reduce((sum, item) => sum + item.quantity, 0);
      const bagCount = nextCart.reduce((sum, item) => sum + item.quantity, 0);
      const subtotalInr = nextCart.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0);
      const leadTitle =
        incoming.length > 1
          ? `${incoming[0].giftBoxName || incoming[0].title} (+${incoming.length - 1} more)`
          : incoming[0].title;

      setBagToast({
        title: leadTitle,
        imageUrl: incoming[0].imageUrl,
        addedCount,
        bagCount,
        subtotalInr,
      });
      if (bagToastTimerRef.current) {
        window.clearTimeout(bagToastTimerRef.current);
      }
      bagToastTimerRef.current = window.setTimeout(() => {
        setBagToast(null);
      }, 6000);
    }
  };

  const handleQuickAdd = (product: Product) => {
    const variant = product.variants[0];
    const compositeKey = computeCompositeCartKey(product.id, variant.id, {}, null);
    upsertCartItems([
      {
        compositeKey,
        productId: product.id,
        variantId: variant.id,
        variantLabel: variant.label,
        title: product.title,
        imageUrl: product.imageUrl,
        sellerId: product.sellerId,
        sellerName: product.sellerName,
        unitPriceInr: variant.priceInr,
        weightGrams: variant.weightGrams,
        quantity: 1,
        fulfillmentType: product.fulfillmentType,
        craftingLeadDays: product.craftingLeadDays,
        isCustomizable: product.isCustomizable,
        giftBoxGroupId: null,
        customizationPayload: {},
      },
    ]);
  };

  const handleUpdateQty = (compositeKey: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.compositeKey === compositeKey
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (compositeKey: string) => {
    setCartItems((prev) => prev.filter((item) => item.compositeKey !== compositeKey));
  };

  const cartSummary = useMemo(() => {
    if (cartItems.length === 0) return 'Cart is empty.';
    return cartItems.map((i) => `${i.title} x${i.quantity} (₹${i.unitPriceInr})`).join(', ');
  }, [cartItems]);

  const bouquetProduct =
    allProducts.find((p) => p.slug === 'satin-rose-bouquet') ?? allProducts[0];

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#FAF5F0] dark:bg-[#161110] text-[#4A3731] dark:text-[#F9F2EC] transition-colors duration-300">
      {/* Hair-thin scroll progress ribbon */}
      <ScrollProgressThread />

      {/* Dismissible Google Maps Quota Notice — shown only inside Artisan Map so it never clutters shopping/checkout */}
      {gmpQuotaExceeded && route === 'maps' && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2 text-xs flex items-center justify-between gap-3">
          <span className="flex-1 text-center">
            Google Maps API quota is reached for the demo key — switched automatically to our free{' '}
            <strong>Interactive Studio Atlas</strong>.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            aria-label="Dismiss Google Maps quota notice"
            className="p-1 rounded-full hover:bg-amber-200/60 dark:hover:bg-amber-900/60 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Slim Non-Sticky Dismissible Announcement Bar (<= 36px; hidden during focused checkout/demo-pay) */}
      {!bannerDismissed && route !== 'checkout' && route !== 'demo-pay' && (
        <div className="bg-[#4A3731] dark:bg-[#261D1A] text-[#FAF5F0] text-xs px-4 sm:px-6 h-9 flex items-center justify-between gap-3 border-b border-white/10">
          <button
            type="button"
            onClick={() => setRoute('offer')}
            className="truncate text-left hover:underline cursor-pointer"
          >
            {saturdayOffer.isSaturdayLive
              ? `Saturday Offer LIVE: Automatic 15% OFF (${saturdayOffer.activeOffer.promoCode}) · Free shipping above ₹1,499`
              : `Free pan-India shipping above ₹1,499 · Automated Saturday 15% OFF (${saturdayOffer.countdown.label})`}
          </button>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement bar"
            className="text-[#FAF5F0]/75 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Single-Row 3-Zone Header (replaced by dedicated secure checkout header on #checkout/#demo-pay) */}
      {route !== 'checkout' && route !== 'demo-pay' && (
      <header className="sticky top-0 z-30 bg-[#FFFDFB]/95 dark:bg-[#1C1614]/95 backdrop-blur-md border-b border-[#E8DDD3] dark:border-[#3A2E29] transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          {/* Zone 1: MAISON DE PETALS Editorial Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setRoute('boutique');
            }}
            className="flex flex-col leading-none whitespace-nowrap shrink-0 group"
          >
            <span className="font-sans text-[11px] sm:text-base font-semibold tracking-[0.12em] sm:tracking-[0.2em] uppercase text-[#4A3731] dark:text-[#F9F2EC] group-hover:text-[#8B6D62] dark:group-hover:text-[#D6B8AA] transition-colors">
              MAISON DE PETALS
            </span>
            <span className="hidden sm:block text-[9px] tracking-[0.24em] uppercase text-[#8B6D62] dark:text-[#C4A295] mt-1">
              The Art of Handmade
            </span>
          </a>

          {/* Zone 2: Concise Single-Line Shopper Nav Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-[#786259] dark:text-[#C9B7AE]"
          >
            {(
              [
                { id: 'boutique', label: 'Shop' },
                { id: 'studio', label: 'Gift Box 3D' },
                { id: 'maps', label: 'Artisan Map' },
                { id: 'offer', label: 'Offers' },
                { id: 'blog', label: 'Journal' },
                { id: 'corporate', label: 'Bulk Gifts' },
              ] as const
            ).map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => {
                  setSelectedProduct(null);
                  setCartOpen(false);
                  setRoute(nav.id);
                }}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === nav.id
                    ? 'border-[#8B6D62] dark:border-[#D6B8AA] text-[#4A3731] dark:text-[#F9F2EC]'
                    : 'border-transparent hover:text-[#4A3731] dark:hover:text-[#F9F2EC]'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Alerts + Dark Mode + Sign In / Account + Bag */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <NotificationCenter
              products={allProducts}
              saturdayOffer={saturdayOffer}
              onInspectProductSlug={handleOpenProductBySlug}
              onOpenOffers={() => setRoute('offer')}
            />
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="p-1.5 sm:p-2 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#261E1B] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#332824] transition-colors cursor-pointer shrink-0"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-[#8B6D62]" />
              )}
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setActiveWorkspaceRole('ADMIN');
                  setRoute('workspace');
                }}
                aria-label="Open Admin Dashboard"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold rounded-full bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            )}

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => setRoute('workspace')}
                aria-label="Open My Account and Orders"
                className={`inline-flex items-center gap-1.5 p-1.5 sm:px-3.5 sm:py-2 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === 'workspace'
                    ? 'bg-[#F4ECE4] dark:bg-[#332824] border-[#8B6D62] dark:border-[#C4A295] text-[#4A3731] dark:text-[#F9F2EC]'
                    : 'bg-[#FAF5F0] dark:bg-[#261E1B] border-[#E8DDD3] dark:border-[#3D312C] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#332824]'
                }`}
              >
                <UserCircle2 className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <span className="hidden sm:inline">
                  {profile?.displayName?.split(' ')[0] || 'Account'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                aria-label="Sign in with Google, Password, OTP, or GitHub"
                className="inline-flex items-center gap-1.5 p-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#261E1B] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#332824] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserCircle2 className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Bag (${totalBagCount})`}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Bag ({totalBagCount})</span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Nav Row */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden flex items-center gap-4 px-4 pb-2 overflow-x-auto text-xs font-medium text-[#786259] dark:text-[#C9B7AE]"
        >
          {(
            [
              { id: 'boutique', label: 'Shop' },
              { id: 'studio', label: 'Gift Box 3D' },
              { id: 'offer', label: 'Offers' },
              { id: 'blog', label: 'Journal' },
              { id: 'corporate', label: 'Bulk Gifts' },
              { id: 'maps', label: 'Artisan Map' },
              { id: 'workspace', label: 'My Orders' },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setRoute(nav.id)}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                route === nav.id
                  ? 'border-[#8B6D62] dark:border-[#D6B8AA] text-[#4A3731] dark:text-[#F9F2EC]'
                  : 'border-transparent'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>
      </header>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {route === 'boutique' && (
          <BoutiqueStorefront
            products={allProducts}
            pincode={pincode}
            pinInfo={pinInfo}
            onPincodeChecked={(pin, info) => {
              setPincode(pin);
              setPinInfo(info);
            }}
            onSelectProduct={(product) => setSelectedProduct(product)}
            onQuickAdd={handleQuickAdd}
            onOpenGiftBoxStudio={() => setRoute('studio')}
            onOpenOfferPage={() => setRoute('offer')}
            onOpenCorporatePage={() => setRoute('corporate')}
            onOpenArtisanMap={() => setRoute('maps')}
            onOpenConcierge={() => setConciergeOpen(true)}
          />
        )}

        {route === 'studio' && (
          <GiftBox3DStudio
            products={allProducts}
            onAddGiftBoxToCart={(boxItems) => upsertCartItems(boxItems)}
          />
        )}

        {route === 'offer' && (
          <OfferLandingPage
            bouquetProduct={bouquetProduct}
            saturdayOffer={saturdayOffer}
            previewSaturday={previewSaturday}
            onTogglePreviewSaturday={() => setPreviewSaturday((v) => !v)}
            onAddOfferToCart={(item) => upsertCartItems([item])}
            onBackToBoutique={() => setRoute('boutique')}
          />
        )}

        {route === 'blog' && (
          <BlogPage
            onOpenProductBySlug={handleOpenProductBySlug}
            onOpenOffers={() => setRoute('offer')}
          />
        )}

        {route === 'docs' && (
          <DocumentationPage
            onOpenWorkspace={() => setRoute('workspace')}
            onOpenBlog={() => setRoute('blog')}
            onOpenOffers={() => setRoute('offer')}
          />
        )}

        {route === 'corporate' && <CorporateGiftingPage />}

        {route === 'maps' && (
          <ArtisanMapView
            products={allProducts}
            pincode={pincode}
            pinInfo={pinInfo}
            onPincodeChecked={(pin, info) => {
              setPincode(pin);
              setPinInfo(info);
            }}
            onInspectProduct={(product) => {
              setRoute('boutique');
              setSelectedProduct(product);
            }}
            onQuickAdd={handleQuickAdd}
          />
        )}

        {route === 'workspace' && (
          <MultiRoleWorkspace
            catalogCount={allProducts.filter((p) => p.active).length}
            onOpenDocs={() => setRoute('docs')}
          />
        )}

        {route === 'legal' && (
          <LegalPoliciesPage
            activeTab={legalTab}
            onSelectTab={(tab) => setLegalTab(tab)}
            onBackToShop={() => setRoute('boutique')}
          />
        )}

        {route === 'checkout' && (
          <CheckoutPage
            items={cartItems}
            pincode={pincode}
            pinInfo={pinInfo}
            saturdayOffer={saturdayOffer}
            onPincodeChecked={(pin, info) => {
              setPincode(pin);
              setPinInfo(info);
            }}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onClearCart={() => setCartItems([])}
            onBackToShop={() => setRoute('boutique')}
            onOpenBagDrawer={() => setCartOpen(true)}
            onOpenOrders={() => setRoute('workspace')}
          />
        )}
        {route === 'demo-pay' && (
          <DemoQrApprovalPage
            rawHash={rawHash}
            onReturnToStore={() => {
              try {
                window.history.replaceState(null, '', `${window.location.pathname}#boutique`);
              } catch {
                // Ignore history restrictions
              }
              setRawHash('#boutique');
              setRoute('boutique');
            }}
          />
        )}
      </main>

      {/* Quiet Editorial Footer (hidden on full-bleed 3D Studio and focused Checkout/Demo-Pay routes) */}
      {route !== 'studio' && route !== 'checkout' && route !== 'demo-pay' && (
        <footer className="bg-[#FFFDFB] dark:bg-[#1C1614] border-t border-[#E8DDD3] dark:border-[#3A2E29] pt-10 pb-20 sm:pb-12 px-6 transition-colors duration-300">
          <div className="max-w-7xl mx-auto space-y-6 text-xs text-[#786259] dark:text-[#C9B7AE]">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div>
                <p className="font-sans text-sm font-semibold tracking-[0.2em] uppercase text-[#4A3731] dark:text-[#F9F2EC]">
                  MAISON DE PETALS
                </p>
                <p className="text-[10px] tracking-[0.22em] uppercase text-[#8B6D62] dark:text-[#C4A295] mt-1">
                  The Art of Handmade · ♡ Handmade with love ♡
                </p>
                <p className="mt-2">
                  Crafted by 5 Indian artisan studios · GPay, PhonePe, Paytm, Cards &amp; Razorpay ·
                  Private photo printing
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={() => setRoute('workspace')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  My Orders &amp; Account
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('studio')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  3D Gift Box Maker
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('blog')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Journal (10 Posts)
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('maps')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Artisan Map
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('docs')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Technical Docs
                </button>
              </div>
            </div>

            {/* Pre-Production Trust, Legal & Discovery Bar */}
            <div className="pt-5 border-t border-[#E8DDD3]/70 dark:border-[#3A2E29] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[11px]">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => openLegalPage('security')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Security Policy
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('terms')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Terms &amp; Conditions
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('privacy')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Privacy Policy (DPDPA)
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('shipping')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Shipping &amp; Returns
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('cookies')}
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC] cursor-pointer"
                >
                  Cookies
                </button>
                <a
                  href="./llms.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC]"
                >
                  llms.txt
                </a>
                <a
                  href="./sitemap.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#8B6D62] dark:hover:text-[#E5C9BC]"
                >
                  Sitemap
                </a>
              </div>
              <span>© {new Date().getFullYear()} Maison de Petals</span>
            </div>
          </div>
        </footer>
      )}

      {/* Modals & Drawers */}
      <AuthModal />

      <ProductDetailModal
        key={selectedProduct?.id ?? 'closed'}
        product={selectedProduct}
        pincode={pincode}
        pinInfo={pinInfo}
        onPincodeChecked={(pin, info) => {
          setPincode(pin);
          setPinInfo(info);
        }}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={(item) => upsertCartItems([item])}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        catalogProducts={allProducts}
        pincode={pincode}
        pinInfo={pinInfo}
        onPincodeChecked={(pin, info) => {
          setPincode(pin);
          setPinInfo(info);
        }}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCartItems([])}
        onQuickAddProduct={handleQuickAdd}
        onInspectProduct={(product) => setSelectedProduct(product)}
        onOpenWorkspace={() => setRoute('workspace')}
        onProceedToCheckoutPage={() => {
          setCartOpen(false);
          setBagToast(null);
          setRoute('checkout');
        }}
        saturdayOffer={saturdayOffer}
      />

      {/* Non-Blocking Added-to-Bag Floating Toast (lets shoppers keep browsing freely) */}
      {bagToast && !cartOpen && route !== 'checkout' && route !== 'demo-pay' && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Added item to bag notification"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-lg bg-[#FFFDFB] dark:bg-[#211A17] border border-[#D8C5B8] dark:border-[#4A3A33] shadow-2xl rounded-2xl p-3.5 sm:p-4 flex items-center gap-3.5"
        >
          <img
            src={bagToast.imageUrl}
            alt={bagToast.title}
            className="w-12 h-12 rounded-xl object-cover bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#3D312C] shrink-0"
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Added {bagToast.addedCount > 1 ? `${bagToast.addedCount} items` : 'to your bag'}
            </p>
            <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC] truncate">
              {bagToast.title}
            </p>
            <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
              {bagToast.subtotalInr >= storePolicy.freeShippingThresholdInr
                ? 'Free pan-India shipping unlocked!'
                : `Add ${formatInr(
                    Math.max(0, storePolicy.freeShippingThresholdInr - bagToast.subtotalInr)
                  )} more for FREE shipping`}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setBagToast(null)}
              className="px-3 py-1.5 text-[11px] font-medium border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer whitespace-nowrap"
            >
              Keep Shopping
            </button>
            <button
              type="button"
              onClick={() => {
                setBagToast(null);
                setCartOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[11px] font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              View Bag ({bagToast.bagCount})
            </button>
          </div>
        </div>
      )}

      {route !== 'checkout' && route !== 'demo-pay' && (
        <GeminiConciergeDrawer
          cartSummary={cartSummary}
          open={conciergeOpen}
          onOpenChange={setConciergeOpen}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MaisonDePetalsAppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
