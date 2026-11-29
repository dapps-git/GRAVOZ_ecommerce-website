'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import RecommendationStrip from '@/components/RecommendationStrip';
import { trackEvent, recordColorTaste } from '@/lib/userBehavior';
import { optimizeCloudinaryUrl, isDirectCdnUrl } from '@/lib/cloudinaryUrl';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';
import { useUser } from '@/context/UserContext';
import {
  ChevronLeft,
  ChevronRight,
  Star,
  Ruler,
  Plus,
  Minus,
  Check,
  Truck,
  ShieldCheck,
  RotateCcw,
  X,
  Maximize2,
  AlertCircle,
  Heart,
  ZoomIn,
  PackagePlus,
  Sparkles
} from 'lucide-react';

interface ProductImage {
  url: string;
  alt: string;
}

export interface ProductSizeItem {
  size: string;
  isAvailable: boolean;
  stock?: number;
}

export interface ColorVariant {
  id?: string;
  name: string;
  colorCode?: string;
  imageUrl?: string;
  images?: ProductImage[];
  sizes?: ProductSizeItem[];
  stock?: number;
  isAvailable?: boolean;
}

interface ProductDetails {
  _id: string;
  name: string;
  brand: string;
  price: number;
  originalPrice: number;
  rating: number;
  reviewsCount: number;
  targetAudience: string;
  subCategory: string;
  itemType?: string;
  stock: number;
  sizes: string[];
  sizeAvailability?: ProductSizeItem[];
  colors: string[];
  colorVariants?: ColorVariant[];
  images: ProductImage[];
  description: string;
  features?: string;
  material?: string;
  ageRange?: string;
  occasion?: string;
  strapType?: string;
  closureType?: string;
  shoeType?: string;
  manufacturer?: string;
  additionalInfo: Record<string, string>;
  shippingAndReturn: Record<string, string>;
  isBestSeller?: boolean;
  isTopSeller?: boolean;
  isFeatured?: boolean;
  isLatest?: boolean;
  badge?: string;
  noReturnRefundExchange?: boolean;
  status?: string;
  seo?: {
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string[];
    slug?: string;
  };
  addons?: any[];
}

const EMPTY_PRODUCT: ProductDetails = {
  _id: '',
  name: '',
  brand: '',
  price: 0,
  originalPrice: 0,
  rating: 0,
  reviewsCount: 0,
  targetAudience: '',
  subCategory: '',
  stock: 0,
  status: 'active',
  sizes: [],
  sizeAvailability: [],
  colors: [],
  colorVariants: [],
  images: [],
  description: '',
  features: '',
  material: '',
  ageRange: '',
  occasion: '',
  strapType: '',
  closureType: '',
  shoeType: '',
  manufacturer: '',
  additionalInfo: {},
  shippingAndReturn: {},
};

// Add-on product interface
interface AddonItem {
  _id: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  sku: string;
  stock: number;
  applicableCategories: string[];
}

export interface ProductDetailClientProps {
  initialProduct?: any | null;
  initialReviews?: any[];
  initialAvgRating?: number;
  initialAddons?: AddonItem[];
  hasServerData?: boolean;
}

const prewarmedImageUrls = new Set<string>();

function prewarmVariantImageUrls(urls: Array<string | undefined | null>) {
  if (typeof window === 'undefined') return;
  for (const rawUrl of urls) {
    if (!rawUrl || rawUrl.includes('placeholder.svg')) continue;
    const heroUrl = optimizeCloudinaryUrl(rawUrl, 1000);
    if (!prewarmedImageUrls.has(heroUrl)) {
      prewarmedImageUrls.add(heroUrl);
      const img = new window.Image();
      img.decoding = 'async';
      img.src = heroUrl;
    }
    const thumbUrl = optimizeCloudinaryUrl(rawUrl, 240);
    if (!prewarmedImageUrls.has(thumbUrl)) {
      prewarmedImageUrls.add(thumbUrl);
      const thumbImg = new window.Image();
      thumbImg.decoding = 'async';
      thumbImg.src = thumbUrl;
    }
  }
}

function getInitialVariantSelections(p?: any) {
  let size = '9';
  let color = 'Tan';
  let heroImage: string | null = null;
  let variantImages: ProductImage[] | null = null;
  let variantSizes: ProductSizeItem[] | null = null;

  if (!p) return { size, color, heroImage, variantImages, variantSizes };

  if (Array.isArray(p.sizeAvailability) && p.sizeAvailability.length > 0) {
    const firstAvail = p.sizeAvailability.find((s: ProductSizeItem) => s.isAvailable);
    size = firstAvail ? firstAvail.size : p.sizeAvailability[0].size;
  } else if (Array.isArray(p.sizes) && p.sizes.length > 0) {
    size = p.sizes[0];
  }

  if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
    const firstVariant = p.colorVariants[0];
    color = firstVariant.name;
    if (Array.isArray(firstVariant.images) && firstVariant.images.length > 0) {
      variantImages = firstVariant.images;
    } else if (firstVariant.imageUrl) {
      heroImage = firstVariant.imageUrl;
    }
    if (Array.isArray(firstVariant.sizes) && firstVariant.sizes.length > 0) {
      variantSizes = firstVariant.sizes;
      const firstAvailSz = firstVariant.sizes.find((s: ProductSizeItem) => s.isAvailable) || firstVariant.sizes[0];
      if (firstAvailSz) size = firstAvailSz.size;
    }
  } else if (Array.isArray(p.colors) && p.colors.length > 0) {
    color = p.colors[0];
  }

  return { size, color, heroImage, variantImages, variantSizes };
}

export default function ProductDetailClient({
  initialProduct = null,
  initialReviews = [],
  initialAvgRating = 0,
  initialAddons = [],
  hasServerData = false,
}: ProductDetailClientProps = {}) {
  const params = useParams();
  const router = useRouter();
  const { isLoggedIn } = useUser();
  const productId = (params?.id as string) || 'p1';

  const { addToCart } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();

  const initialSel = React.useMemo(
    () => (hasServerData && initialProduct ? getInitialVariantSelections(initialProduct) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialProduct?._id, hasServerData]
  );

  const [product, setProduct] = useState<ProductDetails>(
    hasServerData && initialProduct ? initialProduct : EMPTY_PRODUCT
  );
  const [loading, setLoading] = useState<boolean>(!(hasServerData && initialProduct));

  // Add-ons state
  const [addons, setAddons] = useState<AddonItem[]>(
    hasServerData && Array.isArray(initialAddons) ? initialAddons : []
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<Set<string>>(new Set());
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [selectedSize, setSelectedSize] = useState<string>(initialSel?.size || '9');
  const [selectedColor, setSelectedColor] = useState<string>(initialSel?.color || 'Tan');
  const [activeHeroImage, setActiveHeroImage] = useState<string | null>(initialSel?.heroImage || null);
  const [activeColorVariantImages, setActiveColorVariantImages] = useState<ProductImage[] | null>(
    initialSel?.variantImages || null
  );
  const [activeColorVariantSizes, setActiveColorVariantSizes] = useState<ProductSizeItem[] | null>(
    initialSel?.variantSizes || null
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [openAccordions, setOpenAccordions] = useState<{ [key: string]: boolean }>({
    description: true,
    additionalInfo: false,
    shippingAndReturn: false,
  });
  const [activeTab, setActiveTab] = useState<'description' | 'features' | 'details' | 'shipping'>('description');
  const [isSizeChartOpen, setIsSizeChartOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Reviews State (100% dynamic from DB)
  const [reviews, setReviews] = useState<any[]>(hasServerData ? initialReviews : []);
  const [avgRating, setAvgRating] = useState<number>(hasServerData ? initialAvgRating : 0);
  const [isReviewFormOpen, setIsReviewFormOpen] = useState<boolean>(false);
  const [reviewName, setReviewName] = useState<string>('');
  const [reviewEmail, setReviewEmail] = useState<string>('');
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);

  // Zoom feature states
  const [isZooming, setIsZooming] = useState<boolean>(false);
  const [zoomPosition, setZoomPosition] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);
  const mainImageRef = useRef<HTMLDivElement>(null);

  // Mobile Touch Swipe States for Smooth Product Image Sliding
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const [isSwiping, setIsSwiping] = useState<boolean>(false);
  const touchStartXRef = useRef<number>(0);
  const touchStartYRef = useRef<number>(0);
  const touchCurrentXRef = useRef<number>(0);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);

  const handleGalleryTouchStart = (e: React.TouchEvent) => {
    if (displayImages.length <= 1) return;
    setIsZooming(false);
    const touch = e.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    touchCurrentXRef.current = touch.clientX;
    isHorizontalSwipeRef.current = null;
    setIsSwiping(true);
  };

  const handleGalleryTouchMove = (e: React.TouchEvent) => {
    if (!isSwiping || displayImages.length <= 1) return;
    const touch = e.touches[0];
    touchCurrentXRef.current = touch.clientX;
    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaY = touch.clientY - touchStartYRef.current;

    if (isHorizontalSwipeRef.current === null) {
      if (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6) {
        isHorizontalSwipeRef.current = Math.abs(deltaX) > Math.abs(deltaY);
      }
    }

    if (isHorizontalSwipeRef.current) {
      let effectiveDelta = deltaX;
      if (
        (selectedImageIndex === 0 && deltaX > 0) ||
        (selectedImageIndex === displayImages.length - 1 && deltaX < 0)
      ) {
        effectiveDelta = deltaX * 0.32;
      }
      setSwipeOffset(effectiveDelta);
    }
  };

  const handleGalleryTouchEnd = () => {
    if (!isSwiping) return;
    setIsSwiping(false);
    const deltaX = touchCurrentXRef.current - touchStartXRef.current;
    const threshold = 35; // px swipe sensitivity threshold

    if (isHorizontalSwipeRef.current && Math.abs(deltaX) > threshold) {
      if (deltaX < -threshold) {
        // Swiped Left -> Advance to next image
        setSelectedImageIndex((prev) => (prev < displayImages.length - 1 ? prev + 1 : 0));
        setActiveHeroImage(null);
      } else if (deltaX > threshold) {
        // Swiped Right -> Go to previous image
        setSelectedImageIndex((prev) => (prev > 0 ? prev - 1 : displayImages.length - 1));
        setActiveHeroImage(null);
      }
    }

    setSwipeOffset(0);
    isHorizontalSwipeRef.current = null;
  };

  const fetchReviews = (id: string) => {
    fetch(`/api/reviews?productId=${encodeURIComponent(id)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.reviews && Array.isArray(data.reviews)) {
          const sorted = [...data.reviews].sort((a: any, b: any) => {
            if (b.rating !== a.rating) return b.rating - a.rating;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          });
          setReviews(sorted);
          if (data.avgRating) setAvgRating(data.avgRating);
        }
      })
      .catch(() => {});
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewEmail || !reviewRating) {
      showToast('Please provide your email and a star rating');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product._id || productId,
          customerName: reviewName || 'Verified Customer',
          customerEmail: reviewEmail,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('Thank you! Your review has been submitted.');
        setReviewComment('');
        setIsReviewFormOpen(false);
        fetchReviews(product._id || productId);
      } else {
        showToast(data.error || 'Failed to submit review');
      }
    } catch {
      showToast('Failed to submit review. Please try again.');
    } finally {
      setSubmittingReview(false);
    }
  };

  useEffect(() => {
    if (hasServerData && initialProduct) {
      const initialColor = Array.isArray(initialProduct.colorVariants) && initialProduct.colorVariants.length > 0
        ? initialProduct.colorVariants[0].name
        : (initialProduct.colors?.[0] || 'Tan');

      trackEvent({
        type: 'view',
        productId: initialProduct._id,
        productName: initialProduct.name,
        selectedColor: initialColor,
        colors: initialProduct.colors || (initialColor ? [initialColor] : []),
        subCategory: initialProduct.subCategory || '',
        targetAudience: initialProduct.targetAudience || '',
        price: initialProduct.price,
      });

      try {
        localStorage.removeItem('gravoz_recently_viewed');
        localStorage.removeItem('gravoz_behavior');
      } catch {
        // ignore
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    fetchReviews(productId);
    fetch(`/api/products/${encodeURIComponent(productId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.product) {
          setProduct(data.product);

          // Find first available size
          if (Array.isArray(data.product.sizeAvailability) && data.product.sizeAvailability.length > 0) {
            const firstAvail = data.product.sizeAvailability.find((s: ProductSizeItem) => s.isAvailable);
            setSelectedSize(firstAvail ? firstAvail.size : data.product.sizeAvailability[0].size);
          } else if (data.product.sizes?.length > 0) {
            setSelectedSize(data.product.sizes[0]);
          }

          // Initialize selected color and its images/sizes
          if (Array.isArray(data.product.colorVariants) && data.product.colorVariants.length > 0) {
            const firstVariant = data.product.colorVariants[0];
            setSelectedColor(firstVariant.name);
            if (Array.isArray(firstVariant.images) && firstVariant.images.length > 0) {
              setActiveColorVariantImages(firstVariant.images);
              setSelectedImageIndex(0);
            } else if (firstVariant.imageUrl) {
              setActiveHeroImage(firstVariant.imageUrl);
            }
            if (Array.isArray(firstVariant.sizes) && firstVariant.sizes.length > 0) {
              setActiveColorVariantSizes(firstVariant.sizes);
              const firstAvailSz = firstVariant.sizes.find((s: ProductSizeItem) => s.isAvailable) || firstVariant.sizes[0];
              if (firstAvailSz) setSelectedSize(firstAvailSz.size);
            }
          } else if (data.product.colors?.length > 0) {
            setSelectedColor(data.product.colors[0]);
          }

          // ── Track product view for personalized recommendations & taste sensing ──
          const initialColor = Array.isArray(data.product.colorVariants) && data.product.colorVariants.length > 0
            ? data.product.colorVariants[0].name
            : (data.product.colors?.[0] || 'Tan');

          trackEvent({
            type: 'view',
            productId: data.product._id,
            productName: data.product.name,
            selectedColor: initialColor,
            colors: data.product.colors || (initialColor ? [initialColor] : []),
            subCategory: data.product.subCategory || '',
            targetAudience: data.product.targetAudience || '',
            price: data.product.price,
          });

          // Clear any stored recently viewed data to respect user privacy
          try {
            localStorage.removeItem('gravoz_recently_viewed');
            localStorage.removeItem('gravoz_behavior');
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load product details:', err);
      })
      .finally(() => setLoading(false));
  }, [productId, hasServerData, initialProduct]);

  // ── Fetch or assign add-ons for this specific product ─────────────────────
  useEffect(() => {
    if (!product._id) return;
    if (hasServerData && addons.length > 0) return;

    // If product has specific addons ticked by admin, use those!
    if (Array.isArray(product.addons) && product.addons.length > 0) {
      const validAddons = product.addons.filter((a: any) => typeof a === 'object' && a !== null && a._id && a.isActive !== false);
      if (validAddons.length > 0) {
        setAddons(validAddons);
        return;
      }
    }

    // Otherwise fallback to active master addons
    fetch('/api/addons?category=all')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.addons)) {
          setAddons(data.addons);
        }
      })
      .catch(() => {
        // silent — add-ons are optional
      });
  }, [product._id, product.addons, hasServerData, addons.length]);

  // ── Dynamically update page title & meta description for SEO ──
  useEffect(() => {
    if (product?.name) {
      const pageTitle = product.seo?.metaTitle || `${product.name} | GRAVOZ Handcrafted Footwear`;
      document.title = pageTitle;
      
      const metaDescription = product.seo?.metaDescription || product.description || `Buy ${product.name} on GRAVOZ. Handcrafted comfort footwear with fast dispatch and easy returns.`;
      let metaDescEl = document.querySelector('meta[name="description"]');
      if (!metaDescEl) {
        metaDescEl = document.createElement('meta');
        metaDescEl.setAttribute('name', 'description');
        document.head.appendChild(metaDescEl);
      }
      metaDescEl.setAttribute('content', metaDescription);

      if (product.seo?.keywords?.length) {
        let metaKeywordsEl = document.querySelector('meta[name="keywords"]');
        if (!metaKeywordsEl) {
          metaKeywordsEl = document.createElement('meta');
          metaKeywordsEl.setAttribute('name', 'keywords');
          document.head.appendChild(metaKeywordsEl);
        }
        metaKeywordsEl.setAttribute('content', product.seo.keywords.join(', '));
      }
    }
  }, [product]);

  useEffect(() => {
    if (!Array.isArray(product.colorVariants) || product.colorVariants.length === 0) return;
    const urls: Array<string | undefined> = [];
    for (const variant of product.colorVariants) {
      if (variant.imageUrl) urls.push(variant.imageUrl);
      if (Array.isArray(variant.images)) {
        for (const img of variant.images) {
          if (img?.url) urls.push(img.url);
        }
      }
    }
    prewarmVariantImageUrls(urls);
  }, [product._id, product.colorVariants]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!mainImageRef.current) return;
    // Only track zoom on pointer devices supporting hover
    if (typeof window !== 'undefined' && window.matchMedia && !window.matchMedia('(hover: hover)').matches) {
      return;
    }
    const { left, top, width, height } = mainImageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - left) / width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - top) / height) * 100));
    setZoomPosition({ x, y });
  };

  const toggleAccordion = (key: string) => {
    setOpenAccordions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleShare = (platform: 'facebook' | 'whatsapp' | 'instagram' | 'copy') => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    const text = `Check out ${product.name} on GRAVOZ: ${url}`;

    if (platform === 'facebook') {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank');
    } else if (platform === 'whatsapp') {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    } else if (platform === 'instagram') {
      navigator.clipboard.writeText(url);
      showToast('Link copied to clipboard! Share on Instagram.');
    } else {
      navigator.clipboard.writeText(url);
      showToast('Product link copied to clipboard!');
    }
  };

  // All images for gallery — switches to active color variant's images if available
  const displayImages = activeColorVariantImages && activeColorVariantImages.length > 0
    ? activeColorVariantImages
    : product.images && product.images.length > 0 
    ? product.images 
    : [{ url: '/products/placeholder.svg', alt: product.name || 'Product image' }];

  const activeImage = displayImages[selectedImageIndex] || displayImages[0];
  const heroPhotoUrl = activeHeroImage || activeImage?.url || '/products/placeholder.svg';

  // Color variants list
  const activeColorVariants: ColorVariant[] = 
    Array.isArray(product.colorVariants) && product.colorVariants.length > 0
      ? product.colorVariants
      : Array.isArray(product.colors) && product.colors.length > 0
      ? product.colors.map((c) => ({
          name: c,
          colorCode: 
            c.toLowerCase() === 'black' ? '#1a1a1a' :
            c.toLowerCase() === 'brown' ? '#4a2c11' :
            c.toLowerCase() === 'tan' ? '#c28b57' :
            c.toLowerCase() === 'olive' ? '#556b2f' :
            c.toLowerCase() === 'pink' ? '#f4a6b8' :
            c.toLowerCase() === 'white' ? '#f8f8f8' :
            c.toLowerCase() === 'navy' ? '#1a2a40' :
            c.toLowerCase() === 'red' ? '#dc2626' : '#4a2c11',
          imageUrl: '',
          images: [],
          isAvailable: true,
        }))
      : [];

  const handleColorSelect = (variant: ColorVariant) => {
    setSelectedColor(variant.name);

    // 1. Photos for this color
    if (Array.isArray(variant.images) && variant.images.length > 0) {
      setActiveColorVariantImages(variant.images);
      setSelectedImageIndex(0);
      setActiveHeroImage(null);
    } else if (variant.imageUrl) {
      setActiveColorVariantImages(null);
      const baseImages = Array.isArray(product.images) ? product.images : [];
      const foundIndex = baseImages.findIndex((img) => img.url === variant.imageUrl);
      if (foundIndex >= 0) {
        setSelectedImageIndex(foundIndex);
        setActiveHeroImage(null);
      } else {
        setActiveHeroImage(variant.imageUrl);
        setSelectedImageIndex(0);
      }
    } else {
      setActiveColorVariantImages(null);
      setActiveHeroImage(null);
      setSelectedImageIndex(0);
    }

    // 2. Sizes & availability for this color
    if (Array.isArray(variant.sizes) && variant.sizes.length > 0) {
      setActiveColorVariantSizes(variant.sizes);
      const matching = variant.sizes.find((s) => s.size === selectedSize && s.isAvailable);
      if (!matching) {
        const firstAvail = variant.sizes.find((s) => s.isAvailable) || variant.sizes[0];
        if (firstAvail) setSelectedSize(firstAvail.size);
      }
    } else {
      setActiveColorVariantSizes(null);
    }

    // 3. Immediately sense user taste for this color variant
    recordColorTaste({
      productId: product._id,
      productName: product.name,
      color: variant.name,
      subCategory: product.subCategory,
      targetAudience: product.targetAudience,
      price: product.price,
    });

    showToast(`Color: ${variant.name}`);
  };

  // Normalized size availability array (color-specific if available, else product-level)
  const isProductInStock =
    (product.stock !== undefined ? product.stock > 0 : true) &&
    product.status !== 'inactive' &&
    product.status !== 'draft';

  const currentSizeList: ProductSizeItem[] = 
    activeColorVariantSizes && activeColorVariantSizes.length > 0
      ? activeColorVariantSizes
      : Array.isArray(product.sizeAvailability) && product.sizeAvailability.length > 0
      ? product.sizeAvailability
      : (product.sizes || []).map((s) => ({ size: s, isAvailable: isProductInStock }));

  const currentSelectedSizeObj = currentSizeList.find((s) => s.size === selectedSize);
  const selectedVariantObj = activeColorVariants.find(
    (v) => (v.name || '').trim().toLowerCase() === (selectedColor || '').trim().toLowerCase()
  );
  const isCurrentColorAvailable = selectedVariantObj
    ? selectedVariantObj.isAvailable !== false && (selectedVariantObj.stock === undefined || selectedVariantObj.stock > 0)
    : true;
  const isCurrentSizeAvailable = isProductInStock && isCurrentColorAvailable && (currentSelectedSizeObj ? currentSelectedSizeObj.isAvailable : true);


  return (
    <div className="min-h-screen bg-white text-[#030303] font-sans flex flex-col justify-between selection:bg-[#F37021]/20 selection:text-[#F37021]">
      {/* 1. Global Navigation Header */}
      <Header />

      {/* Loading Skeleton */}
      {loading ? (
        <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-6 md:px-10 lg:px-12 py-6 space-y-8 animate-pulse">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
            <div className="lg:col-span-6 space-y-3">
              <div className="w-full aspect-square rounded-2xl bg-slate-100" />
              <div className="flex gap-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="w-16 h-16 rounded-xl bg-slate-100" />
                ))}
              </div>
            </div>
            <div className="lg:col-span-6 space-y-4">
              <div className="h-8 bg-slate-100 rounded w-3/4" />
              <div className="h-6 bg-slate-100 rounded w-1/4" />
              <div className="h-24 bg-slate-100 rounded" />
              <div className="h-10 bg-slate-100 rounded w-1/2" />
            </div>
          </div>
        </main>
      ) : !product._id ? (
        /* Product Not Found */
        <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 py-20 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Product Not Found</h1>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            The product you are looking for may have been removed, renamed, or is currently unpublished.
          </p>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#030303] text-white text-xs font-semibold hover:bg-[#F37021] transition-colors"
          >
            Browse All Products
          </Link>
        </main>
      ) : (
        /* 2. Main Product Container (Tight, compact, fits in one screen) */
        <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-6 md:px-10 lg:px-12 py-3 sm:py-6 space-y-8">

          {/* ── Breadcrumb Navigation (Clean Single-Line Mobile View) ── */}
          <nav className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-[#667085] font-poppins mb-1.5 overflow-x-auto scrollbar-none whitespace-nowrap py-1">
            <Link href="/" className="hover:text-[#171717] transition-colors whitespace-nowrap">Home</Link>
            <span className="text-[#98A2B3]">&gt;</span>
            <Link href={`/products?category=${encodeURIComponent(product.targetAudience || 'Men')}`} className="hover:text-[#171717] transition-colors whitespace-nowrap">
              {product.targetAudience || 'Men'}
            </Link>
            <span className="text-[#98A2B3]">&gt;</span>
            <Link href={`/products?subCategory=${encodeURIComponent(product.subCategory || 'Casual Shoes')}`} className="hover:text-[#171717] transition-colors whitespace-nowrap">
              {product.subCategory || 'Casual Shoes'}
            </Link>
            <span className="text-[#98A2B3]">&gt;</span>
            <span className="text-[#F37021] font-semibold truncate max-w-[160px] sm:max-w-xs whitespace-nowrap">{product.name}</span>
          </nav>

          {/* ── Product Split Layout (Desktop 2-Col | Mobile Stacked) ── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">

            {/* ═════════════════════════════════════════════════════════════════ */}
            {/* LEFT SECTION: Main Image (Compact) + Aligned Thumbnails Below     */}
            {/* ═════════════════════════════════════════════════════════════════ */}
            <div className="lg:col-span-6 flex flex-col gap-3">
              
              {/* 1. Main Product Image Box with Interactive Zoom Lens, Arrows & Real-Time Touch Swipe Sliding */}
              <div
                ref={mainImageRef}
                onMouseEnter={() => {
                  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: hover)').matches) {
                    setIsZooming(true);
                  }
                }}
                onMouseLeave={() => setIsZooming(false)}
                onMouseMove={handleMouseMove}
                onClick={() => setIsLightboxOpen(true)}
                onTouchStart={handleGalleryTouchStart}
                onTouchMove={handleGalleryTouchMove}
                onTouchEnd={handleGalleryTouchEnd}
                className="relative w-full aspect-square max-h-[420px] sm:max-h-[450px] rounded-2xl overflow-hidden bg-[#F3F3F3] border border-[#E5E5E5] shadow-2xs cursor-crosshair group select-none flex items-center justify-center touch-pan-y"
              >
                {/* Product Badge: BEST SELLER */}
                {(product.badge || product.isBestSeller || product.isTopSeller || product.isLatest || true) && (
                  <div className="absolute top-3 left-3 z-10 pointer-events-none">
                    <span className="px-2.5 py-0.5 rounded-none text-[8px] sm:text-[9px] font-normal tracking-[0.08em] uppercase bg-[#FFF3EB] text-[#D95B10] border border-[#FAD4BC]">
                      {product.badge || (product.isBestSeller ? 'BEST SELLER' : product.isTopSeller ? 'TOP SELLER' : product.isLatest ? 'NEW' : 'BEST SELLER')}
                    </span>
                  </div>
                )}

                {/* Heart Wishlist Button at Top-Right */}
                <button
                  type="button"
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    setIsZooming(false);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsZooming(false);
                    toggleWishlist({
                      productId: product._id,
                      title: product.name,
                      price: product.price,
                      imageUrl: displayImages[0]?.url || '/products/placeholder.svg',
                    });
                    showToast(isInWishlist(product._id) ? 'Removed from Wishlist' : 'Added to Wishlist!');
                  }}
                  title="Save to Wishlist"
                  className={`absolute top-3 right-3 z-20 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/95 hover:bg-white backdrop-blur-xs border border-white/80 flex items-center justify-center shadow-xs transition-all duration-200 active:scale-90 cursor-pointer ${
                    isInWishlist(product._id) ? 'text-rose-500' : 'text-slate-700 hover:text-rose-500'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isInWishlist(product._id) ? 'fill-rose-500 text-rose-500' : ''}`} />
                </button>

                {/* Previous Image Arrow */}
                <button
                  type="button"
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    setIsZooming(false);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsZooming(false);
                    setSelectedImageIndex((prev) => (prev > 0 ? prev - 1 : displayImages.length - 1));
                    setActiveHeroImage(null);
                  }}
                  title="Previous image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 hover:bg-white text-slate-800 flex items-center justify-center shadow-sm transition-all z-20 cursor-pointer opacity-90 hover:opacity-100 active:scale-95"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {/* Next Image Arrow */}
                <button
                  type="button"
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    setIsZooming(false);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsZooming(false);
                    setSelectedImageIndex((prev) => (prev < displayImages.length - 1 ? prev + 1 : 0));
                    setActiveHeroImage(null);
                  }}
                  title="Next image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 hover:bg-white text-slate-800 flex items-center justify-center shadow-sm transition-all z-20 cursor-pointer opacity-90 hover:opacity-100 active:scale-95"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                {/* Smooth Sliding Image Carousel Track with Real-Time Touch Drag & Spring Transition */}
                <div
                  className="flex h-full w-full will-change-transform"
                  style={{
                    transform: `translate3d(calc(-${selectedImageIndex * 100}% + ${swipeOffset}px), 0, 0)`,
                    transition: isSwiping ? 'none' : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  {displayImages.map((img, idx) => {
                    const isSelected = idx === selectedImageIndex;
                    const rawImgSrc = activeHeroImage && isSelected ? activeHeroImage : img.url || '/products/placeholder.svg';
                    const imgSrc = optimizeCloudinaryUrl(rawImgSrc, 1000);
                    return (
                      <div
                        key={`${img.url || idx}-${idx}`}
                        className="relative w-full h-full flex-shrink-0"
                      >
                        <Image
                          src={imgSrc}
                          alt={img.alt || product.name}
                          fill
                          unoptimized={isDirectCdnUrl(imgSrc)}
                          priority={idx === 0}
                          loading={idx === 0 ? undefined : 'lazy'}
                          sizes="(max-width: 1024px) 100vw, 50vw"
                          className="object-cover object-center pointer-events-none select-none"
                          style={
                            isSelected && isZooming
                              ? {
                                  transform: 'scale(1.85)',
                                  transformOrigin: `${zoomPosition.x}% ${zoomPosition.y}%`,
                                }
                              : {
                                  transform: 'scale(1)',
                                  transformOrigin: 'center center',
                                }
                          }
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Mobile Slide Indicator Dots */}
                {displayImages.length > 1 && (
                  <div className="sm:hidden absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-xs pointer-events-auto">
                    {displayImages.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedImageIndex(idx);
                          setActiveHeroImage(null);
                        }}
                        aria-label={`Photo ${idx + 1}`}
                        className={`transition-all duration-300 rounded-full cursor-pointer ${
                          idx === selectedImageIndex
                            ? 'w-4 h-1.5 bg-white'
                            : 'w-1.5 h-1.5 bg-white/50'
                        }`}
                      />
                    ))}
                  </div>
                )}

                {/* Zoom Prompt Button at Bottom-Right */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsLightboxOpen(true);
                  }}
                  className="hidden sm:flex absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-white/90 backdrop-blur-xs text-slate-800 text-xs font-semibold items-center gap-1.5 shadow-xs hover:bg-white transition-all cursor-pointer z-20"
                >
                  <ZoomIn className="w-3.5 h-3.5 text-slate-600" />
                  <span>Zoom</span>
                </button>
              </div>

              {/* 2. Compact Thumbnail Selector with Left & Right Arrow Controls */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsZooming(false);
                    setSelectedImageIndex((prev) => (prev > 0 ? prev - 1 : displayImages.length - 1));
                    setActiveHeroImage(null);
                  }}
                  className="w-7 h-7 rounded-full border border-[#E5E5E5] hover:bg-[#FFF3EB] text-slate-600 flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
                  title="Previous thumbnail"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-2.5 overflow-x-auto py-1 scrollbar-none flex-1">
                  {displayImages.map((img, idx) => {
                    const isCurrent = (activeHeroImage === null && selectedImageIndex === idx) || activeHeroImage === img.url;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setIsZooming(false);
                          setSelectedImageIndex(idx);
                          setActiveHeroImage(null);
                        }}
                        className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden flex-shrink-0 bg-[#F3F3F3] transition-all cursor-pointer ${
                          isCurrent
                            ? 'border-2 border-[#F37021] ring-2 ring-[#F37021]/20 scale-105 shadow-xs'
                            : 'border border-[#E5E5E5] opacity-75 hover:opacity-100 hover:border-slate-400'
                        }`}
                      >
                        <Image
                          src={optimizeCloudinaryUrl(img.url, 240)}
                          alt={img.alt || `Photo ${idx + 1}`}
                          fill
                          unoptimized={isDirectCdnUrl(img.url)}
                          loading="lazy"
                          sizes="64px"
                          className="object-cover"
                        />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedImageIndex((prev) => (prev < displayImages.length - 1 ? prev + 1 : 0));
                    setActiveHeroImage(null);
                  }}
                  className="w-7 h-7 rounded-full border border-[#E5E5E5] hover:bg-[#FFF3EB] text-slate-600 flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
                  title="Next thumbnail"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>


            {/* ═════════════════════════════════════════════════════════════════ */}
            {/* RIGHT SECTION: Info, Pricing, Sizes, Options, Actions & Buy       */}
            {/* ═════════════════════════════════════════════════════════════════ */}
            <div className="lg:col-span-6 flex flex-col gap-4 font-poppins">

              {/* Product Title + Star Rating (H4 Medium 20px / 28px) */}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[20px] sm:text-[22px] font-medium text-[#111111] tracking-[0.02em] uppercase leading-[28px]">
                    {product.name}
                  </h1>
                  {product.noReturnRefundExchange && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-[#FFF1E0] text-[#92400E] border border-[#F5C78E] uppercase tracking-wider shadow-2xs">
                      No Return / Exchange
                    </span>
                  )}
                </div>
                {reviews.length > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-0.5">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${
                            i < Math.min(5, Math.max(1, Math.round(Number(avgRating))))
                              ? 'text-[#F37021] fill-[#F37021]'
                              : 'text-slate-200 fill-slate-200'
                          }`}
                          strokeWidth={1.5}
                        />
                      ))}
                    </div>
                    <span className="text-[13px] text-[#555555] font-normal">
                      {Number(avgRating).toFixed(1)} ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  </div>
                )}
              </div>

              {/* Price Line (Price 28–32px SemiBold 600) */}
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-[28px] sm:text-[32px] font-semibold text-[#111111] leading-[36px]">
                    ₹{product.price}
                  </span>
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-[16px] text-[#888888] line-through">
                      ₹{product.originalPrice}
                    </span>
                  )}
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-[12px] font-medium text-[#22C55E] bg-[#E8F8EE] px-2 py-0.5 rounded">
                      {Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)}% OFF
                    </span>
                  )}
                </div>

                {/* Wishlist Pill */}
                <button
                  type="button"
                  onClick={() => {
                    toggleWishlist({
                      productId: product._id,
                      title: product.name,
                      price: product.price,
                      imageUrl: displayImages[0]?.url || '/products/placeholder.svg',
                    });
                    showToast(isInWishlist(product._id) ? 'Removed from Wishlist' : 'Added to Wishlist!');
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border transition-all cursor-pointer ${
                    isInWishlist(product._id)
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-white border-[#E5E5E5] text-[#555555] hover:border-[#F37021] hover:text-[#F37021]'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${isInWishlist(product._id) ? 'fill-rose-500 text-rose-500' : ''}`} strokeWidth={1.5} />
                  <span>{isInWishlist(product._id) ? 'Saved' : 'Wishlist'}</span>
                </button>
              </div>

              {/* Subtitle / Leather tag */}
              <div className="text-[14px] text-[#555555]">
                <span>{product.material || 'Genuine Full Grain Leather'}</span>
              </div>

              {/* Select a size section + Size Chart Link */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[14px] font-medium text-[#111111] block">
                    Select a size :
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsSizeChartOpen(true)}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#F37021] hover:underline cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5 text-[#F37021]" strokeWidth={1.5} /> Size Chart
                  </button>
                </div>

                {/* Size Buttons Row (Style Guide rounded-md border) */}
                <div className="flex flex-wrap items-center gap-2">
                  {currentSizeList.map((item) => {
                    const isSelected = selectedSize === item.size;
                    const isAvailable = item.isAvailable;

                    if (!isAvailable) {
                      return (
                        <button
                          key={item.size}
                          type="button"
                          disabled={true}
                          onClick={() => showToast(`Size ${item.size} is currently out of stock.`)}
                          title={`Size ${item.size} is Out of Stock`}
                          className="relative w-10 h-10 rounded-md border border-slate-200 bg-[#F7F7F7] text-slate-300 flex items-center justify-center text-[13px] font-normal cursor-not-allowed select-none line-through opacity-60"
                        >
                          {item.size}
                          <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span className="w-full h-px bg-slate-300 rotate-45 transform" />
                          </span>
                        </button>
                      );
                    }

                    return (
                      <button
                        key={item.size}
                        type="button"
                        onClick={() => setSelectedSize(item.size)}
                        className={`w-10 h-10 rounded-md border flex items-center justify-center text-[14px] transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#111111] bg-white text-[#111111] font-semibold ring-1 ring-[#111111] shadow-2xs'
                            : 'border-[#E5E5E5] bg-white text-[#111111] font-normal hover:border-[#111111]'
                        }`}
                      >
                        {item.size}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Low Stock / Out of Stock Availability Indicator */}
              {(!isProductInStock || (product.stock !== undefined && product.stock <= 0)) ? (
                <div className="inline-flex items-center gap-2 text-[12px] font-semibold rounded-lg px-3.5 py-2 bg-rose-50 border border-rose-200 text-rose-700 shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span>Out of Stock</span>
                </div>
              ) : product.stock !== undefined && product.stock > 0 && product.stock <= 5 ? (
                <div className={`inline-flex items-center gap-2 text-[12px] font-semibold rounded-lg px-3.5 py-2 shadow-2xs ${
                  product.stock <= 3
                    ? 'bg-rose-50 border border-rose-200 text-rose-700'
                    : 'bg-amber-50 border border-amber-200 text-amber-700'
                }`}>
                  <span className={`w-2 h-2 rounded-full animate-pulse flex-shrink-0 ${
                    product.stock <= 3 ? 'bg-rose-500' : 'bg-amber-500'
                  }`} />
                  <span>
                    {product.stock === 1 && 'Hurry! 1 left in stock!'}
                    {product.stock === 2 && 'Hurry! 2 left in stock!'}
                    {product.stock === 3 && 'Hurry! 3 left in stock!'}
                    {product.stock === 4 && 'Only 4 available'}
                    {product.stock === 5 && 'Only 5 available'}
                  </span>
                </div>
              ) : null}

              {/* Options : Color Swatches Row */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-2">
                  <label className="text-[14px] font-medium text-[#111111]">
                    Options :
                  </label>
                  <span className="text-[14px] font-medium text-[#F37021]">{selectedColor}</span>
                  <span className="text-[12px] text-[#888888]">({activeColorVariants.length} Colors)</span>
                </div>
                <div className="flex items-center gap-3">
                  {activeColorVariants.map((variant) => {
                    const isSelected = selectedColor.toLowerCase() === variant.name.toLowerCase();
                    const vName = (variant.name || '').trim().toLowerCase();
                    let swatchColor = variant.colorCode;

                    // If colorCode is #000000 or missing, map real leather tones based on name
                    if (!swatchColor || swatchColor === '#000000' || swatchColor === '#1a1a1a') {
                      if (vName.includes('tan')) swatchColor = '#C19A6B';
                      else if (vName.includes('dark brown')) swatchColor = '#4B3621';
                      else if (vName.includes('brown') || vName.includes('coffee')) swatchColor = '#8B4513';
                      else if (vName.includes('camel')) swatchColor = '#C19A6B';
                      else if (vName.includes('cognac')) swatchColor = '#9B4400';
                      else if (vName.includes('beige')) swatchColor = '#F5F5DC';
                      else if (vName.includes('burgundy')) swatchColor = '#800020';
                      else if (vName.includes('maroon')) swatchColor = '#800000';
                      else if (vName.includes('navy') || vName.includes('blue')) swatchColor = '#1E3A8A';
                      else if (vName.includes('white')) swatchColor = '#FFFFFF';
                      else if (vName.includes('grey') || vName.includes('gray')) swatchColor = '#808080';
                      else if (vName.includes('olive') || vName.includes('green')) swatchColor = '#556B2F';
                      else swatchColor = '#1C1C1C';
                    }

                    const isVariantOutOfStock = variant.isAvailable === false || (variant.stock !== undefined && variant.stock <= 0);

                    return (
                      <button
                        key={variant.name}
                        type="button"
                        onMouseEnter={() =>
                          prewarmVariantImageUrls([
                            variant.imageUrl,
                            ...(Array.isArray(variant.images) ? variant.images.map((i) => i?.url) : []),
                          ])
                        }
                        onClick={() => handleColorSelect(variant)}
                        title={`Color: ${variant.name}${isVariantOutOfStock ? ' (Out of Stock)' : ''}`}
                        className={`relative w-8 h-8 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                          isSelected
                            ? 'ring-2 ring-[#111111] ring-offset-2 scale-110 shadow-xs'
                            : 'hover:scale-105 opacity-85 hover:opacity-100'
                        } ${isVariantOutOfStock ? 'opacity-50' : ''}`}
                      >
                        <span
                          className="w-full h-full rounded-full border border-black/15 shadow-inner"
                          style={{ backgroundColor: swatchColor }}
                        />
                        {isVariantOutOfStock && (
                          <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span className="w-full h-0.5 bg-rose-600 rotate-45 transform rounded-full" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {!isCurrentColorAvailable && (
                  <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md mt-1 inline-block">
                    Color &quot;{selectedColor}&quot; is currently Out of Stock. Please select another color.
                  </p>
                )}
              </div>

              {/* Action Buttons Row: Quantity Pill + ADD TO CART (Primary) + BUY NOW (Outline) */}
              <div className="space-y-3 pt-2 font-poppins">
                
                {/* Quantity Selector Pill: < 1 > */}
                <div className={`flex items-center justify-between w-full h-[46px] px-4 rounded-[10px] bg-white border border-[#E5E5E5] text-[#171717] ${
                  !isCurrentSizeAvailable ? 'opacity-60 pointer-events-none' : ''
                }`}>
                  <button
                    type="button"
                    disabled={!isCurrentSizeAvailable}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="text-[#667085] hover:text-[#171717] font-bold text-base px-2 py-1 cursor-pointer transition-colors"
                  >
                    &lt;
                  </button>
                  <span className="text-[15px] font-semibold select-none">{isCurrentSizeAvailable ? quantity : 0}</span>
                  <button
                    type="button"
                    disabled={!isCurrentSizeAvailable}
                    onClick={() => setQuantity((q) => Math.min(product.stock || 10, q + 1))}
                    aria-label="Increase quantity"
                    className="text-[#667085] hover:text-[#171717] font-bold text-base px-2 py-1 cursor-pointer transition-colors"
                  >
                    &gt;
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  {/* ADD TO CART Button (Primary Button: #F37021) */}
                  <button
                    type="button"
                    disabled={!isCurrentSizeAvailable}
                    onClick={async () => {
                      if (!isCurrentColorAvailable) {
                        showToast(`Selected color "${selectedColor}" is out of stock. Please pick another color.`);
                        return;
                      }
                      if (!isCurrentSizeAvailable) {
                        showToast(
                          !isProductInStock
                            ? 'This product is currently out of stock.'
                            : 'Please choose an available size.'
                        );
                        return;
                      }
                      await addToCart({
                        productId: product._id,
                        title: product.name,
                        price: product.price,
                        originalPrice: product.originalPrice,
                        size: selectedSize,
                        quantity: quantity,
                        imageUrl: heroPhotoUrl,
                        color: selectedColor,
                        noReturnRefundExchange: Boolean(product.noReturnRefundExchange),
                      });
                      // Also add selected add-ons to cart
                      for (const addonId of selectedAddonIds) {
                        const addon = addons.find((a) => a._id === addonId);
                        if (addon) {
                          await addToCart({
                            productId: addon._id,
                            title: addon.name,
                            price: addon.price,
                            size: 'One Size',
                            quantity: 1,
                            imageUrl: addon.imageUrl || '/products/placeholder.svg',
                            isAddon: true,
                          });
                        }
                      }
                      const addonCount = selectedAddonIds.size;
                      showToast(`Added ${quantity} × ${product.name} (${selectedColor} / Size ${selectedSize})${addonCount > 0 ? ` + ${addonCount} add-on${addonCount > 1 ? 's' : ''}` : ''} to Bag!`);
                    }}
                    className={`w-full h-[46px] sm:h-[48px] px-3 sm:px-6 rounded-[10px] text-white text-[12px] sm:text-[14px] font-semibold uppercase tracking-wider shadow-xs transition-all flex items-center justify-center whitespace-nowrap cursor-pointer ${
                      isCurrentSizeAvailable
                        ? 'bg-[#F37021] hover:bg-[#D95B10]'
                        : 'bg-[#E5E5E5] text-[#98A2B3] cursor-not-allowed'
                    }`}
                  >
                    {!isProductInStock || (product.stock !== undefined && product.stock <= 0)
                      ? 'OUT OF STOCK'
                      : !isCurrentColorAvailable
                      ? `OUT OF STOCK (${(selectedColor || '').toUpperCase()})`
                      : isCurrentSizeAvailable
                      ? 'ADD TO CART'
                      : 'SIZE OUT OF STOCK'}
                  </button>

                  {/* BUY NOW Button (Outline Button: border #F37021 text #F37021) */}
                  <button
                    type="button"
                    disabled={!isCurrentSizeAvailable}
                    onClick={async () => {
                      if (!isCurrentColorAvailable) {
                        showToast(`Selected color "${selectedColor}" is out of stock. Please pick another color.`);
                        return;
                      }
                      if (!isCurrentSizeAvailable) {
                        showToast(
                          !isProductInStock
                            ? 'This product is currently out of stock.'
                            : 'Please choose an available size.'
                        );
                        return;
                      }
                      await addToCart({
                        productId: product._id,
                        title: product.name,
                        price: product.price,
                        originalPrice: product.originalPrice,
                        size: selectedSize,
                        quantity: quantity,
                        imageUrl: displayImages[0]?.url || '/products/placeholder.svg',
                        color: selectedColor || product.colors?.[0] || 'Tan',
                        noReturnRefundExchange: Boolean(product.noReturnRefundExchange),
                      });
                      // Also add selected add-ons to cart
                      for (const addonId of selectedAddonIds) {
                        const addon = addons.find((a) => a._id === addonId);
                        if (addon) {
                          await addToCart({
                            productId: addon._id,
                            title: addon.name,
                            price: addon.price,
                            size: 'One Size',
                            quantity: 1,
                            imageUrl: addon.imageUrl || '/products/placeholder.svg',
                            isAddon: true,
                          });
                        }
                      }

                      if (!isLoggedIn) {
                        showToast('Please sign in to complete your purchase.');
                        setTimeout(() => {
                          if (typeof window !== 'undefined') window.scrollTo(0, 0);
                          router.push('/login?redirect=/cart');
                        }, 700);
                        return;
                      }

                      if (typeof window !== 'undefined') window.scrollTo(0, 0);
                      showToast(`Proceeding to checkout for ${product.name} (Size: ${selectedSize})...`);
                      router.push('/checkout');
                    }}
                    className={`w-full h-[46px] sm:h-[48px] px-3 sm:px-6 rounded-[10px] text-[12px] sm:text-[14px] font-semibold uppercase tracking-wider transition-all flex items-center justify-center whitespace-nowrap cursor-pointer border ${
                      isCurrentSizeAvailable
                        ? 'border-[#F37021] text-[#F37021] bg-white hover:bg-[#FFF5EE]'
                        : 'border-[#E5E5E5] text-[#98A2B3] bg-[#FAFAFA] cursor-not-allowed'
                    }`}
                  >
                    {!isProductInStock || (product.stock !== undefined && product.stock <= 0)
                      ? 'OUT OF STOCK'
                      : !isCurrentColorAvailable
                      ? `OUT OF STOCK (${(selectedColor || '').toUpperCase()})`
                      : 'BUY NOW'}
                  </button>
                </div>
              </div>

              {/* ── Add-Ons Section ("Complete the look") ───────────────────────── */}
              {addons.length > 0 && (
                <div className="bg-[#F7F7F7] border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs font-poppins">
                  {/* Header */}
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#F37021] fill-[#F37021] flex-shrink-0" />
                      <h4 className="text-[15px] sm:text-[16px] font-bold text-[#1E293B] tracking-tight">
                        Complete the look
                      </h4>
                      <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#FFE6D5] text-[#F37021] rounded-full">
                        OPTIONAL ADD-ONS
                      </span>
                    </div>
                    <p className="text-[12px] sm:text-[12.5px] text-[#71717A] mt-1 leading-snug">
                      Add these essentials to keep your shoes looking great for longer.
                    </p>
                  </div>

                  {/* Add-On Items */}
                  <div className="space-y-2.5 pt-0.5">
                    {addons.map((addon) => {
                      const isSelected = selectedAddonIds.has(addon._id);
                      return (
                        <div
                          key={addon._id}
                          onClick={() => {
                            setSelectedAddonIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(addon._id)) {
                                next.delete(addon._id);
                              } else {
                                next.add(addon._id);
                              }
                              return next;
                            });
                          }}
                          className={`w-full flex items-center justify-between gap-3 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border transition-all cursor-pointer select-none bg-white ${
                            isSelected
                              ? 'border-[#F37021] ring-1 ring-[#F37021] shadow-2xs'
                              : 'border-[#EAEAEA] hover:border-[#D4D4D4] shadow-2xs'
                          }`}
                        >
                          {/* Left: Thumbnail & Info */}
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#F5F5F5] border border-[#E5E5E5] overflow-hidden flex-shrink-0 flex items-center justify-center p-1">
                              {addon.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={optimizeCloudinaryUrl(addon.imageUrl, 240)}
                                  alt={addon.name}
                                  loading="lazy"
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Sparkles className="w-5 h-5 text-slate-300" />
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] sm:text-[14px] font-bold text-[#18181B] leading-tight truncate">
                                {addon.name}
                              </p>
                              {addon.description && (
                                <p className="text-[11.5px] sm:text-[12px] text-[#71717A] mt-0.5 line-clamp-1">
                                  {addon.description}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Right: Price & Checkbox */}
                          <div className="flex items-center gap-3 flex-shrink-0 pl-2">
                            <span className="text-[13.5px] sm:text-[14px] font-bold text-[#18181B] whitespace-nowrap">
                              +₹{addon.price.toLocaleString('en-IN')}
                            </span>
                            <div
                              className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md border-2 flex items-center justify-center transition-all ${
                                isSelected
                                  ? 'bg-[#F37021] border-[#F37021] text-white shadow-2xs'
                                  : 'bg-white border-[#D4D4D4]'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {selectedAddonIds.size > 0 && (
                    <p className="text-[11.5px] text-[#F37021] font-semibold flex items-center gap-1.5 pt-0.5">
                      <Check className="w-3.5 h-3.5" />
                      {selectedAddonIds.size} add-on{selectedAddonIds.size > 1 ? 's' : ''} selected · will be added to your bag
                    </p>
                  )}
                </div>
              )}

              {/* Clearance / Old Stock Notice Banner */}
              {product.noReturnRefundExchange && (
                <div className="bg-[#FFF9F2] border-2 border-[#F5C78E] rounded-xl p-3 sm:p-3.5 flex items-start gap-3 shadow-2xs animate-in fade-in">
                  <div className="w-8 h-8 rounded-lg bg-[#FEEAD1] border border-[#F5C78E] flex items-center justify-center flex-shrink-0 text-[#B45309] mt-0.5">
                    <AlertCircle className="w-4 h-4" strokeWidth={2.2} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-[#B45309] text-white px-2 py-0.5 rounded-sm">
                        Old Stock Clearance
                      </span>
                      <span className="text-[12px] font-bold text-[#78350F] uppercase tracking-wide">
                        No Return • No Refund • No Exchange
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-[12px] text-[#92400E] font-medium leading-relaxed">
                      This item is offered under clearance / old-stock pricing as a final sale. It is sold as-is and is strictly not eligible for return, replacement, or refund.
                    </p>
                  </div>
                </div>
              )}

            </div>

          </div>

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* HORIZONTAL PRODUCT TABS (Matches Brand Style Guide v1.0)        */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-[#E5E5E5] shadow-2xs">
            {/* Tabs Header Bar */}
            <div className="border-b border-[#E5E5E5] flex items-center gap-6 sm:gap-8 overflow-x-auto scrollbar-none text-[14px]">
              <button
                type="button"
                onClick={() => setActiveTab('description')}
                className={`pb-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'description'
                    ? 'border-[#F37021] text-[#F37021] font-medium'
                    : 'border-transparent text-[#555555] font-normal hover:text-[#111111]'
                }`}
              >
                Description
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('features')}
                className={`pb-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'features'
                    ? 'border-[#F37021] text-[#F37021] font-medium'
                    : 'border-transparent text-[#555555] font-normal hover:text-[#111111]'
                }`}
              >
                Features
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={`pb-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'details'
                    ? 'border-[#F37021] text-[#F37021] font-medium'
                    : 'border-transparent text-[#555555] font-normal hover:text-[#111111]'
                }`}
              >
                Product Details
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('shipping')}
                className={`pb-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'shipping'
                    ? 'border-[#F37021] text-[#F37021] font-medium'
                    : 'border-transparent text-[#555555] font-normal hover:text-[#111111]'
                }`}
              >
                Shipping &amp; Returns
              </button>
            </div>

            {/* Tab Contents */}
            <div className="pt-6 font-poppins text-[14px] leading-[24px] text-[#555555]">
              {/* 1. Description Tab */}
              {activeTab === 'description' && (
                <div className="space-y-4 max-w-4xl">
                  <p className="text-[#555555] leading-[24px]">
                    {product.description ||
                      'Crafted from premium full grain leather, this casual shoe is designed for everyday comfort and timeless style. The soft interior and durable sole provide all-day support, making it perfect for both casual outings and smart casual occasions.'}
                  </p>
                  <ul className="space-y-2 text-[#555555]">
                    {(product.features && product.features.trim()
                      ? product.features.split('\n').filter(Boolean)
                      : [
                          'Premium Full Grain Leather Upper',
                          'Soft & Breathable Inner Lining',
                          'Durable & Non-Slip PU Sole',
                          'Comfortable Cushion Insole',
                          'Lightweight & Flexible Design',
                        ]
                    ).map((item, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#F37021] flex-shrink-0" />
                        <span>{item.replace(/^[•\-*]\s*/, '')}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 2. Features Tab */}
              {activeTab === 'features' && (
                <div className="space-y-4 max-w-4xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5]">
                      <h4 className="font-medium text-[14px] text-[#111111] uppercase tracking-wider mb-1">Premium Leather</h4>
                      <p className="text-[13px] text-[#555555]">Selected authentic leather with smooth finish and high durability.</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5]">
                      <h4 className="font-medium text-[14px] text-[#111111] uppercase tracking-wider mb-1">Orthopedic Insole</h4>
                      <p className="text-[13px] text-[#555555]">Memory foam cushioning engineered for pressure relief and heel stability.</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5]">
                      <h4 className="font-medium text-[14px] text-[#111111] uppercase tracking-wider mb-1">Anti-Skid Sole</h4>
                      <p className="text-[13px] text-[#555555]">Flexible slip-resistant outsole providing superior grip on all surfaces.</p>
                    </div>
                  </div>
                  {product.features && (
                    <ul className="space-y-2 text-[#555555] pt-2">
                      {product.features.split('\n').filter(Boolean).map((feat, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F37021] flex-shrink-0" />
                          <span>{feat.replace(/^[•\-*]\s*/, '')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* 3. Product Details Tab (Specifications Table) */}
              {activeTab === 'details' && (
                <div className="max-w-3xl">
                  <div className="bg-[#F7F7F7] border border-[#E5E5E5] rounded-xl overflow-hidden divide-y divide-[#E5E5E5]">
                    {[
                      { label: 'Material', value: product.material || 'Genuine Artisan Leather' },
                      { label: 'Occasion', value: product.occasion || 'Casual & Daily Wear' },
                      { label: 'Closure Type', value: product.closureType || 'Slip-On' },
                      { label: 'Strap Type', value: product.strapType || 'No Strap' },
                      { label: 'Shoe Type', value: product.shoeType || product.subCategory || 'Casual Shoes' },
                      { label: 'Target Gender', value: product.targetAudience || 'Men' },
                      { label: 'Age Range', value: product.ageRange || 'Adults' },
                      { label: 'Manufacturer', value: product.manufacturer || 'GRAVOZ Artisans Pvt. Ltd.' },
                      { label: 'Country of Origin', value: 'India (Handcrafted)' },
                      { label: 'Care Instructions', value: 'Wipe clean with a soft dry cloth.' },
                    ].map((row) => (
                      <div key={row.label} className="grid grid-cols-3 px-4 py-3">
                        <span className="text-[14px] text-[#555555] font-normal">{row.label}</span>
                        <span className="col-span-2 text-[14px] text-[#111111] font-medium">{row.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Shipping & Returns Tab */}
              {activeTab === 'shipping' && (
                <div className="space-y-3 max-w-4xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Card 1: Express Shipping */}
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-1">
                      <div className="flex items-center gap-2 text-[#111111] font-medium text-[14px]">
                        <Truck className="w-4 h-4 text-[#F37021]" strokeWidth={1.5} />
                        <span>{product.shippingAndReturn?.shippingTitle || 'Complimentary Express Shipping'}</span>
                      </div>
                      <p className="text-[13px] text-[#555555]">
                        {product.shippingAndReturn?.shippingDesc || 'Free delivery across all pin codes in India. Metro cities delivered within 2-4 business days.'}
                      </p>
                    </div>

                    {/* Card 2: Return Policy (Changes dynamically for clearance or customized policy) */}
                    {product.noReturnRefundExchange || (product.shippingAndReturn?.returnTitle && product.shippingAndReturn.returnTitle.toLowerCase().includes('no return')) ? (
                      <div className="p-4 rounded-xl bg-[#FFF9F2] border-2 border-[#F5C78E] space-y-1">
                        <div className="flex items-center gap-2 text-[#78350F] font-semibold text-[14px]">
                          <AlertCircle className="w-4 h-4 text-[#B45309]" strokeWidth={2} />
                          <span>{product.shippingAndReturn?.returnTitle || 'No Return • No Refund • No Exchange'}</span>
                        </div>
                        <p className="text-[13px] text-[#92400E]">
                          {product.shippingAndReturn?.returnDesc || 'Clearance / Old Stock Item: Sold as-is and strictly not eligible for return, doorstep exchange, refund, or referral cashback redemption.'}
                        </p>
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-1">
                        <div className="flex items-center gap-2 text-[#111111] font-medium text-[14px]">
                          <RotateCcw className="w-4 h-4 text-[#F37021]" strokeWidth={1.5} />
                          <span>{product.shippingAndReturn?.returnTitle || '7-Day Hassle-Free Returns'}</span>
                        </div>
                        <p className="text-[13px] text-[#555555]">
                          {product.shippingAndReturn?.returnDesc || 'Doorstep pickup and instant exchange if size or fit is not ideal.'}
                        </p>
                      </div>
                    )}

                    {/* Card 3: Manufacturing Warranty */}
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-1">
                      <div className="flex items-center gap-2 text-[#111111] font-medium text-[14px]">
                        <ShieldCheck className="w-4 h-4 text-[#F37021]" strokeWidth={1.5} />
                        <span>{product.shippingAndReturn?.warrantyTitle || '6-Month Manufacturing Warranty'}</span>
                      </div>
                      <p className="text-[13px] text-[#555555]">
                        {product.shippingAndReturn?.warrantyDesc || 'Covers sole adhesion, stitching, and artisan leather construction.'}
                      </p>
                    </div>

                    {/* Card 4: Payment Terms */}
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-1">
                      <div className="flex items-center gap-2 text-[#111111] font-medium text-[14px]">
                        <Check className="w-4 h-4 text-[#F37021]" strokeWidth={1.5} />
                        <span>{product.shippingAndReturn?.paymentTitle || 'COD & Secure Prepaid'}</span>
                      </div>
                      <p className="text-[13px] text-[#555555]">
                        {product.shippingAndReturn?.paymentDesc || 'Pay securely via UPI, Cards, Net Banking, or Cash on Delivery.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* CUSTOMER REVIEWS (Positioned Directly Below Product Tabs Box)   */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E5E5E5] shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E5E5]">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        reviews.length > 0 && i < Math.min(5, Math.max(1, Math.round(Number(avgRating))))
                          ? 'text-[#F37021] fill-[#F37021]'
                          : 'text-slate-200'
                      }`}
                      strokeWidth={1.5}
                    />
                  ))}
                </div>
                <span className="font-semibold text-[#111111] text-[13px]">
                  {reviews.length > 0 ? `${avgRating} out of 5` : 'No ratings yet'}
                </span>
                <span className="text-[11px] text-[#888888]">
                  ({reviews.length} {reviews.length === 1 ? 'verified review' : 'verified customer reviews'})
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsReviewFormOpen(!isReviewFormOpen)}
                className="px-3 py-1.5 bg-[#F37021] hover:bg-[#D95B10] text-white text-[11px] font-semibold rounded-lg transition-colors cursor-pointer self-start sm:self-auto shadow-2xs"
              >
                {isReviewFormOpen ? 'Cancel' : 'Write a Review'}
              </button>
            </div>

            {/* Review Form */}
            {isReviewFormOpen && (
              <form onSubmit={handleSubmitReview} className="p-3.5 sm:p-4 bg-[#F7F7F7] border border-[#E5E5E5] rounded-xl space-y-3">
                <h4 className="font-semibold text-xs text-[#111111]">Write a Product Review</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Your Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. John Doe"
                      value={reviewName}
                      onChange={(e) => setReviewName(e.target.value)}
                      className="w-full bg-white border border-[#E5E5E5] rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#F37021]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Your Email *</label>
                    <input
                      type="email"
                      required
                      placeholder="john@example.com"
                      value={reviewEmail}
                      onChange={(e) => setReviewEmail(e.target.value)}
                      className="w-full bg-white border border-[#E5E5E5] rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#F37021]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Your Rating *</label>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            star <= reviewRating
                              ? 'text-[#F37021] fill-[#F37021]'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-[11px] text-slate-600 ml-2 font-medium">{reviewRating} of 5 Stars</span>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Your Review / Feedback *</label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Share your experience with the fit, quality, and comfort..."
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    className="w-full bg-white border border-[#E5E5E5] rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-[#F37021]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-4 py-1.5 bg-[#F37021] hover:bg-[#D95B10] text-white text-[11px] font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>
            )}

            {/* Reviews cards */}
            {reviews.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {reviews.map((r: any, idx: number) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-[#111111]">{r.customerName}</span>
                      <div className="flex items-center gap-0.5">
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3 h-3 ${
                              i < r.rating
                                ? 'text-[#F37021] fill-[#F37021]'
                                : 'text-slate-200'
                            }`}
                            strokeWidth={1.5}
                          />
                        ))}
                      </div>
                    </div>
                    {r.comment && <p className="text-[11px] text-[#555555] italic leading-relaxed">“{r.comment}”</p>}
                    <span className="text-[10px] text-slate-400 block pt-0.5">
                      {r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Verified Buyer'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 bg-[#F7F7F7] rounded-xl border border-dashed border-[#E5E5E5] space-y-1">
                <p className="text-xs font-semibold text-slate-700">No customer reviews yet</p>
                <p className="text-[11px] text-slate-500">Be the first to share your experience with this pair!</p>
              </div>
            )}
          </section>

        {/* ── Taste-Sensing "You May Also Like" Recommendation Strip ── */}
        <div className="pt-6 sm:pt-8 border-t border-[#EEEEEE]">
          <RecommendationStrip
            title="YOU MAY ALSO LIKE"
            excludeIds={[productId, product._id].filter(Boolean)}
            contextProduct={{
              id: product._id,
              name: product.name,
              subCategory: product.subCategory,
              selectedColor: selectedColor,
              colors: product.colors || (product.colorVariants?.map((c) => c.name) || []),
              targetAudience: product.targetAudience,
              price: product.price,
              shoeType: product.shoeType,
            }}
            limit={6}
          />
        </div>

      </main>
      )}

      {/* 3. Rich Premium Footer Section */}
      <Footer />

      {/* ── SIZE CHART MODAL ── */}
      {isSizeChartOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-2xl p-5 sm:p-6 shadow-2xl border border-[#E5E5E5] relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsSizeChartOpen(false)}
              aria-label="Close modal"
              className="absolute top-4 right-4 w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <Ruler className="w-4 h-4 text-[#F37021]" />
              <h3 className="text-base sm:text-lg font-bold text-[#030303]">GRAVOZ Footwear Size Guide</h3>
            </div>

            <p className="mt-1.5 text-xs text-slate-500 font-sansation">
              Measure your foot from heel to longest toe in centimeters to find your ideal fit.
            </p>

            <div className="mt-3.5 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F7F7F7] text-slate-700 border-b border-[#E5E5E5]">
                    <th className="py-2 px-2.5 font-semibold">UK / India</th>
                    <th className="py-2 px-2.5 font-semibold">EU Size</th>
                    <th className="py-2 px-2.5 font-semibold">US Men</th>
                    <th className="py-2 px-2.5 font-semibold">Length (CM)</th>
                    <th className="py-2 px-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sansation">
                  {[
                    { uk: '4', eu: '37', us: '5.0', cm: '23.5 cm' },
                    { uk: '5', eu: '38', us: '6.0', cm: '24.2 cm' },
                    { uk: '6', eu: '39-40', us: '7.0', cm: '25.0 cm' },
                    { uk: '7', eu: '41', us: '8.0', cm: '25.8 cm' },
                    { uk: '8', eu: '42', us: '9.0', cm: '26.6 cm' },
                    { uk: '9', eu: '43', us: '10.0', cm: '27.4 cm' },
                    { uk: '10', eu: '44', us: '11.0', cm: '28.2 cm' },
                  ].map((row) => {
                    const matchItem = currentSizeList.find((s) => s.size === row.uk);
                    const isAvail = matchItem ? matchItem.isAvailable : true;
                    return (
                      <tr
                        key={row.uk}
                        className={selectedSize === row.uk ? 'bg-[#F37021]/10 font-bold text-[#F37021]' : 'hover:bg-slate-50'}
                      >
                        <td className="py-1.5 px-2.5">{row.uk}</td>
                        <td className="py-1.5 px-2.5">{row.eu}</td>
                        <td className="py-1.5 px-2.5">{row.us}</td>
                        <td className="py-1.5 px-2.5">{row.cm}</td>
                        <td className="py-1.5 px-2.5">
                          {isAvail ? (
                            <span className="text-emerald-700 text-[11px] font-semibold">Available</span>
                          ) : (
                            <span className="text-rose-500 text-[11px] font-medium line-through">Out of stock</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setIsSizeChartOpen(false)}
                className="px-4 py-1.5 rounded-full bg-[#030303] text-white text-xs font-semibold hover:bg-[#F37021] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── FULLSCREEN LIGHTBOX ── */}
      {isLightboxOpen && (
        <div
          onClick={() => setIsLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            aria-label="Close fullscreen view"
            className="absolute top-5 right-5 w-9 h-9 rounded-full bg-white/20 hover:bg-white text-white hover:text-black flex items-center justify-center transition-all cursor-pointer z-50"
          >
            <X className="w-5 h-5" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[85vh] w-full h-[70vh] rounded-2xl overflow-hidden shadow-2xl"
          >
            <Image
              src={optimizeCloudinaryUrl(activeImage?.url || '/products/placeholder.svg', 1400)}
              alt={activeImage?.alt || product.name}
              fill
              unoptimized={isDirectCdnUrl(activeImage?.url)}
              sizes="90vw"
              className="object-contain"
            />
          </div>
        </div>
      )}

      {/* ── TOAST NOTIFICATION ── */}
      {toastMessage && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 sm:top-auto sm:bottom-6 sm:right-6 sm:left-auto sm:translate-x-0 z-[9999] bg-[#030303] text-white px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2.5 border border-white/20 animate-in slide-in-from-top-4 sm:slide-in-from-bottom-5 duration-300 max-w-[90vw] sm:max-w-md">
          <div className="w-5 h-5 rounded-full bg-[#F37021] flex items-center justify-center flex-shrink-0">
            <Check className="w-3 h-3 text-white" />
          </div>
          <span className="text-xs font-medium">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
