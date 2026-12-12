import React, { useState } from 'react';
import {
  Bell,
  BookMarked,
  CalendarClock,
  CheckCircle2,
  Database,
  FileArchive,
  KeyRound,
  Layers,
  ShieldCheck,
  Users,
} from 'lucide-react';

type DocSectionId =
  | 'overview'
  | 'rbac'
  | 'database'
  | 'payments'
  | 'automation'
  | 'prezip';

const DOC_NAV: Array<{ id: DocSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Architecture & Stack', icon: Layers },
  { id: 'rbac', label: 'Admin, Seller & Customer RBAC', icon: Users },
  { id: 'database', label: 'Database Guide (Supabase & More)', icon: Database },
  { id: 'payments', label: 'Payments & Security Rules', icon: ShieldCheck },
  { id: 'automation', label: 'Saturday Offers & Email Alerts', icon: CalendarClock },
  { id: 'prezip', label: 'Pre-Zip & Submission Checklist', icon: FileArchive },
];

const RBAC_MATRIX = [
  {
    capability: 'Browse 20-product catalog, 3D Gift Box, Journal, Artisan Map',
    customer: 'Allowed (Public)',
    seller: 'Allowed',
    admin: 'Allowed',
  },
  {
    capability: 'Place orders & track own deliveries (/orders where customerId == uid)',
    customer: 'Own Orders Only',
    seller: 'Own + Assigned Seller Orders',
    admin: 'All Store Orders',
  },
  {
    capability: 'Cancel an unstarted order (CONFIRMED → CANCELLED)',
    customer: 'Own CONFIRMED Only',
    seller: 'Own Customer Orders',
    admin: 'Any Order',
  },
  {
    capability: 'Submit Seller Studio Onboarding Application',
    customer: 'Allowed (Sets studioName + PIN)',
    seller: 'Already Approved',
    admin: 'Full Access',
  },
  {
    capability: 'Publish & manage handmade SKUs (/products where sellerId == uid)',
    customer: 'Blocked (Locked)',
    seller: 'Own SKUs Only (Requires Approval)',
    admin: 'All SKUs + Delete',
  },
  {
    capability: 'Advance crafting/shipping status (CRAFTING → SHIPPED → DELIVERED)',
    customer: 'Blocked',
    seller: 'Assigned Orders Only',
    admin: 'All Orders',
  },
  {
    capability: 'Approve/revoke Seller accounts (/users list & role update)',
    customer: 'Blocked',
    seller: 'Blocked',
    admin: 'Admin Only',
  },
  {
    capability: 'Toggle Hybrid 30/70 COD Policy & manage Corporate Bulk Quotes',
    customer: 'Blocked',
    seller: 'Blocked',
    admin: 'Admin Only',
  },
];

const SUPABASE_SQL_BLUEPRINT = `-- Recommended Production Schema for Supabase (PostgreSQL 16 + RLS)
create type user_role as enum ('CUSTOMER', 'SELLER', 'ADMIN');
create type fulfillment_type as enum ('READY_TO_SHIP', 'MADE_TO_ORDER');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text not null unique,
  roles user_role[] not null default '{CUSTOMER}',
  seller_approved boolean not null default false,
  seller_studio_name text,
  pickup_pincode char(6),
  created_at timestamptz not null default now()
);

create table public.products (
  id text primary key,
  seller_id uuid not null references public.profiles(id),
  title text not null,
  category text not null,
  price_inr integer not null check (price_inr >= 49),
  fulfillment_type fulfillment_type not null,
  crafting_lead_days smallint not null default 1,
  gift_box_slot text not null default 'SMALL',
  is_customizable boolean not null default false,
  stock_qty integer not null default 0 check (stock_qty >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.notification_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  notify_new_products boolean not null default true,
  notify_saturday_offers boolean not null default true,
  created_at timestamptz not null default now()
);

-- Enable Row-Level Security (RLS) matching firestore.rules invariants
alter table public.profiles enable row level security;
alter table public.products enable row level security;`;

interface DocumentationPageProps {
  onOpenWorkspace: () => void;
  onOpenBlog: () => void;
  onOpenOffers: () => void;
}

export function DocumentationPage({
  onOpenWorkspace,
  onOpenBlog,
  onOpenOffers,
}: DocumentationPageProps) {
  const [activeSection, setActiveSection] = useState<DocSectionId>('overview');

  return (
    <div id="documentation-page" className="bg-[#FAF5F0] dark:bg-[#161110] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-6 py-10 space-y-8">
        {/* Header */}
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA] inline-flex items-center gap-1.5">
              <BookMarked className="w-3.5 h-3.5" />
              Maison de Petals Technical &amp; Submission Documentation · v2.0
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Complete System Documentation, Database Guide &amp; Pre-Zip Audit
            </h1>
            <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
              Everything evaluators, developers, and store owners need: architecture decisions,
              Admin/Seller/Customer permissions, Supabase vs Firestore guidance, Razorpay security,
              automated Saturday offers, and a pre-zip hygiene checklist.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
            >
              Open Multi-Role Workspace
            </button>
            <button
              type="button"
              onClick={onOpenBlog}
              className="px-4 py-2 text-xs font-semibold border border-[#E8DDD3] dark:border-[#3D312C] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2B221E] cursor-pointer"
            >
              View 10 Journal Stories
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sidebar Navigation */}
          <aside className="lg:col-span-3 lg:sticky lg:top-24 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-3 space-y-1">
            {DOC_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#8B6D62] text-white'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:bg-[#F4ECE4] dark:hover:bg-[#2B221E]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Documentation Body */}
          <div className="lg:col-span-9 space-y-6">
            {/* 1. OVERVIEW */}
            {activeSection === 'overview' && (
              <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-6">
                <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  1. System Architecture &amp; Feature Map
                </h2>
                <p className="text-sm text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                  Maison de Petals is a full-stack Indian handmade gifting boutique built with{' '}
                  <strong>React 19 + TypeScript + Vite</strong> on the frontend, an{' '}
                  <strong>Express + Zod</strong> API server (<code className="font-mono">server.ts</code>),{' '}
                  <strong>Three.js</strong> for the real-time 3D Gift Box Studio,{' '}
                  <strong>Firebase Auth &amp; Firestore</strong> for live multi-role persistence,{' '}
                  <strong>Razorpay Orders API</strong> for Indian payments, and{' '}
                  <strong>Google Maps Platform + Gemini</strong> for local artisan discovery and
                  gift curation.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {[
                    {
                      title: '20 Curated Products Across 5 Categories',
                      body: 'Bouquets, Crochet, Ceramics & Candles, Hampers, and Keepsakes sourced directly from 5 partner Indian studios (Jaipur, Kochi, Bengaluru, Udaipur, and Pune).',
                    },
                    {
                      title: 'Interactive 3D Gift Box Studio',
                      body: 'Enforces a 6-point spatial capacity limit across 5 editable box shapes, 5 lid artwork styles, editable custom title/subtitle, and pastel/cocoa ribbon colors.',
                    },
                    {
                      title: 'Mixed-Cart Logistics & Pan-India PIN ETA',
                      body: 'Calculates exact delivery dates from crafting lead time + Shiprocket courier transit across 24,000+ Indian PIN codes, with Consolidated vs Split Shipment.',
                    },
                    {
                      title: '10-Post Editorial Journal & Notifications',
                      body: '10 published craft & care guides, a header Notification Center for new product launches, email digest subscriptions, and IST automated Saturday offers.',
                    },
                  ].map((card) => (
                    <div
                      key={card.title}
                      className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5"
                    >
                      <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">{card.title}</p>
                      <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">{card.body}</p>
                    </div>
                  ))}
                </div>

                <div className="bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#DFCFC3] dark:border-[#3D312C] rounded-xl p-4 text-xs space-y-1">
                  <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    Included Architecture Decision Records (ADRs in <code className="font-mono">/docs/decisions/</code>)
                  </p>
                  <p className="text-[#786259] dark:text-[#C9B7AE]">
                    001 Next.js App Router · 002 PostgreSQL &amp; Drizzle ORM · 003 Supabase Auth
                    &amp; RBAC · 004 Upstash Redis Caching · 005 Shiprocket Logistics Integration ·
                    plus <code className="font-mono">/docs/system-design.md</code> and{' '}
                    <code className="font-mono">/README.md</code>.
                  </p>
                </div>
              </section>
            )}

            {/* 2. RBAC MATRIX */}
            {activeSection === 'rbac' && (
              <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      2. Multi-Role Access Control (Customer, Seller, Admin)
                    </h2>
                    <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">
                      Enforced at three independent layers: UI route guards, pure domain{' '}
                      <code className="font-mono">can(actor, action, resource)</code>, and deployed{' '}
                      <code className="font-mono">firestore.rules</code> (default-deny).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenWorkspace}
                    className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                  >
                    Test Roles in Workspace →
                  </button>
                </div>

                <div className="overflow-x-auto border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F4ECE4] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC]">
                      <tr>
                        <th className="p-3 font-semibold">Feature / Resource</th>
                        <th className="p-3 font-semibold">Customer</th>
                        <th className="p-3 font-semibold">Seller (Approved)</th>
                        <th className="p-3 font-semibold">Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8DDD3] dark:divide-[#3A2E29]">
                      {RBAC_MATRIX.map((row) => (
                        <tr key={row.capability} className="hover:bg-[#FAF5F0] dark:hover:bg-[#271F1C]">
                          <td className="p-3 font-medium text-[#4A3731] dark:text-[#F9F2EC]">
                            {row.capability}
                          </td>
                          <td className="p-3 text-[#786259] dark:text-[#C9B7AE]">{row.customer}</td>
                          <td className="p-3 text-[#786259] dark:text-[#C9B7AE]">{row.seller}</td>
                          <td className="p-3 font-semibold text-[#8B6D62] dark:text-[#D6B8AA]">
                            {row.admin}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-[#E6F2F8] dark:bg-[#1E2E39] border border-[#C2DFEE] dark:border-[#345063] rounded-xl p-4 text-xs space-y-1.5">
                  <p className="font-semibold text-[#4A3731] dark:text-[#E2F0F8]">
                    Privilege Escalation Defenses Verified by Automated Tests
                  </p>
                  <ul className="list-disc pl-5 space-y-1 text-[#5E4E47] dark:text-[#B9D2E0]">
                    <li>
                      Customers cannot assign themselves <code className="font-mono">SELLER</code> or{' '}
                      <code className="font-mono">ADMIN</code> on signup or profile update (blocked
                      by <code className="font-mono">affectedKeys().hasOnly(...)</code> in{' '}
                      <code className="font-mono">firestore.rules</code>).
                    </li>
                    <li>
                      Unapproved or unverified Sellers cannot publish products or edit other
                      sellers&apos; SKUs.
                    </li>
                    <li>
                      Admin access is permanently restricted to{' '}
                      <code className="font-mono">bapureradhika6@gmail.com</code> upon verified
                      Google sign-in; customers never see Seller Studio or Admin tools.
                    </li>
                  </ul>
                </div>
              </section>
            )}

            {/* 3. DATABASE RECOMMENDATIONS */}
            {activeSection === 'database' && (
              <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-6">
                <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  3. Database Recommendations: Supabase vs Firebase Firestore vs Cloud SQL
                </h2>
                <p className="text-sm text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                  Right now, this app runs live on <strong>Firebase Firestore</strong> (provisioned
                  with hardened security rules) so authentication, orders, seller SKUs, and bulk
                  quotes work out of the box. For scaling Maison de Petals into a high-volume Indian
                  production store, <strong>Supabase (PostgreSQL + Drizzle ORM + RLS)</strong> is
                  our top architectural recommendation.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="border-2 border-[#8B6D62] dark:border-[#D6B8AA] bg-[#F4ECE4]/60 dark:bg-[#2B221E] rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#8B6D62] dark:text-[#D6B8AA]">
                      Recommended for Production Scale
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      Supabase (PostgreSQL)
                    </h3>
                    <ul className="space-y-1.5 text-[#786259] dark:text-[#C9B7AE]">
                      <li>• True ACID transactions for stock locks &amp; Razorpay webhooks</li>
                      <li>• Relational joins for multi-seller split shipments &amp; GST bills</li>
                      <li>• Built-in Row-Level Security (RLS) + <code className="font-mono">pg_cron</code> for Saturday offers</li>
                      <li>• Generous free tier + standard SQL portability</li>
                    </ul>
                  </div>

                  <div className="border border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0] dark:bg-[#2B221E] rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Currently Active &amp; Live
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      Firebase Firestore
                    </h3>
                    <ul className="space-y-1.5 text-[#786259] dark:text-[#C9B7AE]">
                      <li>• Zero-config live real-time listeners (<code className="font-mono">onSnapshot</code>)</li>
                      <li>• Tight Google Auth integration + declarative <code className="font-mono">firestore.rules</code></li>
                      <li>• Best for rapid MVP launches, demos, and flexible JSON payloads</li>
                      <li>• Trade-off: No multi-table SQL joins or native GROUP BY analytics</li>
                    </ul>
                  </div>

                  <div className="border border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0] dark:bg-[#2B221E] rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#52829E] dark:text-[#9AC5DD]">
                      Best Complement / Enterprise Option
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      Cloud SQL / Neon + Upstash Redis
                    </h3>
                    <ul className="space-y-1.5 text-[#786259] dark:text-[#C9B7AE]">
                      <li>• <strong>Cloud SQL / Neon</strong>: Serverless PostgreSQL with Drizzle ORM &amp; Mumbai region low latency</li>
                      <li>• <strong>Upstash Redis</strong>: Ideal sidecar cache for 6-hour Shiprocket PIN-code ETAs &amp; OTP rate limits</li>
                      <li>• <strong>Cloudflare R2</strong>: Zero-egress private storage for customer photo uploads</li>
                    </ul>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    Ready-to-Run Supabase PostgreSQL Starter Schema
                  </p>
                  <pre className="bg-[#211A17] text-[#F5EAE2] text-[11px] font-mono p-4 rounded-xl overflow-x-auto leading-relaxed">
                    {SUPABASE_SQL_BLUEPRINT}
                  </pre>
                </div>
              </section>
            )}

            {/* 4. PAYMENTS & SECURITY */}
            {activeSection === 'payments' && (
              <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5">
                <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  4. Payment Gateway &amp; Security Controls
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5">
                    <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#8B6D62]" />
                      Automatic Live / Sandbox Switching
                    </p>
                    <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                      When <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                      <code className="font-mono">RAZORPAY_KEY_SECRET</code> are present in server
                      environment variables, <code className="font-mono">/api/payments/create-order</code>{' '}
                      calls Razorpay&apos;s live Orders API and opens official Razorpay Checkout
                      (GPay, PhonePe, Paytm, Cards, NetBanking, Wallets). Without keys, it runs a
                      safe server-tracked sandbox modal.
                    </p>
                  </div>
                  <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-1.5">
                    <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#8B6D62]" />
                      Tamper &amp; Replay Protection
                    </p>
                    <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                      The server recalculates every line-item price directly from the catalog (ignoring
                      client-sent amounts), verifies Razorpay HMAC-SHA256 signatures with constant-time
                      comparison, rejects replay attempts (<code className="font-mono">409 Conflict</code>),
                      and blocks Cash on Delivery on personalized items.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* 5. AUTOMATION & NOTIFICATIONS */}
            {activeSection === 'automation' && (
              <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    5. Automated Saturday Offers &amp; New-Product Email Alerts
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenOffers}
                    className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                  >
                    Open Saturday Offers Page →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-[#8B6D62]" />
                      Every Saturday (00:00–23:59 IST)
                    </p>
                    <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                      Powered by <code className="font-mono">evaluateSaturdayOffer()</code> and{' '}
                      <code className="font-mono">GET /api/offers/saturday</code>. Automatically
                      rotates 4 weekly artisan themes, applies promo code{' '}
                      <code className="font-mono">SAT15</code> (15% off orders ≥ ₹999, capped at
                      ₹500), and updates cart totals + server checkout verification automatically.
                    </p>
                  </div>

                  <div className="bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC] flex items-center gap-1.5">
                      <Bell className="w-4 h-4 text-[#8B6D62]" />
                      Header Notification Center &amp; Email Digests
                    </p>
                    <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                      Customers get instant bell alerts for new handmade arrivals and Saturday drops.
                      Subscribing via <code className="font-mono">POST /api/notifications/subscribe</code>{' '}
                      registers preferences for new products &amp; Saturday deals (ready to connect to
                      Resend, SendGrid, or Postmark via <code className="font-mono">EMAIL_WEBHOOK_URL</code>).
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* 6. PRE-ZIP CHECKLIST */}
            {activeSection === 'prezip' && (
              <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5">
                <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  6. Pre-Zip &amp; Download Submission Checklist
                </h2>
                <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
                  Before zipping this project to submit or share, run through these 6 essential steps
                  so your archive is lightweight (~15 MB instead of ~460 MB), clean, and leaks zero
                  API secrets:
                </p>

                <ul className="space-y-3 text-xs">
                  {[
                    {
                      title: '1. Remove / Exclude Heavy & Generated Folders (Saves ~456 MB)',
                      detail:
                        'Exclude node_modules/ (~429 MB), dist/ (~19 MB), .playwright-cli/ (~8.6 MB test captures), and .aistudio/ before zipping. Evaluators will run npm install and npm run build cleanly.',
                    },
                    {
                      title: '2. Verify Zero Secrets Are Inside the ZIP',
                      detail:
                        'Ensure no .env file, no razorpay_*.csv file, and no private key JSON exist in the folder. Keep only .env.example with placeholder values.',
                    },
                    {
                      title: '3. Rotate Any Exposed Test Keys (Best Practice)',
                      detail:
                        'If you previously shared Razorpay test keys in chat or screenshots, regenerate fresh Test/Live keys from your Razorpay Dashboard before production deployment.',
                    },
                    {
                      title: '4. Review firebase-applet-config.json & firestore.rules',
                      detail:
                        'firebase-applet-config.json holds public Firebase client identifiers (safe for browsers), while firestore.rules enforces server-side RBAC. Include both plus firebase-blueprint.json.',
                    },
                    {
                      title: '5. Run Build, Type-Check & Unit Tests One Final Time',
                      detail:
                        'Verify npm run lint (tsc --noEmit), npm run build, and npx tsx --test src/domain/*.test.ts all exit with code 0.',
                    },
                    {
                      title: '6. Include README.md & /docs/ Folder for Evaluators',
                      detail:
                        'Keep README.md, /docs/decisions/ (all 5 ADRs), /docs/system-design.md, and security_spec.md so reviewers can understand setup commands and architectural trade-offs immediately.',
                    },
                  ].map((item) => (
                    <li
                      key={item.title}
                      className="flex items-start gap-3 bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-4"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">{item.title}</p>
                        <p className="text-[#786259] dark:text-[#C9B7AE] mt-0.5 leading-relaxed">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
