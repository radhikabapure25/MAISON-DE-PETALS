import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cookie,
  FileText,
  Lock,
  Mail,
  Shield,
  Truck,
} from 'lucide-react';
import { PRIMARY_ADMIN_EMAIL } from '../domain/commerce';

export type LegalTab = 'security' | 'terms' | 'privacy' | 'shipping' | 'cookies';

interface LegalPoliciesPageProps {
  activeTab: LegalTab;
  onSelectTab: (tab: LegalTab) => void;
  onBackToShop: () => void;
}

const LAST_UPDATED = 'December 11, 2026';

export function LegalPoliciesPage({
  activeTab,
  onSelectTab,
  onBackToShop,
}: LegalPoliciesPageProps) {
  const tabs: Array<{
    id: LegalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'security', label: 'Security Policy', icon: Shield },
    { id: 'terms', label: 'Terms & Conditions', icon: FileText },
    { id: 'privacy', label: 'Privacy Policy', icon: Lock },
    { id: 'shipping', label: 'Shipping & Returns', icon: Truck },
    { id: 'cookies', label: 'Cookies & Storage', icon: Cookie },
  ];

  return (
    <div className="bg-[#FAF5F0] dark:bg-[#161110] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-5xl mx-auto px-5 sm:px-6 py-10 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={onBackToShop}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B6D62] dark:text-[#D6B8AA] hover:underline mb-3 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Boutique
            </button>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8B6D62] dark:text-[#D6B8AA]">
              Trust Center · Maison de Petals
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] mt-1">
              Security, Terms &amp; Store Policies
            </h1>
            <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1.5">
              Effective &amp; Last Updated: {LAST_UPDATED} · Compliant with Indian IT Act 2000 &amp;
              DPDPA 2023
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href="./.well-known/security.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#211A17] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420]"
            >
              security.txt
            </a>
            <a
              href="./llms.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#211A17] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420]"
            >
              llms.txt
            </a>
            <a
              href="./sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#211A17] text-[#4A3731] dark:text-[#F9F2EC] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420]"
            >
              sitemap.xml
            </a>
          </div>
        </div>

        {/* Policy Tabs */}
        <div
          role="tablist"
          aria-label="Legal and Security Policies"
          className="flex flex-wrap items-center gap-2 border-b border-[#E8DDD3] dark:border-[#3A2E29] pb-3"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-full transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                    : 'bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ==================== 1. SECURITY POLICY ==================== */}
        {activeTab === 'security' && (
          <article className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-6 text-sm leading-relaxed text-[#5C473F] dark:text-[#D5C5BC]">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Security Policy &amp; Vulnerability Disclosure
              </h2>
              <p className="mt-2">
                Maison de Petals protects shopper accounts, custom gift photos, and payment
                transactions through defense-in-depth engineering across the browser, Express API
                server, and Google Cloud Firestore.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5">
                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Database Default-Deny &amp; Single-Email Admin Lock
                </p>
                <p>
                  Cloud Firestore enforces a global default-deny ruleset. Administrative read/write
                  and CRUD permissions are locked exclusively to verified Firebase identity{' '}
                  <code className="font-mono">{PRIMARY_ADMIN_EMAIL}</code>. Customer PII is
                  strictly isolated per UID.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5">
                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Payment Integrity (PCI-DSS &amp; HMAC-SHA256)
                </p>
                <p>
                  We never store raw credit card numbers, CVVs, or UPI PINs on our servers. All
                  live payments execute through Razorpay Checkout with server-side HMAC-SHA256
                  signature verification and tamper-proof cart total recalculation.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5">
                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Private Photo Upload Hardening
                </p>
                <p>
                  Photos uploaded for personalized brass frames or gift hampers undergo binary
                  magic-byte verification (JPEG, PNG, WebP only), strict 5 MB size caps, and
                  automatic deletion after studio printing.
                </p>
              </div>
              <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5">
                <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Authentication, Rate Limiting &amp; Headers
                </p>
                <p>
                  Credential accounts use salted <code className="font-mono">scrypt</code> password
                  hashing and constant-time comparison. OTP challenges expire in 5 minutes with
                  attempt caps. API endpoints enforce HTTP security headers and sliding-window rate
                  limits.
                </p>
              </div>
            </div>

            <div className="border-t border-[#E8DDD3] dark:border-[#3A2E29] pt-5 space-y-2">
              <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Responsible Vulnerability Disclosure
              </h3>
              <p>
                If you discover a security vulnerability, please report it privately before public
                disclosure. We acknowledge reports within 48 hours and commit not to pursue legal
                action against good-faith researchers who avoid accessing other users&apos; data or
                disrupting service availability.
              </p>
              <p className="inline-flex items-center gap-2 text-xs font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                <Mail className="w-4 h-4 text-[#8B6D62]" />
                Security Contact:{' '}
                <a href={`mailto:${PRIMARY_ADMIN_EMAIL}`} className="underline">
                  {PRIMARY_ADMIN_EMAIL}
                </a>{' '}
                (also published at <code className="font-mono">/.well-known/security.txt</code>)
              </p>
            </div>
          </article>
        )}

        {/* ==================== 2. TERMS & CONDITIONS ==================== */}
        {activeTab === 'terms' && (
          <article className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-[#5C473F] dark:text-[#D5C5BC]">
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Terms &amp; Conditions of Use
            </h2>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                1. Handcrafted Nature &amp; Artisan Variations
              </h3>
              <p>
                Every bouquet, crochet charm, stoneware mug, soy candle, and pressed-flower frame
                at Maison de Petals is handcrafted in small batches across our 5 partner studios
                (Jaipur, Kochi, Bengaluru, Udaipur, and Pune). Minor organic variations in glaze,
                petal curve, or thread tension are hallmarks of authentic handmade work rather than
                defects.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                2. Pricing, Taxes &amp; Saturday Offers
              </h3>
              <p>
                All prices are displayed in Indian Rupees (INR) inclusive of applicable GST.
                Automated Saturday 15% OFF promotions apply during Indian Standard Time (IST)
                Saturdays on eligible items and cannot be stacked with custom bulk wedding quotes
                unless confirmed in writing.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                3. Personalized Orders, 3D Gift Boxes &amp; Payment Policy
              </h3>
              <p>
                Because engraved keepsakes, photo frames, and custom-curated 3D Gift Boxes are made
                specifically for your recipient, Cash on Delivery (COD) is unavailable on custom
                orders. Eligible orders above the store threshold may use our Hybrid Payment option
                (30% upfront UPI deposit + 70% payable on delivery) where supported by the
                destination PIN code.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                4. Accounts, Artisan Sellers &amp; Acceptable Use
              </h3>
              <p>
                Customers are responsible for maintaining accurate delivery PIN codes and contact
                information. Independent artisan sellers require explicit store admin approval
                before listing SKUs. Misuse, fraudulent orders, scraping private endpoints, or
                unauthorized access attempts will result in immediate account termination.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                5. Governing Law &amp; Grievance Redressal
              </h3>
              <p>
                These Terms are governed by the laws of India. Any disputes are subject to the
                exclusive jurisdiction of courts in Bengaluru, Karnataka. For support or legal
                notices, email{' '}
                <a href={`mailto:${PRIMARY_ADMIN_EMAIL}`} className="underline">
                  {PRIMARY_ADMIN_EMAIL}
                </a>
                .
              </p>
            </section>
          </article>
        )}

        {/* ==================== 3. PRIVACY POLICY ==================== */}
        {activeTab === 'privacy' && (
          <article className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-[#5C473F] dark:text-[#D5C5BC]">
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Privacy Policy (DPDPA 2023 Compliant)
            </h2>
            <p>
              Maison de Petals respects your privacy and processes personal data strictly in
              accordance with India&apos;s Digital Personal Data Protection Act, 2023 (DPDPA).
            </p>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                1. Information We Collect
              </h3>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>Account Data:</strong> Name, email address, optional phone number, and
                  authentication provider metadata (Google, GitHub, Email/Password, or OTP).
                </li>
                <li>
                  <strong>Order &amp; Delivery Data:</strong> Recipient name, 6-digit Indian PIN
                  code, delivery ETA preferences, gift notes, and engraving text.
                </li>
                <li>
                  <strong>Custom Photos:</strong> Uploaded images are used strictly to print and
                  assemble your ordered keepsake frame or hamper and are never used for marketing or
                  AI training.
                </li>
                <li>
                  <strong>Payment Metadata:</strong> Payment method, Razorpay Order/Payment IDs, and
                  verification status (never raw card numbers or UPI PINs).
                </li>
              </ul>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                2. Third-Party Processors
              </h3>
              <p>
                We share minimal necessary data with trusted processors solely to fulfill your
                order: Google Cloud / Firebase (authentication and encrypted order storage),
                Razorpay (UPI/card checkout), Google Maps Platform (studio locator), and Indian
                courier partners (PIN-code dispatch). We never sell your personal data.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                3. Your Rights as a Data Principal
              </h3>
              <p>
                You may request access to, correction of, or erasure of your personal data at any
                time by contacting our Grievance Officer at{' '}
                <a href={`mailto:${PRIMARY_ADMIN_EMAIL}`} className="underline">
                  {PRIMARY_ADMIN_EMAIL}
                </a>
                . Verified erasure requests are fulfilled within 7 business days (excluding tax
                invoice records required by Indian law).
              </p>
            </section>
          </article>
        )}

        {/* ==================== 4. SHIPPING & RETURNS ==================== */}
        {activeTab === 'shipping' && (
          <article className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-[#5C473F] dark:text-[#D5C5BC]">
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Shipping, Cancellation &amp; Refund Policy
            </h2>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                1. Dispatch Timelines &amp; Mixed-Cart Delivery
              </h3>
              <p>
                <strong>Ready-to-Ship items</strong> dispatch within 24 hours.{' '}
                <strong>Made-to-Order handmade pieces</strong> require 2–5 crafting days before
                dispatch. When your cart contains both, you may choose{' '}
                <strong>Consolidated Shipping</strong> (single eco-friendly parcel, free above
                ₹1,499) or <strong>Split Shipping</strong> (ready items arrive first).
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                2. Order Cancellations
              </h3>
              <p>
                Orders in <strong>CONFIRMED</strong> status can be cancelled directly from your{' '}
                <em>My Orders</em> workspace before an artisan studio starts crafting. Once an order
                transitions to <strong>CRAFTING</strong> or <strong>SHIPPED</strong>, customized
                items cannot be cancelled.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                3. Damaged-in-Transit Replacements &amp; Refunds
              </h3>
              <p>
                Standard non-customized items are eligible for return within 7 days of delivery in
                unused original packaging. Personalized gifts and custom 3D Gift Boxes are final sale
                unless damaged in transit — share a quick unboxing video within 48 hours of delivery
                to{' '}
                <a href={`mailto:${PRIMARY_ADMIN_EMAIL}`} className="underline">
                  {PRIMARY_ADMIN_EMAIL}
                </a>{' '}
                for a free priority replacement or full refund processed to your original payment
                source within 5–7 business days.
              </p>
            </section>
          </article>
        )}

        {/* ==================== 5. COOKIES & STORAGE ==================== */}
        {activeTab === 'cookies' && (
          <article className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-[#5C473F] dark:text-[#D5C5BC]">
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Cookie &amp; Browser Storage Policy
            </h2>
            <p>
              Maison de Petals uses strictly necessary browser storage to keep your shopping bag,
              dark-mode preference, and login session working reliably. We do{' '}
              <strong>not</strong> sell browsing profiles or inject invasive cross-site ad
              trackers.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E8DDD3] dark:border-[#3A2E29] text-[#4A3731] dark:text-[#F9F2EC]">
                    <th className="py-2 pr-4 font-semibold">Key / Mechanism</th>
                    <th className="py-2 pr-4 font-semibold">Category</th>
                    <th className="py-2 font-semibold">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD3]/70 dark:divide-[#3A2E29]">
                  <tr>
                    <td className="py-2.5 pr-4 font-mono">mdp_cart_v1</td>
                    <td className="py-2.5 pr-4">Strictly Essential</td>
                    <td className="py-2.5">
                      Preserves shopping bag items and 3D gift box selections across page reloads
                      (never stores raw uploaded photo binaries).
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-mono">mdp_dark_mode</td>
                    <td className="py-2.5 pr-4">Preference</td>
                    <td className="py-2.5">Remembers your chosen light or dark theme.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-mono">Firebase Auth IndexedDB</td>
                    <td className="py-2.5 pr-4">Strictly Essential</td>
                    <td className="py-2.5">
                      Maintains verified Google/GitHub sign-in state for order tracking and seller
                      tools.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
              You can clear local storage and cookies at any time in your browser settings. Session
              bearer tokens for password/OTP sign-in are held strictly in memory and cleared
              automatically when you close the tab.
            </p>
          </article>
        )}
      </div>
    </div>
  );
}
