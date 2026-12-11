import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  can,
  isStrictAdminEmail,
  MAX_SUB_ADMINS,
  PRIMARY_ADMIN_EMAIL,
  validateSubAdminAddition,
} from './commerce';
import { INITIAL_CATALOG } from './catalog';
import { BLOG_POSTS } from './blogs';
import { getRouteSeoMeta } from './seo';
import type { ActorContext, ProductCategory } from './types';

const CUSTOMER: ActorContext = {
  userId: 'uid-customer-1',
  email: 'customer@example.com',
  roles: ['CUSTOMER'],
  sellerApproved: false,
  emailVerified: true,
};

const UNAPPROVED_SELLER: ActorContext = {
  userId: 'uid-seller-pending',
  email: 'pending-seller@example.com',
  roles: ['CUSTOMER', 'SELLER'],
  sellerApproved: false,
  emailVerified: true,
};

const APPROVED_SELLER: ActorContext = {
  userId: 'uid-seller-jaipur',
  email: 'jaipur-studio@example.com',
  roles: ['CUSTOMER', 'SELLER'],
  sellerApproved: true,
  emailVerified: true,
};

const UNVERIFIED_SELLER: ActorContext = {
  userId: 'uid-seller-unverified',
  email: 'unverified@example.com',
  roles: ['CUSTOMER', 'SELLER'],
  sellerApproved: true,
  emailVerified: false,
};

const ADMIN: ActorContext = {
  userId: 'uid-admin-primary',
  email: PRIMARY_ADMIN_EMAIL,
  roles: ['CUSTOMER', 'SELLER', 'ADMIN'],
  sellerApproved: true,
  emailVerified: true,
};

const SPOOFED_ADMIN: ActorContext = {
  userId: 'uid-spoofed-admin',
  email: 'roshanrdrheal@gmail.com',
  roles: ['CUSTOMER', 'SELLER', 'ADMIN'],
  sellerApproved: true,
  emailVerified: true,
};

test('RBAC Matrix — Customer permissions are strictly scoped to own orders only', () => {
  assert.equal(can(CUSTOMER, 'order:read', { customerId: CUSTOMER.userId }), true);
  assert.equal(can(CUSTOMER, 'order:read', { customerId: 'uid-other-buyer' }), false);
  assert.equal(can(CUSTOMER, 'order:update_status', { customerId: CUSTOMER.userId }), false);
  assert.equal(can(CUSTOMER, 'product:manage', { sellerId: CUSTOMER.userId }), false);
  assert.equal(can(CUSTOMER, 'admin:policy'), false);
  assert.equal(can(CUSTOMER, 'admin:approve_seller'), false);
  assert.equal(can(CUSTOMER, 'admin:crud'), false);
});

test('RBAC Matrix — Seller permissions enforce approval, email verification, and cross-seller isolation', () => {
  // Pending (unapproved) seller CANNOT manage products or fulfill orders
  assert.equal(can(UNAPPROVED_SELLER, 'product:manage', { sellerId: UNAPPROVED_SELLER.userId }), false);
  assert.equal(can(UNAPPROVED_SELLER, 'order:update_status', { sellerIds: [UNAPPROVED_SELLER.userId] }), false);

  // Unverified email seller CANNOT manage products even if sellerApproved is true
  assert.equal(can(UNVERIFIED_SELLER, 'product:manage', { sellerId: UNVERIFIED_SELLER.userId }), false);

  // Approved + verified seller can manage ONLY their own products & assigned orders
  assert.equal(can(APPROVED_SELLER, 'product:manage', { sellerId: APPROVED_SELLER.userId }), true);
  assert.equal(can(APPROVED_SELLER, 'product:manage', { sellerId: 'uid-seller-kochi' }), false);
  assert.equal(can(APPROVED_SELLER, 'order:read', { sellerIds: [APPROVED_SELLER.userId] }), true);
  assert.equal(can(APPROVED_SELLER, 'order:read', { sellerIds: ['uid-seller-kochi'] }), false);
  assert.equal(can(APPROVED_SELLER, 'order:update_status', { sellerIds: [APPROVED_SELLER.userId] }), true);
  assert.equal(can(APPROVED_SELLER, 'order:update_status', { sellerIds: ['uid-seller-kochi'] }), false);

  // Approved seller can still read their own personal customer orders, but NEVER access admin tools
  assert.equal(can(APPROVED_SELLER, 'order:read', { customerId: APPROVED_SELLER.userId }), true);
  assert.equal(can(APPROVED_SELLER, 'admin:policy'), false);
  assert.equal(can(APPROVED_SELLER, 'admin:approve_seller'), false);
  assert.equal(can(APPROVED_SELLER, 'admin:crud'), false);
});

test('RBAC Matrix — Single-email Admin lock grants full CRUD ONLY to bapureradhika6@gmail.com', () => {
  assert.equal(isStrictAdminEmail('bapureradhika6@gmail.com'), true);
  assert.equal(isStrictAdminEmail('BAPURERADHIKA6@GMAIL.COM'), true);
  assert.equal(isStrictAdminEmail('roshanrdrheal@gmail.com'), false);
  assert.equal(isStrictAdminEmail('other@gmail.com'), false);
  assert.equal(isStrictAdminEmail(null), false);

  // Primary admin has full governance, CRUD, and Sub-Admin management
  assert.equal(can(ADMIN, 'order:read', { customerId: 'uid-anyone' }), true);
  assert.equal(can(ADMIN, 'order:update_status', { sellerIds: ['uid-any-seller'] }), true);
  assert.equal(can(ADMIN, 'product:manage', { sellerId: 'uid-any-seller' }), true);
  assert.equal(can(ADMIN, 'admin:policy'), true);
  assert.equal(can(ADMIN, 'admin:approve_seller'), true);
  assert.equal(can(ADMIN, 'admin:crud'), true);
  assert.equal(can(ADMIN, 'admin:manage_sub_admins'), true);

  // Any other email is strictly denied admin actions even if ADMIN role is present on the actor
  assert.equal(can(SPOOFED_ADMIN, 'admin:policy'), false);
  assert.equal(can(SPOOFED_ADMIN, 'admin:approve_seller'), false);
  assert.equal(can(SPOOFED_ADMIN, 'admin:crud'), false);
  assert.equal(can(SPOOFED_ADMIN, 'admin:manage_sub_admins'), false);
});

test('RBAC Matrix — Up to 10 Google-authenticated Sub-Admins get store CRUD but cannot manage Sub-Admins or use non-Google login', () => {
  const activeEmails = ['ops.lead@gmail.com', 'catalog.mgr@gmail.com'];

  const googleSubAdmin: ActorContext = {
    userId: 'uid-sub-1',
    email: 'ops.lead@gmail.com',
    roles: ['CUSTOMER', 'SELLER', 'ADMIN'],
    sellerApproved: true,
    emailVerified: true,
    authProvider: 'google',
    activeSubAdminEmails: activeEmails,
  };

  const passwordSubAdmin: ActorContext = {
    ...googleSubAdmin,
    authProvider: 'credentials',
  };

  const githubSubAdmin: ActorContext = {
    ...googleSubAdmin,
    authProvider: 'github',
  };

  const pausedSubAdmin: ActorContext = {
    ...googleSubAdmin,
    email: 'paused.member@gmail.com',
  };

  const unverifiedSubAdmin: ActorContext = {
    ...googleSubAdmin,
    emailVerified: false,
  };

  // Verified Google Sub-Admin gets full store CRUD, orders, policy, seller approval
  assert.equal(can(googleSubAdmin, 'admin:crud'), true);
  assert.equal(can(googleSubAdmin, 'admin:policy'), true);
  assert.equal(can(googleSubAdmin, 'admin:approve_seller'), true);
  assert.equal(can(googleSubAdmin, 'order:read', { customerId: 'uid-any' }), true);
  assert.equal(can(googleSubAdmin, 'product:manage', { sellerId: 'uid-any' }), true);
  // Sub-Admin CANNOT manage the Sub-Admin roster
  assert.equal(can(googleSubAdmin, 'admin:manage_sub_admins'), false);

  // Non-Google login (Password / GitHub / OTP), paused, or unverified Sub-Admins are strictly denied
  assert.equal(can(passwordSubAdmin, 'admin:crud'), false);
  assert.equal(can(githubSubAdmin, 'admin:crud'), false);
  assert.equal(can(pausedSubAdmin, 'admin:crud'), false);
  assert.equal(can(unverifiedSubAdmin, 'admin:crud'), false);
});

test('Sub-Admin roster enforces email validation, deduplication, primary-admin exclusion, and strict 10-person cap', () => {
  assert.equal(MAX_SUB_ADMINS, 10);

  // Reject primary admin email
  const primaryRes = validateSubAdminAddition(
    { email: 'BapureRadhika6@gmail.com', displayName: 'Radhika' },
    []
  );
  assert.equal(primaryRes.ok, false);

  // Reject invalid email and short display name
  assert.equal(
    validateSubAdminAddition({ email: 'not-an-email', displayName: 'Aarav' }, []).ok,
    false
  );
  assert.equal(
    validateSubAdminAddition({ email: 'valid@gmail.com', displayName: 'A' }, []).ok,
    false
  );

  // Fill all 10 slots cleanly, rejecting duplicates and rejecting the 11th addition
  const roster: Array<{ email: string }> = [];
  for (let i = 1; i <= 10; i++) {
    const res = validateSubAdminAddition(
      {
        email: `SubAdmin${i}@Gmail.com`,
        displayName: `Team Member ${i}`,
        roleLabel: 'Operations Lead',
      },
      roster
    );
    assert.equal(res.ok, true, `Slot ${i} should succeed`);
    if (res.ok) {
      assert.equal(res.record.email, `subadmin${i}@gmail.com`);
      assert.equal(res.record.active, true);
      assert.equal(res.record.addedBy, PRIMARY_ADMIN_EMAIL);
      roster.push({ email: res.record.email });
    }
  }

  // Duplicate check
  const dupRes = validateSubAdminAddition(
    { email: 'subadmin1@gmail.com', displayName: 'Duplicate' },
    roster.slice(0, 5)
  );
  assert.equal(dupRes.ok, false);

  // 11th member strictly rejected
  const eleventhRes = validateSubAdminAddition(
    { email: 'subadmin11@gmail.com', displayName: 'Eleventh Member' },
    roster
  );
  assert.equal(eleventhRes.ok, false);
});

test('Firestore Security Rules enforce default-deny, Primary Admin + 10 Google Sub-Admins, Admin CRUD, and COD protection', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Pillar 1: Global default deny
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  // Primary Admin + Google-only Sub-Admin helpers
  assert.match(
    rules,
    /function isPrimaryAdmin\(\)\s*\{\s*return isVerified\(\) && request\.auth\.token\.email == 'bapureradhika6@gmail\.com';\s*\}/
  );
  assert.match(rules, /request\.auth\.token\.firebase\.sign_in_provider == 'google\.com'/);
  assert.match(rules, /function isSubAdmin\(\)/);
  assert.match(rules, /function isAdmin\(\)\s*\{\s*return isPrimaryAdmin\(\) \|\| isSubAdmin\(\);\s*\}/);
  assert.doesNotMatch(rules, /roshanrdrheal@gmail\.com/);
  assert.match(rules, /function isApprovedSeller\(\)/);
  // Strict 10 Sub-Admin cap & private adminTeam registry
  assert.match(rules, /match \/adminTeam\/\{docId\}/);
  assert.match(rules, /data\.maxSubAdmins is number && data\.maxSubAdmins == 10/);
  assert.match(rules, /data\.activeEmails\.size\(\) <= 10/);
  assert.match(rules, /data\.members\.size\(\) <= 10/);
  // Prevent granting ADMIN role to other users & protect Primary Admin from deletion
  assert.match(rules, /!\('ADMIN' in incoming\(\)\.roles\)/);
  assert.match(rules, /existing\(\)\.email != 'bapureradhika6@gmail\.com'/);
  // Customer cannot self-escalate roles on create or update
  assert.match(rules, /incoming\(\)\.roles\.hasOnly\(\['CUSTOMER'\]\) && incoming\(\)\.sellerApproved == false/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['displayName', 'sellerStudioName', 'pickupPincode', 'updatedAt'\]\)/);
  // Admin CRUD deletes protected by isAdmin() and isValidId()
  assert.match(rules, /allow delete: if isAdmin\(\) && isValidId\(productId\);/);
  assert.match(rules, /allow delete: if isAdmin\(\) && isValidId\(orderId\);/);
  assert.match(rules, /allow delete: if isAdmin\(\) && isValidId\(quoteId\);/);
  // COD blocked on customizable orders at the database rule layer
  assert.match(rules, /\(!data\.hasCustomizableItems \|\| \(data\.codEligible == false && data\.paymentMethod != 'COD'\)\)/);
  // Store policy writable only by Admin
  assert.match(rules, /match \/storeConfig\/\{configId\}[\s\S]*allow create, update: if isAdmin\(\)/);
});

test('Pre-production SEO, GEO, AEO, LLM discovery, and security disclosure assets exist and are valid', () => {
  const root = process.cwd();
  const requiredFiles = [
    'public/llms.txt',
    'public/llms-full.txt',
    'public/robots.txt',
    'public/sitemap.xml',
    'public/.well-known/security.txt',
    'public/manifest.webmanifest',
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.resolve(root, rel)), `Missing pre-production file: ${rel}`);
  }

  const indexHtml = fs.readFileSync(path.resolve(root, 'index.html'), 'utf8');
  assert.match(indexHtml, /"@type":\s*"OnlineStore"/);
  assert.match(indexHtml, /"@type":\s*"FAQPage"/);
  assert.match(indexHtml, /rel="alternate" type="text\/plain" href="\.\/llms\.txt"/);
  assert.match(indexHtml, /property="og:title"/);
  assert.match(indexHtml, /name="twitter:card"/);

  const robots = fs.readFileSync(path.resolve(root, 'public/robots.txt'), 'utf8');
  assert.match(robots, /OAI-SearchBot/);
  assert.match(robots, /PerplexityBot/);
  assert.match(robots, /Disallow:\s*\/api\//);

  const secTxt = fs.readFileSync(path.resolve(root, 'public/.well-known/security.txt'), 'utf8');
  assert.match(secTxt, /Contact:\s*mailto:bapureradhika6@gmail\.com/);

  const homeSeo = getRouteSeoMeta('boutique');
  assert.ok(homeSeo.title.length >= 30 && homeSeo.title.length <= 65);
  assert.ok(homeSeo.description.length >= 115 && homeSeo.description.length <= 165);
  const securitySeo = getRouteSeoMeta('legal', 'security');
  assert.match(securitySeo.title, /Security Policy/);
});

test('Catalog has 20 active products across all 5 categories with 100% unique photos, and Blog has 10 unique shoppable posts', () => {
  assert.equal(INITIAL_CATALOG.length, 20);
  const categories: ProductCategory[] = [
    'Bouquets',
    'Crochet',
    'Ceramics & Candles',
    'Hampers',
    'Keepsakes',
  ];
  for (const cat of categories) {
    const count = INITIAL_CATALOG.filter((p) => p.category === cat).length;
    assert.ok(count >= 3, `Expected at least 3 products in ${cat}, found ${count}`);
  }

  // Strict UI/UX invariant: ZERO duplicate primary product images across the entire catalog
  const uniqueProductImages = new Set(INITIAL_CATALOG.map((p) => p.imageUrl));
  assert.equal(
    uniqueProductImages.size,
    INITIAL_CATALOG.length,
    'Every product in INITIAL_CATALOG must have a unique primary photograph'
  );

  // Blog integrity: 10 unique posts, 10 unique cover photos, and 100% valid relatedProductSlug links
  assert.equal(BLOG_POSTS.length, 10, 'Expected exactly 10 published blog posts');
  const uniqueSlugs = new Set(BLOG_POSTS.map((b) => b.slug));
  assert.equal(uniqueSlugs.size, 10, 'All 10 blog slugs must be unique');

  const uniqueBlogCovers = new Set(BLOG_POSTS.map((b) => b.coverImage));
  assert.equal(uniqueBlogCovers.size, 10, 'All 10 blog cover images must be unique');

  const catalogSlugs = new Set(INITIAL_CATALOG.map((p) => p.slug));
  for (const post of BLOG_POSTS) {
    assert.ok(
      catalogSlugs.has(post.relatedProductSlug),
      `Blog post ${post.id} links to missing product slug: ${post.relatedProductSlug}`
    );
  }
});
