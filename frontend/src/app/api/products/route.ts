import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Product } from '@/models/Product';
import { Category } from '@/models/Category';
import { Brand } from '@/models/Brand';
import { getLiveReviewStatsMap } from '@/lib/storefront-data';

let cachedCategoryMap: Map<string, string> | null = null;
let lastCatMapTime = 0;

interface ProductsCacheEntry {
  data: any;
  expiry: number;
}
const productsQueryCache = new Map<string, ProductsCacheEntry>();
const PRODUCTS_CACHE_TTL_MS = 30 * 1000; // 30 seconds

async function getCategoryMap(): Promise<Map<string, string>> {
  const now = Date.now();
  if (cachedCategoryMap && now - lastCatMapTime < 5 * 60 * 1000) {
    return cachedCategoryMap;
  }
  const allCategories = await Category.find({}).select('name slug _id').lean();
  cachedCategoryMap = new Map(allCategories.map((c: any) => [String(c._id), c.name]));
  lastCatMapTime = now;
  return cachedCategoryMap;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get('limit') || '100', 10), 500);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const targetAudience = searchParams.get('targetAudience') || searchParams.get('audience');
    const isBestSeller = searchParams.get('isBestSeller');
    const isTopSeller = searchParams.get('isTopSeller');
    const isFeatured = searchParams.get('isFeatured');
    const isLatest = searchParams.get('isLatest');
    const subCategory = searchParams.get('subCategory');
    const category = searchParams.get('category');
    const search = searchParams.get('search');

    const cacheHeaders = {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
    };

    // Fast-path in-memory query cache for instant first paints
    const cacheKey = searchParams.toString() || 'default';
    const now = Date.now();
    const hit = productsQueryCache.get(cacheKey);
    if (hit && now < hit.expiry) {
      return NextResponse.json(hit.data, { headers: cacheHeaders });
    }

    await connectDB();
    const query: Record<string, any> = { status: 'active' };

    if (targetAudience) {
      if (targetAudience.toLowerCase() === 'kids' || targetAudience.toLowerCase() === 'babies') {
        query.targetAudience = { $in: [new RegExp('^kids$', 'i'), new RegExp('^babies$', 'i')] };
      } else {
        query.targetAudience = new RegExp(`^${targetAudience}$`, 'i');
      }
    }
    if (isBestSeller === 'true') query.isBestSeller = true;
    if (isTopSeller === 'true') query.isTopSeller = true;
    if (isFeatured === 'true') query.isFeatured = true;
    if (isLatest === 'true') query.isLatest = true;
    if (subCategory) query.subCategory = new RegExp(subCategory, 'i');
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { name: new RegExp(search, 'i') },
        { subCategory: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') },
      ];
    }

    const skip = (page - 1) * limit;
    let dbProducts: any[] = [];
    let total = 0;

    const productSelect = 'name slug sku targetAudience category brand subCategory images colors colorVariants.name colorVariants.colorCode sizes price discountPrice stock isBestSeller isFeatured rating reviewsCount noReturnRefundExchange createdAt';

    try {
      [dbProducts, total] = await Promise.all([
        Product.find(query)
          .select(productSelect)
          .populate({ path: 'category', select: 'name slug targetAudience', model: Category, strictPopulate: false })
          .populate({ path: 'brand', select: 'name slug logoUrl', model: Brand, strictPopulate: false })
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Product.countDocuments(query),
      ]);
    } catch (popErr) {
      console.warn('Populate failed, retrying without populate:', popErr);
      [dbProducts, total] = await Promise.all([
        Product.find(query)
          .select(productSelect)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Product.countDocuments(query),
      ]);
    }

    // Only fetch / resolve category map if any product actually has an unpopulated category ID
    const needsCatMap = (dbProducts || []).some(
      (p: any) => p.category && typeof p.category !== 'object'
    );
    const catMap = needsCatMap ? await getCategoryMap() : null;

    const reviewStats = await getLiveReviewStatsMap((dbProducts || []).map((p: any) => p._id));

    const formattedProducts = (dbProducts || []).map((p: any) => {
      let catName = 'Footwear';
      if (typeof p.category === 'object' && p.category !== null && p.category.name) {
        catName = p.category.name;
      } else if (p.category) {
        catName = (catMap && catMap.get(String(p.category))) || p.subCategory || 'Footwear';
      } else if (p.subCategory) {
        catName = p.subCategory;
      }
      const stats = reviewStats.get(String(p._id));

      return {
        ...p,
        images: Array.isArray(p.images) ? p.images.slice(0, 2) : [],
        category: catName,
        categoryDetails: typeof p.category === 'object' ? p.category : null,
        brand: typeof p.brand === 'object' && p.brand !== null ? (p.brand.name || 'SERCHER') : (p.brand || 'SERCHER'),
        brandDetails: typeof p.brand === 'object' ? p.brand : null,
        rating: stats ? stats.rating : 0,
        reviewsCount: stats ? stats.reviewsCount : 0,
      };
    });

    const responsePayload = {
      success: true,
      products: formattedProducts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };

    // Store in query cache (limit to 120 entries)
    if (productsQueryCache.size > 120) {
      const oldestKey = productsQueryCache.keys().next().value;
      if (oldestKey) productsQueryCache.delete(oldestKey);
    }
    productsQueryCache.set(cacheKey, { data: responsePayload, expiry: now + PRODUCTS_CACHE_TTL_MS });

    return NextResponse.json(responsePayload, { headers: cacheHeaders });
  } catch (error: unknown) {
    const err = error as Error;
    console.error('Fetch products error in /api/products:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch products', products: [] }, { status: 500 });
  }
}
