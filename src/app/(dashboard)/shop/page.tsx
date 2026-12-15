import { Suspense } from "react";
import { ShopHome } from "@/components/shop/ShopHome";

/** The shop owner's home (Phase 5a). */
export default function ShopHomePage() {
  return (
    <Suspense>
      <ShopHome />
    </Suspense>
  );
}
