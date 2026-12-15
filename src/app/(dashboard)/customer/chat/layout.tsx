import type { Metadata } from "next";
import { Suspense } from "react";
import { MessagesView } from "@/components/chat/MessagesView";

export const metadata: Metadata = { title: "Messages · Pakalale" };

// The list and the open chat live in one layout, so moving between chats on
// desktop keeps the list (and its scroll) instead of reloading the page.
export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense>
        <MessagesView />
      </Suspense>
      {children}
    </>
  );
}
