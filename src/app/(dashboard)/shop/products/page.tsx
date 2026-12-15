"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import ShopNav from "@/components/ShopNav";
import { Search, XCircle, CheckCircle, Star, Loader2, Trash2, Package, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthStore } from "@/store/authStore";
import { useProducts, updateProduct, deleteProduct, type ProductData } from "@/hooks/useApi";
import AddProductModal from "@/components/modals/AddProductModal";
import EditProductModal from "@/components/modals/EditProductModal";
import ImageViewerModal from "@/components/ImageViewerModal";
import ProductReviewsDialog from "@/components/ProductReviewsDialog";
import MediaCollage from "@/components/MediaCollage";
import { productPlaceholder } from "@/lib/placeholders";

export default function ProductsPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  // The shop bar's search lands here with ?search=.
  const [searchQuery, setSearchQuery] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("search") ?? ""));
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [adjustingStock, setAdjustingStock] = useState<string | null>(null);
  // Restocks are tracked per product and can overlap: the shelf count shown is
  // the last known stock plus everything still on its way in.
  const [pendingRestock, setPendingRestock] = useState<Record<string, number>>({});
  const [restockTarget, setRestockTarget] = useState<ProductData | null>(null);
  const [reviewsTarget, setReviewsTarget] = useState<ProductData | null>(null);
  const [restockQty, setRestockQty] = useState("10");
  // Arriving from a review: highlight the product the customer rated.
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerImages, setViewerImages] = useState<string[]>([]);
  const [viewerIndex, setViewerIndex] = useState(0);

  const openViewer = (images: string[], index: number) => {
    setViewerImages(images);
    setViewerIndex(index);
    setViewerOpen(true);
  };

  const { data, loading, refetch } = useProducts({
    shopId: user?.id || undefined,
    search: searchQuery || undefined,
    category: selectedCategory !== "all" ? selectedCategory : undefined,
  });

  const products = data?.products || [];
  const categories = ["all", ...Array.from(new Set(products.map((p) => p.category)))];
  const restockingProducts = Object.keys(pendingRestock).length;

  const stockOf = (product: ProductData) => product.stock + (pendingRestock[product.id] || 0);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setHighlightId(new URLSearchParams(window.location.search).get("product")),
      0
    );
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!highlightId) return;
    document.getElementById(`product-${highlightId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightId, products.length]);

  const handleProductAdded = async (product: ProductData) => {
    sessionStorage.setItem("shopFeedProductDraft", JSON.stringify(product));
    await refetch();
    router.push("/shop");
  };

  const handleToggleStock = async (product: ProductData) => {
    setAdjustingStock(product.id);
    try {
      await updateProduct(product.id, { isAvailable: !product.isAvailable });
      refetch();
    } catch (e) {
      console.error("Failed to toggle stock:", e);
    } finally {
      setAdjustingStock(null);
    }
  };

  const handleAdjustStock = async (product: ProductData, delta: number) => {
    setAdjustingStock(product.id);
    try {
      const newStock = Math.max(0, stockOf(product) + delta);
      await updateProduct(product.id, {
        stock: newStock,
        isAvailable: newStock > 0,
      });
      refetch();
    } catch (e) {
      console.error("Failed to adjust stock:", e);
    } finally {
      setAdjustingStock(null);
    }
  };

  const openRestock = (product: ProductData) => {
    setRestockTarget(product);
    setRestockQty("10");
  };

  const handleRestock = async () => {
    const product = restockTarget;
    const quantity = Number.parseInt(restockQty, 10);
    if (!product) return;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      toast.error("Enter how many items you are adding");
      return;
    }
    setRestockTarget(null);
    setPendingRestock((prev) => ({ ...prev, [product.id]: (prev[product.id] || 0) + quantity }));
    const settle = () =>
      setPendingRestock((prev) => {
        const next = { ...prev };
        const remaining = (next[product.id] || 0) - quantity;
        if (remaining > 0) next[product.id] = remaining;
        else delete next[product.id];
        return next;
      });
    try {
      const result = await updateProduct(product.id, { stockDelta: quantity });
      if (result?.error) throw new Error(result.error);
      // Pull the refetched shelf counts in before the optimistic top-up is
      // dropped, so the number never dips back to the old stock.
      await refetch();
      settle();
      toast.success(`${quantity} added to ${product.name}`);
    } catch (e) {
      settle();
      toast.error(e instanceof Error ? e.message : "Couldn't restock that product");
    }
  };

  const handleRemoveProduct = async (productId: string) => {
    if (!confirm("Are you sure you want to remove this product?")) return;
    try {
      await deleteProduct(productId);
      refetch();
    } catch (e) {
      console.error("Failed to delete product:", e);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <ShopNav />
      <main className="mx-auto max-w-6xl space-y-4 p-3 sm:p-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold">Products</h1>
            <p className="text-xs text-muted-foreground">Manage your inventory</p>
          </div>
          <AddProductModal shopId={user?.id || ""} onProductAdded={handleProductAdded} />
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input placeholder="Search products..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-10" />
          </div>
          <select value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} className="px-3 py-2 bg-muted border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring">
            {categories.map((c) => <option key={c} value={c}>{c === "all" ? "All" : c}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Package className="h-10 w-10 mx-auto mb-3 opacity-50" />
            <p className="text-sm font-medium">No products yet</p>
            <p className="text-xs">Add your first product to get started</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => {
              const fallback = productPlaceholder(product.category, product.id);
              const images = product.images?.length ? product.images : [fallback];
              return (
              <Card
                key={product.id}
                id={`product-${product.id}`}
                className={`bg-card border-border hover:border-primary/20 transition-colors ${highlightId === product.id ? "ring-2 ring-brand" : ""}`}
              >
                <CardContent className="p-3">
                  {/* Product image or placeholder */}
                  <div className="mb-2 relative">
                    <MediaCollage
                      items={images}
                      alt={`${product.name} image`}
                      fallbackSrc={fallback}
                      maxHeightVh={35}
                      onSelect={(index) => openViewer(images, index)}
                    />
                  </div>
                  <div className="flex items-start justify-between mb-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-sm truncate">{product.name}</h3>
                      <p className="text-[10px] text-muted-foreground line-clamp-1">{product.description}</p>
                    </div>
                    <div className="flex gap-1 shrink-0 ml-2">
                      <EditProductModal product={product} onProductUpdated={refetch} />
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => handleRemoveProduct(product.id)}><Trash2 className="h-3 w-3" /></Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-base font-bold">K{product.price.toLocaleString()}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground mb-2">
                    <button
                      type="button"
                      onClick={() => setReviewsTarget(product)}
                      className="flex items-center gap-0.5 hover:text-brand"
                      aria-label={`See who reviewed ${product.name}`}
                    >
                      <Star className="h-2.5 w-2.5 text-yellow-400 fill-yellow-400" />
                      {product.reviews > 0 ? product.rating : "New"} ({product.reviews})
                    </button>
                    <span>{product.views} views</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => handleToggleStock(product)}
                      disabled={adjustingStock === product.id}
                      className={`flex items-center gap-1 text-[10px] font-medium ${product.isAvailable ? "text-emerald-500" : "text-destructive"}`}
                    >
                      {adjustingStock === product.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : product.isAvailable ? (
                        <><CheckCircle className="h-3 w-3" />In Stock</>
                      ) : (
                        <><XCircle className="h-3 w-3" />Out of Stock</>
                      )}
                    </button>
                    <div className="flex items-center gap-1">
                      <button onClick={() => handleAdjustStock(product, -1)} disabled={adjustingStock === product.id} className="w-5 h-5 bg-muted rounded flex items-center justify-center text-[10px] hover:bg-muted/80 disabled:opacity-50">-</button>
                      <span className="text-[10px] min-w-[20px] text-center">{stockOf(product)}</span>
                      <button
                        onClick={() => openRestock(product)}
                        aria-label={`Restock ${product.name}`}
                        className="flex h-5 w-5 items-center justify-center rounded bg-muted text-[10px] hover:bg-muted/80"
                      >
                        {pendingRestock[product.id] ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
              );
            })}
          </div>
        )}
      </main>

      <ImageViewerModal
        isOpen={viewerOpen}
        onClose={() => setViewerOpen(false)}
        images={viewerImages}
        initialIndex={viewerIndex}
        alt="Product image"
      />

      <Dialog open={restockTarget !== null} onOpenChange={(open) => { if (!open) setRestockTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restock {restockTarget?.name}</DialogTitle>
            <DialogDescription>
              Add the units that arrived. The shelf count goes up straight away and the item is marked in stock.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Units to add
              <Input
                type="number"
                min={1}
                inputMode="numeric"
                value={restockQty}
                onChange={(event) => setRestockQty(event.target.value)}
                autoFocus
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[1, 5, 10, 25, 50].map((amount) => (
                <Button key={amount} type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setRestockQty(String(amount))}>
                  +{amount}
                </Button>
              ))}
            </div>
            {restockTarget && (
              <p className="rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
                Stock {stockOf(restockTarget)} → {stockOf(restockTarget) + (Number.parseInt(restockQty, 10) || 0)}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRestockTarget(null)}>Cancel</Button>
            <Button type="button" onClick={handleRestock}>Add stock</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProductReviewsDialog
        productId={reviewsTarget?.id || ""}
        productName={reviewsTarget?.name || ""}
        open={reviewsTarget !== null}
        onOpenChange={(open) => { if (!open) setReviewsTarget(null); }}
        profileBase="/shop/profile"
      />

      {restockingProducts > 0 && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium shadow-lg">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
          Restocking {restockingProducts} {restockingProducts === 1 ? "product" : "products"}…
        </div>
      )}
    </div>
  );
}
