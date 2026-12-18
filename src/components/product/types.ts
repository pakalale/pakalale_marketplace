import type { DiscoverProduct } from "@/lib/discover";

export interface ProductOptionValue {
  name: string;
  value: string;
}

export interface ProductVariant {
  id: string;
  label: string;
  options: ProductOptionValue[];
  price: number;
  stock: number;
}

/** /api/discover/products/<slug> */
export interface ProductDetail {
  product: DiscoverProduct & {
    brand: string | null;
    crumbs: { slug: string; name: string }[];
    categoryName: string | null;
    optionNames: string[];
    variants: ProductVariant[];
    orderable: boolean;
    unavailableReason: string | null;
  };
  shop: {
    id: string;
    ownerId: string;
    name: string;
    logo: string | null;
    verified: boolean;
    market: { name: string; slug: string } | null;
    address: string | null;
    status: { label: string; tone: string } | null;
    payment: string | null;
    replies: string | null;
  };
  more: DiscoverProduct[];
  isOwner: boolean;
}
