import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { can, isStrictAdminEmail, PRIMARY_ADMIN_EMAIL } from './commerce';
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

  // Primary admin has full governance and CRUD
  assert.equal(can(ADMIN, 'order:read', { customerId: 'uid-anyone' }), true);
  assert.equal(can(ADMIN, 'order:update_status', { sellerIds: ['uid-any-seller'] }), true);
  assert.equal(can(ADMIN, 'product:manage', { sellerId: 'uid-any-seller' }), true);
  assert.equal(can(ADMIN, 'admin:policy'), true);
  assert.equal(can(ADMIN, 'admin:approve_seller'), true);
  assert.equal(can(ADMIN, 'admin:crud'), true);

  // Any other email is strictly denied admin actions even if ADMIN role is present on the actor
  assert.equal(can(SPOOFED_ADMIN, 'admin:policy'), false);
  assert.equal(can(SPOOFED_ADMIN, 'admin:approve_seller'), false);
  assert.equal(can(SPOOFED_ADMIN, 'admin:crud'), false);
});

test('Firestore Security Rules enforce default-deny, single-email admin lock, Admin CRUD, and COD protection', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Pillar 1: Global default deny
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  // Strict single-email Admin lock
  assert.match(
    rules,
    /function isAdmin\(\)\s*\{\s*return isVerified\(\) && request\.auth\.token\.email == 'bapureradhika6@gmail\.com';\s*\}/
  );
  assert.doesNotMatch(rules, /roshanrdrheal@gmail\.com/);
  assert.match(rules, /function isApprovedSeller\(\)/);
  // Prevent granting ADMIN role to other users
  assert.match(rules, /!\('ADMIN' in incoming\(\)\.roles\)/);
  // Customer cannot self-escalate roles on create or update
  assert.match(rules, /incoming\(\)\.roles\.hasOnly\(\['CUSTOMER'\]\) && incoming\(\)\.sellerApproved == false/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['displayName', 'sellerStudioName', 'pickupPincode', 'updatedAt'\]\)/);
  // Admin CRUD deletes protected by isAdmin() and isValidId()
  assert.match(rules, /allow delete: if isAdmin\(\) && isValidId\(userId\) && userId != request\.auth\.uid;/);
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
