import {
  IMG_ANNIVERSARY_FRAME,
  IMG_BIRTHDAY_HAMPER,
  IMG_BRIDAL_BOUQUET,
  IMG_CERAMIC_TEACUP,
  IMG_CROCHET_BOOKMARK,
  IMG_CROCHET_TULIP,
  IMG_FESTIVE_HAMPER,
  IMG_PRESSED_FRAME,
  IMG_SATIN_BOUQUET,
  IMG_WEDDING_SHAGUN_BOX,
} from './catalog';

export type BlogCategory =
  | 'Artisan Stories'
  | 'Gift Guide'
  | 'Care & Keepsakes'
  | 'Delivery & Tips'
  | 'Weddings & Events';

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: BlogCategory;
  author: string;
  authorStudio: string;
  publishedDate: string;
  readTimeMin: number;
  coverImage: string;
  coverAlt: string;
  relatedProductSlug: string;
  relatedProductLabel: string;
  tags: string[];
  sections: Array<{
    heading: string;
    body: string;
  }>;
}

export const BLOG_CATEGORIES: Array<'All' | BlogCategory> = [
  'All',
  'Artisan Stories',
  'Gift Guide',
  'Care & Keepsakes',
  'Delivery & Tips',
  'Weddings & Events',
];

export const BLOG_POSTS: BlogPost[] = [
  {
    id: 'blog-01',
    slug: 'why-silk-satin-roses-outlast-fresh-flowers-indian-summers',
    title: 'Why Everlasting Silk Satin Roses Outlast Fresh Bouquets in Indian Summers',
    excerpt:
      'Fresh roses droop within 48 hours of warm Indian courier transit. Here is how hand-folded double-face satin blooms stay crisp on a bedside table for years.',
    category: 'Gift Guide',
    author: 'Nandini Shekhawat',
    authorStudio: 'Jaipur Silk & Petal Atelier · Jaipur',
    publishedDate: '26 Nov 2026',
    readTimeMin: 4,
    coverImage: IMG_SATIN_BOUQUET,
    coverAlt: 'Lavender and blush silk satin rose bouquet wrapped in pearl matte paper',
    relatedProductSlug: 'satin-rose-bouquet',
    relatedProductLabel: 'Everlasting Satin Rose Bouquet',
    tags: ['Flowers & Bouquets', 'Jaipur Craft', 'Birthday Gifts'],
    sections: [
      {
        heading: 'The 48-hour problem with cut flowers in India',
        body: 'Whether you are sending a birthday surprise from Bengaluru to Pune or shipping an anniversary bouquet to Delhi, real cut roses lose hydration quickly in warm temperatures. By the time a courier rings the doorbell, outer petals often bruise or brown.',
      },
      {
        heading: 'Hand-folded double-face satin petals on every stem',
        body: 'In our Jaipur studio, every everlasting rose is cut from matte double-face satin ribbon, carefully sealed along the edges so it never frays, and rolled petal by petal around a floral-taped stem. Each bloom catches morning window light softly without looking plastic.',
      },
      {
        heading: 'Simple care for years of display',
        body: 'Keep your satin bouquet away from direct damp bathrooms and give the petals a gentle brushing with a soft dry brush once a month. Because no water is needed, you can place it in any dry ceramic vase or keepsake box.',
      },
    ],
  },
  {
    id: 'blog-02',
    slug: 'inside-jaipur-ribbon-folding-studios',
    title: 'Inside Jaipur’s Ribbon-Folding Studios: How Celebration Bouquets Are Crafted',
    excerpt:
      'Step inside sunlit Jaipur courtyard tables where small batches of ivory, champagne, and lavender silk roses are shaped, wired with eucalyptus, and wrapped to order.',
    category: 'Artisan Stories',
    author: 'Sunita Bhati',
    authorStudio: 'Jaipur Silk & Petal Atelier · Jaipur',
    publishedDate: '22 Nov 2026',
    readTimeMin: 5,
    coverImage: IMG_BRIDAL_BOUQUET,
    coverAlt: 'Grand celebration bouquet of ivory and lavender satin roses with silver eucalyptus in handmade cotton paper',
    relatedProductSlug: 'heirloom-lavender-bridal-bouquet',
    relatedProductLabel: 'Heirloom Lavender & Eucalyptus Celebration Bunch',
    tags: ['Artisans', 'Behind the Craft', 'Celebration Bouquets'],
    sections: [
      {
        heading: 'Made fresh to your ribbon choice, never factory-stamped',
        body: 'Unlike warehouse flowers imported in bulk cartons, every Maison de Petals bouquet begins only after your order arrives. Artisans cut pastel satin strips to exact lengths, matching your selected ribbon color and personal card note.',
      },
      {
        heading: 'Why 4 to 5 days of crafting makes all the difference',
        body: 'Shaping balanced rose curls and pairing them with preserved silver eucalyptus takes patient hand tension and overnight resting so every stem holds its natural silhouette before final cotton-paper wrapping.',
      },
      {
        heading: 'Transparent maker provenance on every gift',
        body: 'Each product page on Maison de Petals lists the studio name, city, and founding year so you always know whose hands folded and packed your gift.',
      },
    ],
  },
  {
    id: 'blog-03',
    slug: 'pack-6-point-3d-gift-box-without-squishing',
    title: 'How to Pack a 6-Point 3D Gift Box Without Squishing Ceramic Mugs or Candles',
    excerpt:
      'How our 3D Gift Box Studio volume budget works—and the best 3-item combinations that fit snugly inside one rigid keepsake box.',
    category: 'Gift Guide',
    author: 'Vikramaditya Joshi',
    authorStudio: 'Maison de Petals Packaging Studio · Bengaluru',
    publishedDate: '18 Nov 2026',
    readTimeMin: 4,
    coverImage: IMG_FESTIVE_HAMPER,
    coverAlt: 'Curated blush-lavender gift box with hammered brass candle and spiced chai tin',
    relatedProductSlug: 'amber-candle-masala-chai-gift-box',
    relatedProductLabel: 'Amber Brass Candle & Masala Chai Gift Box',
    tags: ['3D Gift Box', 'Hampers', 'Packaging'],
    sections: [
      {
        heading: 'Understanding the 6-point box budget',
        body: 'Every box-eligible gift carries a simple space size: small charms take 1 point, stoneware mugs or brass photo frames take 2 points, and large satin bouquets take 3 points. Staying within 6 points leaves ample room for honeycomb cushioning.',
      },
      {
        heading: 'Three winning 6-point gift box pairings',
        body: 'For a cozy birthday box: 1 Everlasting Rose Bouquet (3 pts) + 1 Speckled Lavender Mug (2 pts) + 1 Crochet Daisy Keychain (1 pt). For a serene housewarming box: 1 Lavender Soy Candle (1 pt) + 1 Pressed Glass Frame (2 pts) + 1 Ceramic Chai Duo (2 pts) + 1 Wax Sachet (1 pt).',
      },
      {
        heading: 'Preview box shape, lid art, and message in 3D',
        body: 'Before checkout, open the Gift Box 3D studio to switch between Classic, Square, Round Hatbox, Heart, and Tall Hamper silhouettes—and add your own custom lid title and subtitle.',
      },
    ],
  },
  {
    id: 'blog-04',
    slug: 'sending-personalized-photo-gifts-safely-across-india',
    title: 'Sending Personalized Photo Gifts Safely Across 24,000+ Indian PIN Codes',
    excerpt:
      'From checking exact air delivery dates before checkout to knowing how your uploaded family photographs stay completely private.',
    category: 'Delivery & Tips',
    author: 'Ananya Deshmukh',
    authorStudio: 'Maison de Petals Care & Logistics Team',
    publishedDate: '14 Nov 2026',
    readTimeMin: 4,
    coverImage: IMG_BIRTHDAY_HAMPER,
    coverAlt: 'Bespoke photo birthday hamper with brass frame and handwritten card',
    relatedProductSlug: 'custom-birthday-hamper',
    relatedProductLabel: 'Bespoke Photo Birthday Hamper',
    tags: ['Delivery ETA', 'Photo Privacy', 'Pan-India Shipping'],
    sections: [
      {
        heading: 'Check your 6-digit PIN code before paying',
        body: 'Every product modal and bag drawer includes an instant Indian PIN-code checker. We combine exact studio crafting time (1 day for ready pieces, 3–5 days for custom work) with live air courier transit so you see a real arrival date.',
      },
      {
        heading: 'One box together vs Split Shipment for mixed bags',
        body: 'Ordering a ready-made ceramic mug alongside a personalized photo frame? Choose Send All Together (one eco-friendly parcel, free over ₹1,499) or Split Shipment to receive the ready item first while artisans finish your frame.',
      },
      {
        heading: 'Private photo printing for your eyes only',
        body: 'Uploaded family photos are verified as genuine image files, cleared of personal device location metadata, and printed strictly for your order.',
      },
    ],
  },
  {
    id: 'blog-05',
    slug: 'why-custom-handmade-gifts-use-30-70-hybrid-upi',
    title: 'Why Custom Handmade Gifts Offer 30% UPI + 70% Cash on Delivery Instead of Full COD',
    excerpt:
      'A clear look at how prepaid UPI and 30/70 split payments keep handmade gifting flexible for shoppers while protecting small Indian artisan studios.',
    category: 'Delivery & Tips',
    author: 'Nikhil Rao',
    authorStudio: 'Maison de Petals Operations · Bengaluru',
    publishedDate: '10 Nov 2026',
    readTimeMin: 3,
    coverImage: IMG_ANNIVERSARY_FRAME,
    coverAlt: 'Brushed antique brass tabletop portrait frame on marble table with wax-sealed envelope',
    relatedProductSlug: 'heirloom-anniversary-couple-frame',
    relatedProductLabel: 'Heirloom Couple Anniversary Photo Frame',
    tags: ['Payments', 'UPI & Razorpay', 'Artisan Support'],
    sections: [
      {
        heading: 'What happens when a personalized parcel returns undelivered',
        body: 'If a ready-made ceramic mug returns at the doorstep, it can be inspected and sent to another family. But a keychain engraved with a personal name or a custom-framed portrait cannot be resold—causing a complete loss for the studio.',
      },
      {
        heading: 'How 30% UPI + 70% Cash at Door builds trust both ways',
        body: 'For personalized gifts and hampers above ₹1,500, you do not have to pay 100% upfront if you prefer paying at delivery. Pay 30% securely via Google Pay, PhonePe, Paytm, or Card via Razorpay, and settle the remaining 70% in cash when your parcel arrives.',
      },
      {
        heading: 'Full Cash on Delivery remains available on Ready-to-Ship items',
        body: 'Every non-customized ready-made mug, soy candle, dried lavender posy, and sunflower keychain supports 100% Cash on Delivery across serviceable Indian PIN codes.',
      },
    ],
  },
  {
    id: 'blog-06',
    slug: 'kochi-cotton-crochet-guild-daisy-and-tulip-charms',
    title: 'Kochi’s Cotton Crochet Guild: Turning Combed Yarn into Everyday Tulip Charms',
    excerpt:
      'Meet the women-led coastal collective stitching soft, washable cotton flower keychains and plush lilac tulip bag charms.',
    category: 'Artisan Stories',
    author: 'Reshma Varghese',
    authorStudio: 'Kochi Cotton Craft Guild · Kochi',
    publishedDate: '06 Nov 2026',
    readTimeMin: 4,
    coverImage: IMG_CROCHET_TULIP,
    coverAlt: 'Lilac hand-crocheted tulip bag charm with sage leaf and brass clasp',
    relatedProductSlug: 'lilac-crochet-tulip-bag-charm',
    relatedProductLabel: 'Lilac Crochet Tulip Bag Charm',
    tags: ['Crochet & Charms', 'Kochi', 'Women Artisans'],
    sections: [
      {
        heading: 'Soft 4-ply combed Indian cotton over synthetic acrylic',
        body: 'Many mass-market keychains use scratchy acrylic yarn that pills within weeks inside a backpack. Our Kochi guild works exclusively with breathable 4-ply combed cotton dyed in gentle lilac, butter-yellow, and sage tones.',
      },
      {
        heading: 'Distinct wooden name tags inside the same bag',
        body: 'You can add two identical crochet charms to your bag with completely different engraved names—our cart keeps each customization separate so every gift arrives with the right wooden tag.',
      },
      {
        heading: 'Easy hand-wash care',
        body: 'If your bag charm picks up travel dust, dip only the cotton petals in mild soapy water, press gently inside a clean towel, and air-dry flat away from harsh midday sunlight.',
      },
    ],
  },
  {
    id: 'blog-07',
    slug: '5-thoughtful-handmade-gifts-under-1200',
    title: 'Thoughtful Handmade Gifts Under ₹1,200 for Readers, Teachers, and Best Friends',
    excerpt:
      'Tactile, boutique-wrapped handmade pieces—from cotton daisy bookmarks to stoneware chai sets—that feel deeply personal without stretching your budget.',
    category: 'Gift Guide',
    author: 'Tanvi Kulkarni',
    authorStudio: 'Maison de Petals Editorial Desk',
    publishedDate: '02 Nov 2026',
    readTimeMin: 5,
    coverImage: IMG_CROCHET_BOOKMARK,
    coverAlt: 'Hand-crocheted white cotton daisy and green vine bookmark resting across an open book',
    relatedProductSlug: 'crochet-botanical-bookmark',
    relatedProductLabel: 'Hand-Stitched Daisy & Vine Bookmark',
    tags: ['Under ₹1200', 'Book Lovers', 'Gift Ideas'],
    sections: [
      {
        heading: '1. Hand-Stitched Daisy & Vine Bookmark (₹279 — Ready to Ship)',
        body: 'Flat-stitched from soft white and sage cotton yarn so it lies cleanly between hardcover pages without creasing the spine. Pairs effortlessly with a mug or candle.',
      },
      {
        heading: '2. Cozy Evening Mug & Botanical Candle Duo (₹1,099)',
        body: 'Combines our wheel-thrown Indiranagar stoneware cup and hand-poured lavender soy candle in honeycomb-protected gift packaging—eligible for Cash on Delivery.',
      },
      {
        heading: '3. Dried Kashmiri Lavender & Wax-Seal Posy (₹799)',
        body: 'Naturally fragrant shade-dried lavender wrapped in deckle cotton paper with a gold wax seal—an effortless tabletop gift that lasts over a year.',
      },
    ],
  },
  {
    id: 'blog-08',
    slug: 'caring-for-pressed-lavender-floating-glass-frames',
    title: 'Pressed Lavender & Brushed Brass: Caring for Floating Glass Photo Frames',
    excerpt:
      'How Udaipur brass-smiths solder antique double-glass frames and how to keep real pressed botanicals vibrant for years on your desk.',
    category: 'Care & Keepsakes',
    author: 'Harshvardhan Paliwal',
    authorStudio: 'Udaipur Brass & Paper House · Udaipur',
    publishedDate: '29 Oct 2026',
    readTimeMin: 4,
    coverImage: IMG_PRESSED_FRAME,
    coverAlt: 'Antique brass double-glass frame inlaid with real pressed lavender blossoms',
    relatedProductSlug: 'pressed-lavender-floating-glass-frame',
    relatedProductLabel: 'Pressed Lavender Floating Glass Frame',
    tags: ['Photo Frames', 'Udaipur Craft', 'Care Guide'],
    sections: [
      {
        heading: 'Real shade-dried botanicals sealed between twin glass panes',
        body: 'Our Pune botanical collective harvests and presses Kashmiri lavender stems flat for three weeks before our Udaipur studio seals them inside hand-soldered brass double glass frames.',
      },
      {
        heading: 'Where to display your floating glass frame',
        body: 'Natural botanicals keep their soft purple hue longest in indirect indoor light—like a bedroom dresser, bookshelf, or study desk—rather than direct harsh window sun.',
      },
      {
        heading: 'Keeping antique brass warm and spotless',
        body: 'Wipe the glass lightly with a dry microfiber cloth. Avoid ammonia glass sprays near the brass seam so the satin hand-brushed patina ages gracefully.',
      },
    ],
  },
  {
    id: 'blog-09',
    slug: 'planning-50-to-500-indian-wedding-return-gifts',
    title: 'Planning 50 to 500 Indian Wedding Return Gifts Without Last-Minute Panic',
    excerpt:
      'A practical 4-week timeline for Mehndi, Sangeet, and wedding favors in raw silk boxes with custom couple ribbons, GST billing, and multi-address shipping.',
    category: 'Weddings & Events',
    author: 'Shruti Agarwal',
    authorStudio: 'Maison de Petals Bulk & Wedding Concierge',
    publishedDate: '24 Oct 2026',
    readTimeMin: 5,
    coverImage: IMG_WEDDING_SHAGUN_BOX,
    coverAlt: 'Ivory and lilac raw silk wedding return gift box with hammered brass candle and lavender wax sachet',
    relatedProductSlug: 'royal-jaipur-wedding-return-gift-box',
    relatedProductLabel: 'Shubh Vivah Keepsake Return Gift Box',
    tags: ['Wedding Favors', 'Bulk Orders', 'GST Billing'],
    sections: [
      {
        heading: 'Start with 1 sample box 4 weeks before the wedding',
        body: 'Before committing to 100+ boxes, order a single Shubh Vivah Keepsake Return Gift Box to feel the raw silk weave, smell the botanical wax sachet, and confirm your ribbon shade in person.',
      },
      {
        heading: 'Tiered bulk savings & venue vs multi-city dispatch',
        body: 'Use our Bulk Gifts page to share your guest count (25 to 500+), target per-box budget, and venue PIN code. We dispatch boxes either to one wedding venue or directly to out-of-town relatives.',
      },
      {
        heading: 'Ready-made backup add-ons for extra guests',
        body: 'Indian guest lists often expand during the final week. Keep 15 extra Ready-to-Ship Dried Lavender Posies or Soy Candles in mind—they dispatch within 24 hours.',
      },
    ],
  },
  {
    id: 'blog-10',
    slug: 'stoneware-chai-cups-and-cardamom-soy-candles',
    title: 'Stoneware Chai Cups & Cardamom Soy Candles: The Art of Slow Evening Gifting',
    excerpt:
      'Why wheel-thrown Indiranagar stoneware and clean-burning soy wax beat paraffin jars for cozy monsoon evenings and housewarming gifts.',
    category: 'Artisan Stories',
    author: 'Arjun Deshpande',
    authorStudio: 'Indiranagar Studio Kiln · Bengaluru',
    publishedDate: '19 Oct 2026',
    readTimeMin: 4,
    coverImage: IMG_CERAMIC_TEACUP,
    coverAlt: 'Speckled blue ceramic chai cup duo on a hand-carved mango wood tray',
    relatedProductSlug: 'speckled-blue-ceramic-chai-duo',
    relatedProductLabel: 'Speckled Blue Chai Cup Duo & Mango Wood Tray',
    tags: ['Mugs & Candles', 'Bengaluru Pottery', 'Housewarming'],
    sections: [
      {
        heading: 'High-fired at 1240°C for daily masala chai',
        body: 'Every mug and chai cup from our Indiranagar kiln is thrown on a potter’s wheel, trimmed by hand, and twice-fired with food-safe speckled glazes that retain warmth and handle everyday microwave use.',
      },
      {
        heading: 'Clean-burning 100% soy wax with crackling wooden wicks',
        body: 'Our lavender and vanilla candles are poured in small batches using plant-based soy wax rather than petroleum paraffin, delivering a calm 40-hour burn with zero black soot.',
      },
      {
        heading: 'Fast dispatch for last-minute housewarmings',
        body: 'Every piece across our Mugs & Candles collection ships ready within 1 business day and supports both online UPI/Card checkout and Cash on Delivery.',
      },
    ],
  },
];
