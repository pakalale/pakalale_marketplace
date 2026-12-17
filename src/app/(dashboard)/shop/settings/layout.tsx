import { ShopSettingsScope } from "@/components/shop/ShopSettings";

export default function ShopSettingsLayout({ children }: { children: React.ReactNode }) {
  return <ShopSettingsScope>{children}</ShopSettingsScope>;
}
