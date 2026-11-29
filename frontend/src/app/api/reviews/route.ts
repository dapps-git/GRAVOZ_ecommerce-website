import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Review } from '@/models/Review';
import { Product } from '@/models/Product';
import { Order } from '@/models/Order';
import { getUserSession } from '@/lib/auth';
import { invalidateStorefrontCaches } from '@/lib/storefront-data';

// GET /api/reviews?productId=xxx&email=yyy
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const email = searchParams.get('email');

    await connectDB();

    let query: Record<string, any> = {};

    if (email) {
      query.customerEmail = email.toLowerCase().trim();
    } else {
      query.status = 'approved';
    }

    if (productId) {
      if (mongoose.Types.ObjectId.isValid(productId)) {
        query.product = new mongoose.Types.ObjectId(productId);
      } else {
        const p = await Product.findOne({
          $or: [{ slug: productId }, { sku: productId }],
        });
        if (p) {
          query.product = p._id;
        } else {
          return NextResponse.json({ success: true, reviews: [], avgRating: 0, count: 0 });
        }
      }
    }

    const reviews = await Review.find(query).sort({ rating: -1, createdAt: -1 }).lean();

    const avgRating = reviews.length
      ? Math.round((reviews.reduce((s: number, r: any) => s + r.rating, 0) / reviews.length) * 10) / 10
      : 0;

    return NextResponse.json({ success: true, reviews, avgRating, count: reviews.length });
  } catch (err: any) {
    console.error('Fetch reviews error:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch reviews' }, { status: 500 });
  }
}

// POST /api/reviews (Submit review)
export async function POST(req: NextRequest) {
  try {
    await connectDB();
    const session = await getUserSession();
    const body = await req.json();

    const {
      productId,
      orderId,
      customerName: inputName,
      customerEmail: inputEmail,
      rating,
      comment,
      images,
      videos,
    } = body;

    const customerEmail = (session?.email || inputEmail || '').toLowerCase().trim();
    const customerName = session?.name || inputName || 'Verified Customer';

    if (!customerEmail || !rating) {
      return NextResponse.json({ error: 'Customer email and rating are required' }, { status: 400 });
    }

    let validProductId = null;
    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      validProductId = new mongoose.Types.ObjectId(productId);
    } else {
      // Find product by slug or sku
      const p = await Product.findOne({
        $or: [{ _id: productId }, { slug: productId }, { sku: productId }],
      });
      if (p) validProductId = p._id;
    }

    if (!validProductId) {
      const firstP = await Product.findOne({ status: 'active' });
      if (firstP) validProductId = firstP._id;
    }

    // Check duplicate review from same customer for this product
    if (validProductId) {
      const existing = await Review.findOne({
        product: validProductId,
        customerEmail,
      });
      if (existing) {
        return NextResponse.json(
          { error: 'You have already reviewed this product' },
          { status: 409 }
        );
      }
    }

    const validOrderId =
      orderId && mongoose.Types.ObjectId.isValid(orderId)
        ? new mongoose.Types.ObjectId(orderId)
        : null;

    const newReview = await Review.create({
      product: validProductId,
      orderId: validOrderId,
      customerName,
      customerEmail,
      rating: Math.min(5, Math.max(1, Number(rating))),
      comment: comment || '',
      images: Array.isArray(images) ? images : [],
      videos: Array.isArray(videos) ? videos : [],
      isVerifiedPurchase: !!validOrderId,
      status: 'approved',
    });

    // Recalculate product rating
    if (validProductId) {
      try {
        const allReviews = await Review.find({ product: validProductId, status: 'approved' });
        const avg = allReviews.reduce((s, r) => s + r.rating, 0) / allReviews.length;
        await Product.findByIdAndUpdate(validProductId, {
          rating: Math.round(avg * 10) / 10,
          reviewsCount: allReviews.length,
        });
        invalidateStorefrontCaches();
        try {
          revalidateTag('product-detail');
        } catch {
          // ignore if outside revalidation context
        }
      } catch (e) {
        console.warn('Product rating update warning:', e);
      }
    }

    return NextResponse.json({ success: true, review: newReview }, { status: 201 });
  } catch (err: any) {
    console.error('Submit review error:', err);
    return NextResponse.json({ error: err.message || 'Failed to submit review' }, { status: 500 });
  }
}
