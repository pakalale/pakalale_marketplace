"use client";

import { Icons } from "@/components/icons";
import { IconButton, TopBar } from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import { useNotificationStore } from "@/store/notificationStore";

/**
 * The phone top bar on shop pages not yet redesigned (Phase 5 replaces them
 * part by part). The shop frame's sidebar and bottom bar do the navigating;
 * this keeps the bell and settings in reach on phones.
 */
export default function ShopNav() {
  const mounted = useHydrated();
  const unread = useNotificationStore((s) => s.unreadCount);
  return (
    <TopBar
      actions={
        <>
          <IconButton icon={Icons.notifications} label="Notifications" href="/shop/notifications" count={mounted ? unread : 0} />
          <IconButton icon={Icons.settings} label="Settings" href="/shop/settings" />
        </>
      }
    />
  );
}
