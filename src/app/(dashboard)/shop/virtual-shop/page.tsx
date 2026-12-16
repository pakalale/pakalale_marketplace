import { redirect } from "next/navigation";

/** The old storefront preview; "View my shop" opens the real one now (5d). Old links land on My shop. */
export default function OldVirtualShop() {
  redirect("/shop/my-shop");
}
