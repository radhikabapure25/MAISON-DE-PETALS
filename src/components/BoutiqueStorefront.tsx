import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Box,
  MapPin,
  MessageCircle,
  Search,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { IMG_HERO_HAMPER, STUDIO_WORKSHOPS } from '../domain/catalog';
import { formatInr } from '../domain/commerce';
import { PincodeChecker } from './PincodeChecker';
import {
  HandDrawnHeadlineUnderline,
  ScrollBotanicalDivider,
} from './HandDrawnArt';
import type {
  FulfillmentType,
  PinCodeServiceability,
  Product,
  ProductCategory,
} from '../domain/types';

interface BoutiqueStorefrontProps {
  products: Product[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onOpenGiftBoxStudio: () => void;
  onOpenOfferPage: () => void;
  onOpenCorporatePage: () => void;
  onOpenArtisanMap: () => void;
  onOpenConcierge: () => void;
}

const CATEGORIES: Array<{ id: 'All' | ProductCategory; label: string }> = [
  { id: 'All', label: 'All Treasures' },
  { id: 'Bouquets', label: 'Flowers & Bouquets' },
  { id: 'Crochet', label: 'Crochet & Charms' },
  { id: 'Ceramics & Candles', label: 'Mugs & Candles' },
  { id: 'Hampers', label: 'Gift Boxes' },
  { id: 'Keepsakes', label: 'Photo Frames' },
];

const CUSTOMER_STORIES = [
  {
    quote:
      'Entering my PIN code gave me the exact date the satin roses would reach my sister in Pune. They arrived uncrushed and still look lovely on her desk months later.',
    name: 'Meena Sharma',
    place: 'Pune · Satin Rose Bouquet',
  },
  {
    quote:
      'I ordered two Crochet Daisy Keychains—one engraved for my daughter and one for my niece. Both arrived in muslin pouches with crisp wooden tags.',
    name: 'Rahul Verma',
    place: 'Lucknow · 2 Custom Keychains',
  },
  {
    quote:
      'Previewing how the mug, candle, and flowers fit inside the 3D keepsake box made picking a Mother’s Day gift effortless. My mother still keeps the box on her dresser.',
    name: 'Kavya Iyer',
    place: 'Chennai · Custom 3D Gift Box',
  },
];

const STANDARDS_ITEMS = [
  {
    title: '24,000+ Indian PIN Codes',
    desc: 'Air-shipped in drop-safe craft cartons',
    swatch: 'bg-[#F4D9DF] dark:bg-[#6E454E]',
  },
  {
    title: 'Direct From 5 Indian Studios',
    desc: 'Small-batch makers, never warehouse stock',
    swatch: 'bg-[#C2DFEE] dark:bg-[#3A5A6B]',
  },
  {
    title: 'Private Photo Printing',
    desc: 'Uploaded memories stay strictly confidential',
    swatch: 'bg-[#D3E3D5] dark:bg-[#3F5944]',
  },
  {
    title: 'Flexible Indian Payments',
    desc: 'UPI, Cards, COD & 30/70 split on custom orders',
    swatch: 'bg-[#E6DDF0] dark:bg-[#53466B]',
  },
];

const springReveal = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, stiffness: 130, damping: 22 },
  },
};

export function BoutiqueStorefront({
  products,
  pincode,
  pinInfo,
  onPincodeChecked,
  onSelectProduct,
  onQuickAdd,
  onOpenGiftBoxStudio,
  onOpenOfferPage,
  onOpenCorporatePage,
  onOpenArtisanMap,
  onOpenConcierge,
}: BoutiqueStorefrontProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'ALL' | FulfillmentType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.active) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (fulfillmentFilter !== 'ALL' && p.fulfillmentType !== fulfillmentFilter) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.subtitle.toLowerCase().includes(q) &&
        !p.sellerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory, fulfillmentFilter, searchQuery]);

  return (
    <div id="top" className="bg-[#FAF5F0] dark:bg-[#161110] transition-colors duration-300">
      {/* Section 1: MAISON DE PETALS Editorial 2-Column Storefront Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Brand Identity Hero Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 120, damping: 22 }}
            className="lg:col-span-6 flex flex-col justify-between bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-3xl p-7 sm:p-9 lg:p-10 shadow-[0_12px_40px_-24px_rgba(74,55,49,0.22)]"
          >
            <div>
              {/* Brand Crest & Hairline Divider */}
              <div className="pb-5 mb-6 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
                <p className="font-sans text-lg sm:text-xl font-semibold tracking-[0.22em] uppercase text-[#5C453D] dark:text-[#F4E9E1]">
                  MAISON DE PETALS
                </p>
                <p className="text-[11px] font-medium tracking-[0.26em] uppercase text-[#8B6D62] dark:text-[#C4A295] mt-1.5">
                  The Art of Handmade
                </p>
              </div>

              <h1 className="font-display text-4xl sm:text-[46px] font-semibold text-[#4A3731] dark:text-[#F9F2EC] leading-[1.12] text-balance">
                Little Things,{' '}
                <span className="relative inline-block text-[#8B6D62] dark:text-[#D6B8AA]">
                  Lovely Feelings.
                  <HandDrawnHeadlineUnderline className="absolute -bottom-3 left-0 text-[#C98C99] dark:text-[#C4A295]" />
                </span>
              </h1>

              <p className="text-base text-[#786259] dark:text-[#C9B7AE] leading-relaxed max-w-lg mt-5 mb-7">
                A curated world of beautiful handmade treasures, made with love—from everlasting
                satin blooms and pastel stoneware to cotton crochet keepsakes delivered across
                India.
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-5">
                <a
                  href="#catalog"
                  className="inline-flex items-center gap-2 px-7 py-3.5 text-xs font-semibold tracking-[0.16em] uppercase bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors whitespace-nowrap shrink-0 shadow-sm"
                >
                  Shop Now
                  <ArrowRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={onOpenGiftBoxStudio}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-xs font-semibold tracking-wide text-[#4A3731] dark:text-[#F9F2EC] bg-[#F4ECE4] dark:bg-[#2E2420] border border-[#E8DDD3] dark:border-[#42342E] rounded-full hover:bg-[#ECE1D5] dark:hover:bg-[#3A2E29] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Box className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                  Build 3D Gift Box
                </button>
              </div>

              <p className="text-[11px] font-medium tracking-[0.2em] uppercase text-[#9A8076] dark:text-[#B8A298] mb-6">
                ♡ Handmade with love ♡
              </p>
            </div>

            <div className="pt-5 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
              <p className="text-xs font-medium text-[#786259] dark:text-[#C9B7AE] mb-2">
                Check exact delivery date by 6-digit Indian PIN code
              </p>
              <PincodeChecker
                pincode={pincode}
                pinInfo={pinInfo}
                onPincodeChecked={onPincodeChecked}
                craftingLeadDays={1}
                compact
              />
            </div>
          </motion.div>

          {/* Editorial Hero Showcase Frame */}
          <motion.div
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 relative rounded-3xl overflow-hidden border border-[#E8DDD3] dark:border-[#3A2E29] bg-[#F4ECE4] dark:bg-[#261E1B] min-h-[380px] group"
          >
            <img
              src={IMG_HERO_HAMPER}
              alt="Maison de Petals keepsake gift box filled with hand-folded satin roses, speckled stoneware mug, and soy candle"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2C1F1B]/90 via-[#2C1F1B]/45 to-transparent p-6 sm:p-8 text-[#FAF5F0]">
              <p className="text-xs tracking-wide text-[#F4E6DC] mb-1">
                Signature Keepsake Box · Satin Roses, Stoneware &amp; Soy Wax
              </p>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <p className="font-display text-2xl font-medium text-white">
                  Curated by you, packed gently by hand.
                </p>
                <button
                  type="button"
                  onClick={onOpenOfferPage}
                  className="text-sm font-medium text-[#FAF5F0] underline underline-offset-4 hover:text-[#F4D9DF] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View Saturday Deals →
                </button>
              </div>
            </div>
          </motion.div>
        </div>

        {/* 4-Column Store Standards Strip with Pastel Palette Harmony */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
          {STANDARDS_ITEMS.map((item) => (
            <div
              key={item.title}
              className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden"
            >
              <div className={`h-1.5 w-full ${item.swatch}`} aria-hidden="true" />
              <div className="p-4 sm:p-5">
                <p className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  {item.title}
                </p>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-1">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Curated Handmade Collection */}
      <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 py-10 scroll-mt-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-7">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#8B6D62] dark:text-[#C4A295] mb-1.5">
              Curated Studio Collection
            </p>
            <h2 className="font-display text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Handmade treasures, ready to personalize
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#8B6D62] dark:text-[#B8A298] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="catalog-search" className="sr-only">
                Search catalog
              </label>
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search bouquets, mugs, frames…"
                className="pl-10 pr-3.5 py-2 text-sm bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9A857C] dark:placeholder:text-[#96837A] focus:outline-none focus:border-[#8B6D62] dark:focus:border-[#C4A295] w-full"
              />
            </div>

            <div className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 bg-[#F4ECE4] dark:bg-[#261E1B] rounded-full border border-[#E8DDD3] dark:border-[#3D312C]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#C4A295] ml-2.5 mr-1 shrink-0" />
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'READY_TO_SHIP', label: 'Ready (1d)' },
                  { id: 'MADE_TO_ORDER', label: 'Made to Order' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFulfillmentFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    fulfillmentFilter === tab.id
                      ? 'bg-[#FFFDFB] dark:bg-[#8B6D62] text-[#4A3731] dark:text-white shadow-xs'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 pb-4 mb-8 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
          {CATEGORIES.map((category) => {
            const count =
              category.id === 'All'
                ? products.filter((p) => p.active).length
                : products.filter((p) => p.active && p.category === category.id).length;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setSelectedCategory(category.id)}
                className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === category.id
                    ? 'bg-[#8B6D62] text-white shadow-xs'
                    : 'text-[#786259] dark:text-[#C9B7AE] hover:bg-[#F4ECE4] dark:hover:bg-[#2B221E] hover:text-[#4A3731] dark:hover:text-[#F9F2EC]'
                }`}
              >
                {category.label}{' '}
                <span
                  className={`ml-1 text-xs font-mono tabular-nums ${
                    selectedCategory === category.id
                      ? 'text-white/85'
                      : 'text-[#9A857C] dark:text-[#9E8B82]'
                  }`}
                >
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-12 text-center">
            <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC] mb-2">
              No treasures match that filter
            </p>
            <p className="text-sm text-[#786259] dark:text-[#C9B7AE] mb-5">
              Reset your search to browse all {products.length} handmade studio pieces.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setFulfillmentFilter('ALL');
                setSearchQuery('');
              }}
              className="px-5 py-2.5 text-xs font-semibold tracking-wider uppercase bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
            >
              Show All Treasures
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {filteredProducts.map((product) => {
              const baseVariant = product.variants[0];
              return (
                <article
                  key={product.id}
                  className="group bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-18px_rgba(74,55,49,0.28)] dark:hover:shadow-black/50"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="block w-full text-left aspect-[4/3] bg-[#F4ECE4] dark:bg-[#2B221E] overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B6D62] cursor-pointer"
                    aria-label={`View details for ${product.title}`}
                  >
                    <img
                      src={product.imageUrl}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs text-[#786259] dark:text-[#C9B7AE] mb-1.5">
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {product.fulfillmentType === 'READY_TO_SHIP'
                            ? 'Ships in 1 day'
                            : `Crafted in ${product.craftingLeadDays} days`}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-[#4A3731] dark:text-[#F9F2EC] leading-snug mb-1">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left hover:text-[#8B6D62] dark:hover:text-[#D6B8AA] transition-colors cursor-pointer"
                        >
                          {product.title}
                        </button>
                      </h3>

                      <p className="text-sm text-[#786259] dark:text-[#C9B7AE] line-clamp-2 mb-3">
                        {product.subtitle}
                      </p>

                      <div className="flex items-center gap-2 text-xs text-[#786259] dark:text-[#C9B7AE]">
                        <span className="inline-flex items-center gap-1 text-[#4A3731] dark:text-[#F9F2EC] font-medium tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-[#C98C99] text-[#C98C99] dark:fill-[#D6B8AA] dark:text-[#D6B8AA]" />
                          {product.rating.toFixed(1)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {product.vendorDetails
                            ? `${product.vendorDetails.studioName}, ${product.vendorDetails.city}`
                            : product.sellerName}
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between gap-3">
                      <div>
                        <span className="font-mono text-base font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">
                          {formatInr(baseVariant.priceInr)}
                        </span>
                        <span className="text-xs text-[#786259] dark:text-[#C9B7AE] ml-1.5">
                          {baseVariant.label}
                        </span>
                      </div>

                      {product.isCustomizable ? (
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Personalize
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onQuickAdd(product)}
                          className="px-4 py-2 text-xs font-semibold bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Add to Bag
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ScrollBotanicalDivider />

      {/* Section 3: 5 Partner Indian Artisan Workshops */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#8B6D62] dark:text-[#C4A295] mb-1.5">
                Maker Provenance · 5 Indian Studios
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] text-balance">
                Crafted in small Indian workshops, never mass-imported
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenArtisanMap}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#FFFDFB] dark:bg-[#211A17] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420] transition-colors cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
                Explore Artisan Map
              </button>
              <button
                type="button"
                onClick={onOpenConcierge}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#F7E4E8] dark:bg-[#3A272C] text-[#5C3D44] dark:text-[#F2CCD4] rounded-full hover:bg-[#F0D2D9] dark:hover:bg-[#493238] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Ask Gift Concierge
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {STUDIO_WORKSHOPS.map((studio, idx) => (
              <div
                key={studio.studioName}
                className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <p className="text-xs font-mono text-[#8B6D62] dark:text-[#C4A295] tabular-nums">
                    0{idx + 1}. {studio.city}, {studio.state}
                  </p>
                  <h3 className="font-display text-base font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    {studio.studioName}
                  </h3>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                    {studio.craftSpecialty}
                  </p>
                </div>
                <p className="text-[11px] text-[#8B766D] dark:text-[#A69288] pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                  {studio.artisanLead} · Est. {studio.establishedYear}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Verified Customer Reviews + Wedding & Corporate Bulk Gifting */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-16 space-y-10">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#8B6D62] dark:text-[#C4A295] mb-1.5">
                Verified Deliveries
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Notes from Indian families
              </h2>
            </div>
            <p className="text-xs text-[#786259] dark:text-[#C9B7AE] tabular-nums">
              4.9 average rating across 1,400+ shipped orders
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CUSTOMER_STORIES.map((story) => (
              <blockquote
                key={story.name}
                className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-0.5 text-[#C98C99] dark:text-[#D6B8AA]">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </div>
                  <p className="text-sm text-[#4A3731] dark:text-[#F1E6DF] leading-relaxed">
                    &ldquo;{story.quote}&rdquo;
                  </p>
                </div>
                <footer className="pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29] text-xs text-[#786259] dark:text-[#C9B7AE]">
                  <strong className="text-[#4A3731] dark:text-[#F9F2EC] font-semibold">
                    {story.name}
                  </strong>{' '}
                  · {story.place}
                </footer>
              </blockquote>
            ))}
          </div>
        </div>

        {/* Wedding & Corporate Bulk Gifting Banner */}
        <div className="bg-gradient-to-br from-[#F4ECE4] via-[#FAF5F0] to-[#F7E4E8]/70 dark:from-[#261D1A] dark:via-[#211A17] dark:to-[#2C2023] border border-[#E8DDD3] dark:border-[#3D312C] rounded-3xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#8B6D62] dark:text-[#D6B8AA] mb-1.5">
              Weddings &amp; Corporate Events
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] text-balance mb-2">
              Ordering 25 to 500+ return gifts or festive office hampers?
            </h2>
            <p className="text-sm text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
              Request tiered studio pricing, custom monogram ribbons, GST invoicing, and single-venue
              or multi-address pan-India dispatch.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCorporatePage}
            className="inline-flex items-center gap-2 px-6 py-3.5 text-xs font-semibold tracking-[0.14em] uppercase bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Request Bulk Quote
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
