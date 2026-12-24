"use client";

import { useEffect, useState } from "react";
import { useOtherRole } from "./shared";
import { LookingForSheet } from "@/components/home/LookingForComposer";
import { Icons } from "@/components/icons";
import { Button, EmptyState, ProductCardSkeleton, ProductGrid } from "@/components/pk";
import type { DiscoverProduct } from "@/lib/discover";
import { useKept } from "@/lib/pageMemory";
import { useSignInPrompt } from "@/store/signInPromptStore";
import { DiscoverProductGrid } from "./ProductBrowser";
import { useSignedInCustomer } from "./shared";

const SHOWN = 12;

/** A search inside a shop that found nothing: says so, then shows what other shops have. */
export function ShopSearchMiss({ shop, q }: { shop: { id: string; name: string }; q: string }) {
  const [others, setOthers] = useKept<{ products: DiscoverProduct[]; total: number } | null>(`shop-search-others:${shop.id}:${q}`, null);
  const [failed, setFailed] = useState(false);
  const [lookingFor, setLookingFor] = useState(false);
  const signedIn = useSignedInCustomer();
  const userRole = useOtherRole();
  const askToSignIn = useSignInPrompt((s) => s.open);

  useEffect(() => {
    let active = true;
    fetch(`/api/discover/products?${new URLSearchParams({ q, notShop: shop.id, limit: String(SHOWN) })}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { products: DiscoverProduct[]; total: number }) => active && setOthers({ products: d.products, total: d.total }))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [q, shop.id, setOthers]);

  const searchAll = `/search?q=${encodeURIComponent(q)}`;
  const nowhere = others?.total === 0;
  const ask = () => {
    if (signedIn) return setLookingFor(true);
    askToSignIn({ title: "Sign in to post", description: "Shops near you will see what you're looking for.", onSignedIn: () => `/s/${shop.id}?q=${encodeURIComponent(q)}` });
  };

  const isShopOwner = userRole === "shop_owner";

  return (
    <div className="flex flex-col gap-4">
      <EmptyState
        icon={Icons.search}
        title={`Nothing in ${shop.name} for "${q}"`}
        action={
          nowhere ? (
            isShopOwner ? (
              <Button variant="primary" icon={Icons.add} href="/shop/products?add=1">
                Add this product
              </Button>
            ) : (
              <Button variant="primary" icon={Icons.featured} onClick={ask}>
                Post &ldquo;Looking for&rdquo;
              </Button>
            )
          ) : failed && !others ? (
            <Button href={searchAll}>Search all shops</Button>
          ) : undefined
        }
      >
        {nowhere
          ? "No other shop has listed it either. Post it as Looking for, and shops nearby will reply with what they have."
          : failed && !others
            ? "Another shop may have it."
            : others
              ? "These other shops have it."
              : "Checking other shops."}
      </EmptyState>
      {!nowhere && !(failed && !others) && (
        <section className="flex flex-col gap-3" aria-labelledby="other-shops">
          <h2 id="other-shops" className="m-0 text-body font-semibold text-ink">
            From other shops
          </h2>
          {others ? (
            <DiscoverProductGrid products={others.products} className="lg:grid-cols-3" />
          ) : (
            <ProductGrid className="lg:grid-cols-3">
              {[0, 1, 2, 3].map((i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </ProductGrid>
          )}
          {others && others.total > others.products.length && (
            <Button href={searchAll} className="self-center">
              See all {others.total} products
            </Button>
          )}
        </section>
      )}
      <LookingForSheet open={lookingFor} onOpenChange={setLookingFor} initialText={q} />
    </div>
  );
}
