import type { Metadata } from "next";
import { Suspense } from "react";
import { MessagesView } from "@/components/chat/MessagesView";

export const metadata: Metadata = { title: "Messages · Pakalale" };

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense>
        <MessagesView basePath="/shop/chat" ordersBase="/shop/orders" profileBase="/shop/profile" />
      </Suspense>
      {children}
    </>
  );
}
