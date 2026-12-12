import type { LegalTab } from '../components/LegalPoliciesPage';

export type SeoRouteKey =
  | 'boutique'
  | 'studio'
  | 'offer'
  | 'blog'
  | 'docs'
  | 'corporate'
  | 'maps'
  | 'workspace'
  | 'checkout'
  | 'demo-pay'
  | 'legal';

export interface RouteSeoMeta {
  title: string;
  description: string;
  robots: string;
  canonicalHash: string;
}

const LEGAL_SEO: Record<LegalTab, RouteSeoMeta> = {
  security: {
    title: 'Security Policy — Maison de Petals',
    description:
      'Learn how Maison de Petals secures customer accounts, Razorpay UPI payments, private gift photo uploads, and responsible vulnerability disclosure.',
    robots: 'index, follow',
    canonicalHash: '#legal/security',
  },
  terms: {
    title: 'Terms & Conditions — Maison de Petals',
    description:
      'Read Maison de Petals terms of service covering handcrafted Indian gifts, custom 3D gift boxes, hybrid UPI deposits, and artisan policies.',
    robots: 'index, follow',
    canonicalHash: '#legal/terms',
  },
  privacy: {
    title: 'Privacy Policy (DPDPA) — Maison de Petals',
    description:
      'Review our DPDPA 2023 compliant privacy policy detailing how order data, PIN codes, and private photo prints are protected and erased on request.',
    robots: 'index, follow',
    canonicalHash: '#legal/privacy',
  },
  shipping: {
    title: 'Shipping & Refund Policy — Maison de Petals',
    description:
      'Pan-India dispatch timelines for Ready-to-Ship and Made-to-Order handmade gifts, free shipping above ₹1,499, cancellations, and damage replacements.',
    robots: 'index, follow',
    canonicalHash: '#legal/shipping',
  },
  cookies: {
    title: 'Cookie & Storage Policy — Maison de Petals',
    description:
      'Transparent list of strictly essential browser storage keys used by Maison de Petals for cart persistence, theme preference, and secure sign-in.',
    robots: 'index, follow',
    canonicalHash: '#legal/cookies',
  },
};

export function getRouteSeoMeta(route: SeoRouteKey, legalTab: LegalTab = 'security'): RouteSeoMeta {
  switch (route) {
    case 'boutique':
      return {
        title: 'Maison de Petals — Handcrafted Indian Gifts & 3D Gift Boxes',
        description:
          'Shop handcrafted Indian bouquets, crochet charms, stoneware mugs, and custom 3D gift boxes from 5 artisan studios with pan-India delivery and UPI checkout.',
        robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
        canonicalHash: '',
      };
    case 'studio':
      return {
        title: '3D Gift Box Studio — Build Custom Hampers | Maison de Petals',
        description:
          'Design your own custom Indian gift box in real-time 3D. Pick pastel box styles, ribbons, handmade keepsakes, and personalized notes with live pricing.',
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
        canonicalHash: '#studio',
      };
    case 'offer':
      return {
        title: 'Saturday 15% OFF Handmade Gift Offers — Maison de Petals',
        description:
          'Unlock automatic Saturday 15% OFF curated satin rose bouquets and handmade Indian gift sets with free pan-India shipping above ₹1,499.',
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
        canonicalHash: '#offer',
      };
    case 'blog':
      return {
        title: 'Artisan Journal & Indian Gifting Guides — Maison de Petals',
        description:
          'Read 10 shoppable stories from our Indian craft studios covering everlasting satin blooms, crochet care, ceramic glazes, and wedding return hampers.',
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
        canonicalHash: '#blog',
      };
    case 'corporate':
      return {
        title: 'Bulk Wedding & Corporate Gift Hampers — Maison de Petals',
        description:
          'Order custom handcrafted corporate hampers and Indian wedding return gifts with GST billing, logo ribbons, and multi-PIN pan-India dispatch.',
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
        canonicalHash: '#corporate',
      };
    case 'maps':
      return {
        title: '5 Indian Artisan Studios Map — Maison de Petals',
        description:
          'Explore our 5 verified Indian handicraft studios in Jaipur, Kochi, Bengaluru, Udaipur, and Pune powering Maison de Petals handmade collections.',
        robots: 'index, follow',
        canonicalHash: '#maps',
      };
    case 'docs':
      return {
        title: 'Architecture & Technical Docs — Maison de Petals',
        description:
          'Technical documentation covering Maison de Petals RBAC security, Firestore rules, Razorpay UPI integration, and pan-India logistics architecture.',
        robots: 'noindex, follow',
        canonicalHash: '#docs',
      };
    case 'workspace':
      return {
        title: 'My Orders & Account — Maison de Petals',
        description:
          'Track your Maison de Petals handcrafted orders, manage artisan seller studio listings, and access verified account settings.',
        robots: 'noindex, nofollow',
        canonicalHash: '#workspace',
      };
    case 'checkout':
      return {
        title: 'Secure Checkout & Payment — Maison de Petals',
        description:
          'Complete your handcrafted Indian gift order with doorstep map pinning, UPI QR, RBI-tokenized cards, NetBanking, EMI, and instant GST PDF invoices.',
        robots: 'noindex, nofollow',
        canonicalHash: '#checkout',
      };
    case 'demo-pay':
      return {
        title: 'Demo QR Payment Approval — Maison de Petals',
        description:
          'Interactive test-mode QR payment approval preview for Maison de Petals. No real money is charged.',
        robots: 'noindex, nofollow',
        canonicalHash: '#demo-pay',
      };
    case 'legal':
      return LEGAL_SEO[legalTab];
  }
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

/**
 * Updates document title, OpenGraph/Twitter meta tags, robots directive,
 * and canonical URL dynamically for SPA route navigation.
 */
export function applyRouteSeo(route: SeoRouteKey, legalTab: LegalTab = 'security'): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const meta = getRouteSeoMeta(route, legalTab);
  document.title = meta.title;

  upsertMetaTag('name', 'description', meta.description);
  upsertMetaTag('name', 'robots', meta.robots);
  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);

  const canonicalUrl = `${window.location.origin}${window.location.pathname}${meta.canonicalHash}`;
  upsertMetaTag('property', 'og:url', canonicalUrl);

  let canonicalLink = document.querySelector('link[rel="canonical"]');
  if (!canonicalLink) {
    canonicalLink = document.createElement('link');
    canonicalLink.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.setAttribute('href', canonicalUrl);
}
