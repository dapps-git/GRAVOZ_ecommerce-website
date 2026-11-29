import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { HomeSection } from '@/models/HomeSection';
import { Product } from '@/models/Product';
import { getLiveReviewStatsMap } from '@/lib/storefront-data';

// Map section key → product flag field
const SECTION_FLAG_MAP: Record<string, string> = {
  best_sellers:      'isBestSeller',
  top_selling:       'isTopSeller',
  latest_products:   'isLatest',
  featured_products: 'isFeatured',
};

const SECTION_DEFAULTS: Record<string, { title: string; subtitle: string; displayOrder: number }> = {
  best_sellers:      { title: 'Best Sellers',          subtitle: 'Our most loved and iconic designs',    displayOrder: 1 },
  top_selling:       { title: 'Top Selling',           subtitle: 'Trending styles chosen by thousands',  displayOrder: 2 },
  latest_products:   { title: 'Latest Arrivals',       subtitle: 'Fresh new season silhouettes',         displayOrder: 3 },
  featured_products: { title: 'Featured Collection',   subtitle: 'Handpicked handcrafted perfection',    displayOrder: 4 },
};

/**
 * Build a section items list from real products tagged with the relevant flag.
 * Each card uses:
 *   imageUrl      → product.images[0].url  (main lifestyle / hero photo on card)
 *   insetImageUrl → product.images[1].url  (floating inset thumbnail — falls back to images[0])
 *   sizes         → product.sizes / sizeAvailability
 *   colors        → product.colorVariants / colors
 * Clicking the card opens /products/:id which shows the full gallery (up to 6 images).
 */
async function buildItemsFromProducts(flagField: string, limit = 10) {
  try {
    const products = await Product.find({ [flagField]: true, status: 'active' })
      .select('name slug price discountPrice images sizeAvailability sizes colorVariants.name colorVariants.colorCode colors stock createdAt')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const reviewStats = await getLiveReviewStatsMap(products.map((p: any) => p._id));

    return products.map((p: any) => {
      const mainImg   = p.images?.[0]?.url   || '/products/placeholder.svg';
      const insetImg  = p.images?.[1]?.url   || p.images?.[0]?.url || '/products/placeholder.svg';
      const mrp       = Number(p.price || 0);
      const disc      = Number(p.discountPrice || 0);
      const hasDisc   = disc > 0 && disc < mrp;
      const price     = hasDisc ? disc : mrp;
      const origPrice = hasDisc ? mrp : undefined;
      const stats     = reviewStats.get(String(p._id));

      // Sizes mapping
      let sizes: Array<{ size: string; isAvailable: boolean }> = [];
      if (Array.isArray(p.sizeAvailability) && p.sizeAvailability.length > 0) {
        sizes = p.sizeAvailability.map((s: any) => ({ size: s.size, isAvailable: s.isAvailable }));
      } else if (Array.isArray(p.sizes) && p.sizes.length > 0) {
        sizes = p.sizes.map((s: string) => ({ size: s, isAvailable: true }));
      }

      // Colors mapping
      let colors: Array<{ name: string; colorCode: string }> = [];
      if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
        colors = p.colorVariants.map((v: any) => ({ name: v.name, colorCode: v.colorCode || '#1a1a1a' }));
      } else if (Array.isArray(p.colors) && p.colors.length > 0) {
        colors = p.colors.map((c: string) => ({
          name: c,
          colorCode:
            c.toLowerCase() === 'black' ? '#1a1a1a' :
            c.toLowerCase() === 'brown' ? '#4a2c11' :
            c.toLowerCase() === 'tan' ? '#c28b57' :
            c.toLowerCase() === 'red' ? '#dc2626' :
            c.toLowerCase() === 'olive' ? '#556b2f' :
            c.toLowerCase() === 'pink' ? '#f4a6b8' :
            c.toLowerCase() === 'white' ? '#f8f8f8' :
            c.toLowerCase() === 'navy' ? '#1a2a40' : '#1a1a1a',
        }));
      }

      const allImages: string[] = Array.isArray(p.images) && p.images.length > 0
        ? p.images.map((im: any) => (typeof im === 'string' ? im : im.url)).filter(Boolean)
        : [mainImg];

      return {
        id:             String(p._id),
        title:          p.name,
        description:    p.description || '',
        price,
        originalPrice:  origPrice,
        imageUrl:       mainImg,
        insetImageUrl:  insetImg,
        images:         allImages,
        sizes,
        colors,
        linkUrl:        `/products/${p._id}`,
        productId:      String(p._id),
        rating:         stats ? stats.rating : 0,
        reviewsCount:   stats ? stats.reviewsCount : 0,
        isAvailable:    p.stock > 0,
        displayOrder:   0,
      };
    });
  } catch {
    return [];
  }
}

let cachedHomeSectionsResponse: any = null;
let lastHomeSectionsCacheTime = 0;
const CACHE_TTL_MS = 30 * 1000; // 30 seconds in-memory cache

export async function GET(_req: NextRequest) {
  try {
    const cacheHeaders = {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
    };

    const now = Date.now();
    if (cachedHomeSectionsResponse && now - lastHomeSectionsCacheTime < CACHE_TTL_MS) {
      return NextResponse.json(cachedHomeSectionsResponse, { headers: cacheHeaders });
    }

    await connectDB();

    const sectionKeys = Object.keys(SECTION_FLAG_MAP);

    // Fetch all section documents in a single query
    const dbSections = await HomeSection.find({ sectionKey: { $in: sectionKeys } }).lean();
    const dbSectionMap = new Map((dbSections || []).map((s: any) => [s.sectionKey, s]));

    // Fetch products in parallel for all sections
    const sections = await Promise.all(
      sectionKeys.map(async (key) => {
        const dbSection = dbSectionMap.get(key);
        let items: any[] = [];
        const manualItems = (dbSection as any)?.items ?? [];
        const hasManualContent = manualItems.some((it: any) => it.imageUrl);

        if (hasManualContent) {
          items = manualItems;
        } else {
          // Auto-populate from product catalog using flags in parallel
          items = await buildItemsFromProducts(SECTION_FLAG_MAP[key], 8);
        }

        const defaults = SECTION_DEFAULTS[key];
        return {
          sectionKey:   key,
          title:        (dbSection as any)?.title    || defaults.title,
          subtitle:     (dbSection as any)?.subtitle || defaults.subtitle,
          isActive:     (dbSection as any)?.isActive ?? true,
          displayOrder: (dbSection as any)?.displayOrder ?? defaults.displayOrder,
          items,
        };
      })
    );

    // Sort by displayOrder
    sections.sort((a, b) => a.displayOrder - b.displayOrder);

    const sectionsByKey: Record<string, any> = {};
    sections.forEach((s) => { sectionsByKey[s.sectionKey] = s; });

    const result = { success: true, sections, sectionsByKey };
    cachedHomeSectionsResponse = result;
    lastHomeSectionsCacheTime = Date.now();

    return NextResponse.json(result, { headers: cacheHeaders });
  } catch (error: any) {
    console.error('Error fetching storefront home sections:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load home sections' },
      { status: 500 }
    );
  }
}
