import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Product } from '@/models/Product';
import { Banner } from '@/models/Banner';
import { invalidateCache } from '@/lib/redis';
import { uploadUrlToCloudinary, normalizeColorVariantsImages } from '@/lib/cloudinary';

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    await connectDB();
    const product: any = await Product.findById(params.id).populate('category').lean();
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Check if currently assigned to any Duo Spotlight slot
    const banner = await Banner.findOne({
      $or: [
        { productId: params.id },
        { linkUrl: `/products/${product.slug}` },
      ],
      slot: { $in: ['duo_product_1', 'duo_product_2'] },
    }).lean();

    const slotValue = product.spotlightSlot && product.spotlightSlot !== 'none'
      ? product.spotlightSlot
      : (product.featureInDuoSlot || (banner ? banner.slot : ''));

    return NextResponse.json({
      ...product,
      featuredInDuoSlot: slotValue,
      spotlightSlot: slotValue,
    });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message || 'Failed to fetch product' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    await connectDB();
    const body = await req.json();
    const { featureInDuoSlot, spotlightSlot, ...updateData } = body;

    const chosenSlot = spotlightSlot !== undefined ? spotlightSlot : featureInDuoSlot;

    const updatePayload: any = { ...updateData };
    if (updatePayload.price !== undefined && updatePayload.discountPrice !== undefined) {
      const mrp = Number(updatePayload.price);
      const disc = Number(updatePayload.discountPrice);
      updatePayload.discountPrice = disc > 0 && disc < mrp ? disc : 0;
    }
    if (chosenSlot !== undefined) {
      updatePayload.spotlightSlot = chosenSlot === 'none' || !chosenSlot ? 'none' : chosenSlot;
      updatePayload.featureInDuoSlot = chosenSlot === 'none' || !chosenSlot ? '' : chosenSlot;
    }

    // Auto-upload any Google Drive or external images to Cloudinary
    if (Array.isArray(updatePayload.images) && updatePayload.images.length > 0) {
      const cleanedImgs = await Promise.all(
        updatePayload.images.map(async (img: any) => {
          const rawUrl = typeof img === 'string' ? img : img?.url;
          if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
          const cUrl = await uploadUrlToCloudinary(rawUrl);
          if (!cUrl || !cUrl.trim()) return null;
          return {
            url: cUrl.trim(),
            alt: (typeof img === 'object' && img?.alt) ? img.alt : `${updatePayload.name || 'Product'} photo`,
          };
        })
      );
      updatePayload.images = cleanedImgs.filter(Boolean);
    }

    if (Array.isArray(updatePayload.colorVariants)) {
      updatePayload.colorVariants =
        updatePayload.colorVariants.length > 0
          ? await normalizeColorVariantsImages(
              updatePayload.colorVariants,
              updatePayload.name || 'Product'
            )
          : [];
    }

    if (updatePayload.stock === 0) {
      const existingDoc = await Product.findById(params.id);
      if (existingDoc) {
        if (!updatePayload.sizeAvailability && Array.isArray(existingDoc.sizeAvailability)) {
          updatePayload.sizeAvailability = existingDoc.sizeAvailability.map((s: any) => ({
            ...(s.toObject ? s.toObject() : s),
            isAvailable: false,
            stock: 0,
          }));
        }
        if (!updatePayload.colorVariants && Array.isArray(existingDoc.colorVariants)) {
          updatePayload.colorVariants = existingDoc.colorVariants.map((v: any) => ({
            ...(v.toObject ? v.toObject() : v),
            isAvailable: false,
            stock: 0,
          }));
        }
      }
    }

    const updatedProduct: any = await Product.findByIdAndUpdate(params.id, { $set: updatePayload }, { new: true, runValidators: true });

    if (!updatedProduct) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Sync to Homepage Duo Spotlight Banner
    const mockups = updatedProduct.spotlightMockups;
    const p1 = mockups?.mainUrl || (updatedProduct.images?.[0]?.url || '');
    const p2 = mockups?.thumbnailUrl || (updatedProduct.images?.[1]?.url || p1);
    const p3 = mockups?.lifestyleUrl || (updatedProduct.images?.[2]?.url || p1);

    const activeSlot = updatePayload.spotlightSlot;

    if (activeSlot === 'duo_product_1' || activeSlot === 'duo_product_2') {
      // Clear this slot from any other product to avoid collision
      await Product.updateMany(
        { _id: { $ne: updatedProduct._id }, spotlightSlot: activeSlot },
        { $set: { spotlightSlot: 'none', featureInDuoSlot: '' } }
      );

      await Banner.findOneAndUpdate(
        { slot: activeSlot },
        {
          $set: {
            productId: updatedProduct._id.toString(),
            title: updatedProduct.name,
            price:
              updatedProduct.discountPrice && updatedProduct.discountPrice > 0 && updatedProduct.discountPrice < updatedProduct.price
                ? updatedProduct.discountPrice
                : updatedProduct.price,
            originalPrice:
              updatedProduct.discountPrice && updatedProduct.discountPrice > 0 && updatedProduct.discountPrice < updatedProduct.price
                ? updatedProduct.price
                : 0,
            linkUrl: `/products/${updatedProduct.slug || updatedProduct._id}`,
            imageUrl: p1,
            thumbnailUrl: p2,
            lifestyleUrl: p3,
            sizes: updatedProduct.sizes || ['6', '7', '8', '9', '10', '11'],
            isActive: true,
          },
        },
        { upsert: true }
      );
    } else if (activeSlot === 'none') {
      await Banner.updateMany(
        { productId: params.id, slot: { $in: ['duo_product_1', 'duo_product_2'] } },
        { $set: { productId: '' } }
      );
    } else {
      // Auto-sync any existing banner that features this product
      await Banner.updateMany(
        {
          $or: [
            { productId: params.id },
            { linkUrl: `/products/${updatedProduct.slug}` },
          ],
          slot: { $in: ['duo_product_1', 'duo_product_2'] },
        },
        {
          $set: {
            title: updatedProduct.name,
            price:
              updatedProduct.discountPrice && updatedProduct.discountPrice > 0 && updatedProduct.discountPrice < updatedProduct.price
                ? updatedProduct.discountPrice
                : updatedProduct.price,
            originalPrice:
              updatedProduct.discountPrice && updatedProduct.discountPrice > 0 && updatedProduct.discountPrice < updatedProduct.price
                ? updatedProduct.price
                : 0,
            linkUrl: `/products/${updatedProduct.slug || updatedProduct._id}`,
            imageUrl: p1,
            thumbnailUrl: p2,
            lifestyleUrl: p3,
            sizes: updatedProduct.sizes,
          },
        }
      );
    }

    await invalidateCache('admin:dashboard:stats');
    return NextResponse.json({ success: true, product: updatedProduct });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message || 'Failed to update product' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    await connectDB();
    const deleted = await Product.findByIdAndDelete(params.id);
    if (!deleted) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    await invalidateCache('admin:dashboard:stats');
    return NextResponse.json({ success: true, message: 'Product deleted' });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message || 'Failed to delete product' }, { status: 500 });
  }
}
