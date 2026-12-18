"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { X } from "lucide-react";
import { Fragment, useSyncExternalStore, type ElementType, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- Bottom sheet */

interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Short helper line under the title. */
  description?: ReactNode;
  children: ReactNode;
  /** Pinned at the bottom: the button that says what will happen ("Show 24 products"). */
  footer?: ReactNode;
  className?: string;
}

/**
 * Phones' way to show a short task without leaving the page. Slides up over a
 * scrim; swipe down, tap the scrim, press Back or the x to close.
 */
export function BottomSheet({ open, onOpenChange, title, description, children, footer, className }: BottomSheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="pk-overlay-scrim pk-sheet-scrim" />
        <Drawer.Viewport className="pk-sheet-viewport">
          <Drawer.Popup className="pk-sheet-popup">
            <div className={cn("pk-sheet", className)}>
              <span className="pk-sheet-grab" aria-hidden />
              <div className="pk-sheet-head">
                <Drawer.Title className="pk-sheet-title">{title}</Drawer.Title>
                <Drawer.Close className="pk-iconbtn -mr-2" aria-label="Close">
                  <X className="pk-ico" aria-hidden />
                </Drawer.Close>
              </div>
              {description && <Drawer.Description className="pk-dialog-text -mt-2">{description}</Drawer.Description>}
              <Drawer.Content className="pk-sheet-body">{children}</Drawer.Content>
              {footer && <div className="pk-sheet-foot">{footer}</div>}
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/* ---------------------------------------------------------------- Dialog */

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question: "Cancel this order?" */
  title: ReactNode;
  /** What will happen, and to whom. */
  description?: ReactNode;
  children?: ReactNode;
  /** Safe choice first (secondary), then the action repeating the verb ("Cancel order"). */
  actions?: ReactNode;
  wide?: boolean;
  /** An x in the corner, for dialogs that are a task rather than a question (quick view, filters). */
  closeButton?: boolean;
  className?: string;
}

/** For decisions that are hard to undo. Max 400px, 24px padding, large shadow. */
export function Dialog({ open, onOpenChange, title, description, children, actions, wide, closeButton, className }: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="pk-overlay-scrim" />
        <div className="pk-dialog-viewport">
          <BaseDialog.Popup className={cn("pk-dialog pk-dialog-popup", wide && "pk-dialog-wide", className)}>
            {closeButton ? (
              <div className="flex items-start justify-between gap-3">
                <BaseDialog.Title className="pk-dialog-title">{title}</BaseDialog.Title>
                <BaseDialog.Close className="pk-iconbtn -mr-2 -mt-2" aria-label="Close">
                  <X className="pk-ico" aria-hidden />
                </BaseDialog.Close>
              </div>
            ) : (
              <BaseDialog.Title className="pk-dialog-title">{title}</BaseDialog.Title>
            )}
            {description && <BaseDialog.Description className="pk-dialog-text">{description}</BaseDialog.Description>}
            {children}
            {actions && <div className="pk-dialog-actions">{actions}</div>}
          </BaseDialog.Popup>
        </div>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/** True from the design's 600px step (bp-md), where sheets become dialogs. */
export function useIsWide(query = "(min-width: 600px)") {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

type SheetOrDialogProps = BottomSheetProps & { actions?: ReactNode; wide?: boolean };

/** A bottom sheet on phones and a dialog from 600px, with the same content. */
export function SheetOrDialog({ footer, actions, wide, ...props }: SheetOrDialogProps) {
  const isWide = useIsWide();
  if (isWide) {
    return <Dialog {...props} wide={wide} actions={actions ?? footer} closeButton />;
  }
  return <BottomSheet {...props} footer={footer ?? actions} />;
}

/* ---------------------------------------------------------------- Menu */

export interface MenuAction {
  label: string;
  icon?: ElementType;
  onSelect: () => void;
  /** Destructive rows go last, below a separator, in red. */
  danger?: boolean;
}

interface MenuProps {
  /** The trigger, usually an IconButton with the "more" icon. */
  trigger: ReactElement;
  /** At most 6 rows. */
  items: MenuAction[];
  align?: "start" | "end";
}

/** A short list of actions behind a "more" button. */
export function Menu({ trigger, items, align = "end" }: MenuProps) {
  const safe = items.filter((i) => !i.danger);
  const danger = items.filter((i) => i.danger);
  const row = (item: MenuAction) => {
    const Icon = item.icon;
    return (
      <BaseMenu.Item
        key={item.label}
        className={cn("pk-menu-item", item.danger && "pk-menu-item-danger")}
        onClick={item.onSelect}
      >
        {Icon && <Icon className="pk-ico" aria-hidden />}
        {item.label}
      </BaseMenu.Item>
    );
  };
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner className="pk-menu-positioner" align={align} sideOffset={4}>
          <BaseMenu.Popup className="pk-menu">
            {safe.map(row)}
            {danger.length > 0 && safe.length > 0 && <BaseMenu.Separator className="pk-menu-sep" />}
            {danger.map((item) => (
              <Fragment key={item.label}>{row(item)}</Fragment>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
