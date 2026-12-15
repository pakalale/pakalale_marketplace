import { redirect } from "next/navigation";

/** The public feed is the home page now. */
export default function PublicFeedPage() {
  redirect("/");
}
