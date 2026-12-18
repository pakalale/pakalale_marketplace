import { redirect } from "next/navigation";

/** The old shop home; links in older notifications still point here. */
export default function OldShopFeed() {
  redirect("/shop");
}
