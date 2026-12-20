import { forwardRef, type SVGProps } from "react";

export interface FilledIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
}

/**
 * The design's filled icons, on Lucide's 24px grid and with its size and class
 * props, so either kind can be passed wherever an icon is expected. `fill` and
 * `strokeWidth` are dropped: buttons made for outline icons pass fill="none",
 * which would make these invisible. A pressed icon shows by its colour.
 */
function filled(name: string, body: React.ReactNode) {
  const Icon = forwardRef<SVGSVGElement, FilledIconProps>(function FilledIcon({ size = 24, fill, strokeWidth, className, ...props }, ref) {
    void fill;
    void strokeWidth;
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden={props["aria-label"] ? undefined : true}
        {...props}
        fill="currentColor"
        fillRule="evenodd"
        stroke="none"
        className={className}
      >
        {body}
      </svg>
    );
  });
  Icon.displayName = name;
  return Icon;
}

export const AccountFilled = filled("AccountFilled", <path d="M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM3 21c0-4.4 4-7 9-7s9 2.6 9 7z" />);
export const AnalyticsFilled = filled("AnalyticsFilled", <path d="M4 13h4v8H4zM10 3h4v18h-4zM16 9h4v12h-4z" />);
export const BellFilled = filled("BellFilled", <path d="M12 2a7 7 0 0 0-7 7v5l-2 3h18l-2-3V9a7 7 0 0 0-7-7zM9 19a3 3 0 0 0 6 0z" />);
export const BookmarkFilled = filled("BookmarkFilled", <path d="M6 2h12a1 1 0 0 1 1 1v19l-7-4.5L5 22V3a1 1 0 0 1 1-1z" />);
export const BoxFilled = filled("BoxFilled", <><path d="M12 2l9 5-9 5-9-5z" opacity=".55" /> <path d="M3 8.7l8 4.4V22l-8-4.4zM13 13.1l8-4.4v8.9L13 22z" /></>);
export const CameraFilled = filled("CameraFilled", <path d="M9 3h6l2 3h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3zm3 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" />);
export const CartFilled = filled("CartFilled", <path d="M2 3h3.4l.6 3H21l-2.2 9H7.6L5.6 5H2zM9 21a1.7 1.7 0 1 0 0-3.4A1.7 1.7 0 0 0 9 21zm8.5 0a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z" />);
export const CheckCircleFilled = filled("CheckCircleFilled", <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm4.3 6.3L10.5 14l-2.8-2.8-1.4 1.4 4.2 4.2 7.2-7.1z" />);
export const ClockFilled = filled("ClockFilled", <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 5v6.6l5 3 1-1.7-3.8-2.3V7z" />);
export const HeartFilled = filled("HeartFilled", <path d="M12 21s-8.5-5.2-8.5-11.2A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 3.2C20.5 15.8 12 21 12 21z" />);
export const HomeFilled = filled("HomeFilled", <path d="M11.3 2.6a1 1 0 0 1 1.4 0l8 7A1 1 0 0 1 21 10.4V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.6a1 1 0 0 1 .3-.8z" />);
export const ImageFilled = filled("ImageFilled", <path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm4 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-4 12h14l-5-7-4 5-2-2z" />);
export const MarketsFilled = filled("MarketsFilled", <path d="M3 5.5L8 3.5v15L3 20.5zM9.5 3.5l5 2v15l-5-2zM16 5.5l5-2v15l-5 2z" />);
export const MegaphoneFilled = filled("MegaphoneFilled", <path d="M3 9h4l9-5v16l-9-5H3zM18 8a5 5 0 0 1 0 8z" />);
export const MessagesFilled = filled("MessagesFilled", <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" />);
export const OrdersFilled = filled("OrdersFilled", <path d="M9 2h6a1 1 0 0 1 1 1v1h1a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1V3a1 1 0 0 1 1-1zm0 9v2h6v-2zm0 4v2h4v-2z" />);
export const PinFilled = filled("PinFilled", <path d="M12 2a8 8 0 0 0-8 8c0 5.5 8 12 8 12s8-6.5 8-12a8 8 0 0 0-8-8zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />);
export const PlusFilled = filled("PlusFilled", <path d="M10.8 4h2.4v6.8H20v2.4h-6.8V20h-2.4v-6.8H4v-2.4h6.8z" />);
export const SalesBookFilled = filled("SalesBookFilled", <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm3 10v2h6v-2zm0 4v2h6v-2z" />);
export const SearchFilled = filled("SearchFilled", <path d="M10.5 3a7.5 7.5 0 0 1 6 12l4.3 4.3-1.5 1.5-4.3-4.3A7.5 7.5 0 1 1 10.5 3zm0 2.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10z" />);
export const SettingsFilled = filled("SettingsFilled", <path d="M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" />);
export const ShareFilled = filled("ShareFilled", <path d="M12 2l5 5-1.4 1.4L13 5.8V15h-2V5.8L8.4 8.4 7 7zM4 12h2v7h12v-7h2v9H4z" />);
export const ShopFilled = filled("ShopFilled", <path d="M4 3h16l1.5 6h-19zM4 11h16v10a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />);
export const SmartProductsFilled = filled("SmartProductsFilled", <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM9 19h6v1a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z" />);
export const TagFilled = filled("TagFilled", <path d="M3 3h9l9 9-9 9-9-9zm4.5 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" />);

export const ShirtFilled = filled("ShirtFilled", <path d="M8 3h2.5a1.5 1.5 0 0 0 3 0H16l5 4-2.5 3.5L17 9.5V21H7V9.5l-1.5 1L3 7z" />);
export const DressFilled = filled("DressFilled", <path d="M9 3l3 2 3-2 4.5 3.5L17 11h-1.5L18 21H6l2.5-10H7L4.5 6.5z" />);
export const HeadphonesFilled = filled("HeadphonesFilled", <path d="M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h2a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1H5a7 7 0 0 1 14 0h-2a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9z" />);
export const FoodFilled = filled("FoodFilled", <path d="M12.5 7.5c0-3 1.5-5 3.5-5.5-.3 2.4-1.5 4.3-3.5 5.5zM7 7.5c2-1 3.5-.2 5 0 1.5-.2 3-1 5 0 3 1.5 3.2 6 1.2 10-1.5 3-3 4-4.5 4-1 0-1.4-.6-2.2-.6s-1.2.6-2.2.6c-1.5 0-3-1-4.5-4C2.8 13.5 4 9 7 7.5z" />);
export const SparkleFilled = filled("SparkleFilled", <path d="M12 2l2.2 5.8L20 10l-5.8 2.2L12 18l-2.2-5.8L4 10l5.8-2.2zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z" />);
export const GiftFilled = filled("GiftFilled", <path d="M3 8h8v4H3zM13 8h8v4h-8zM4 13h7v9H5a1 1 0 0 1-1-1zM13 13h7v8a1 1 0 0 1-1 1h-6zM11 7C9 4 6 3 5.5 5S8 7 11 7zM13 7c2-3 5-4 5.5-2S16 7 13 7z" />);
export const FlameFilled = filled("FlameFilled", <path d="M13 2s1 3.5-1.5 6.5S7 12.5 7 15.5a5 5 0 0 0 10 0c0-1.5-.5-3-1.5-4 0 1.5-1 2.5-2 2.5 1-3 .5-7-.5-12z" />);
export const EyeFilled = filled("EyeFilled", <path d="M12 5c6 0 10 7 10 7s-4 7-10 7S2 12 2 12s4-7 10-7zm0 3.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" />);
export const TrendUpFilled = filled("TrendUpFilled", <path d="M12 4l7 8h-4.5v8h-5v-8H5z" />);
export const ChevronRightFilled = filled("ChevronRightFilled", <path d="M9 5l7 7-7 7-1.5-1.5L13 12 7.5 6.5z" />);
// Drawn to match the set, for meanings the design has no icon for.
export const ThumbsUpFilled = filled("ThumbsUpFilled", <path d="M2 10h4v11H2zM7.5 21V9.6l5.2-7.3a1.9 1.9 0 0 1 3.4 1.5L15.2 8.5H20a2 2 0 0 1 2 2.3l-1.4 8.5A2 2 0 0 1 18.6 21z" />);
export const InfoFilled = filled("InfoFilled", <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1.2 8.5v7h2.4v-7zM12 6.2a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z" />);
export const ErrorFilled = filled("ErrorFilled", <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1.2 4.5v7h2.4v-7zM12 15a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z" />);
export const WarningFilled = filled("WarningFilled", <path d="M10.3 3.5a2 2 0 0 1 3.4 0l8 14A2 2 0 0 1 20 20.5H4a2 2 0 0 1-1.7-3zM10.8 8.5v5.5h2.4V8.5zM12 15.3a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z" />);
