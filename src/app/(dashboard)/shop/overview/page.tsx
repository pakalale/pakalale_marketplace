import { redirect } from "next/navigation";

/** The old shop dashboard; My shop and Analytics replaced it (5d). Old links land on My shop. */
export default function OldShopOverview() {
  redirect("/shop/my-shop");
}
