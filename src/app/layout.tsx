import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { Toaster } from "react-hot-toast";
import SuppressExtensionErrors from "@/components/SuppressExtensionErrors";
import ContextMenuBlocker from "@/components/ContextMenuBlocker";
import InstallPrompt from "@/components/pwa/InstallPrompt";
import PushPrompt from "@/components/pwa/PushPrompt";
import ServiceWorkerRegister from "@/components/pwa/ServiceWorkerRegister";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { IconProvider } from "@/components/icons/IconProvider";
import { installCaptureScript } from "@/lib/installPrompt";
import { themeInitScript } from "@/lib/theme";
import { MaintenanceView } from "@/components/system/SystemStates";

// Set MAINTENANCE_MODE=1 (and optionally MAINTENANCE_UNTIL="06:00 on Sunday 15 Dec")
// in Vercel and redeploy: every page shows the maintenance screen. API routes keep running.
const MAINTENANCE = process.env.MAINTENANCE_MODE === "1";
const MAINTENANCE_UNTIL = process.env.MAINTENANCE_UNTIL?.trim() || null;

// Inter is self-hosted from the design system (400, 500, 600, 700), so pages
// don't wait on Google Fonts over mobile data.
const inter = localFont({
  src: [
    { path: "./fonts/inter-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/inter-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/inter-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/inter-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Pakalale — Your Local Trading Platform",
  description:
    "Connect with local shops across Lusaka's major trading areas. Find products, compare prices, and support your community.",
  // Icons and the link-preview image come from the files next to this one
  // (favicon.ico, apple-icon.png, opengraph-image.png).
  applicationName: "Pakalale",
  appleWebApp: { capable: true, title: "Pakalale", statusBarStyle: "default" },
  openGraph: { type: "website", siteName: "Pakalale Market" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#002583",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      translate="no"
      className={`${inter.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved theme (or the phone's) before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: installCaptureScript }} />
      </head>
      <body className="min-h-full bg-background text-foreground antialiased">
        <ThemeProvider>
          <IconProvider>
          <SuppressExtensionErrors />
          <ContextMenuBlocker />
          <ServiceWorkerRegister />
          {MAINTENANCE ? <MaintenanceView until={MAINTENANCE_UNTIL} /> : children}
          <InstallPrompt />
          <PushPrompt />
          <Toaster
            // Bottom centre as in the design, lifted clear of the phone's bottom bar.
            position="bottom-center"
            containerStyle={{ bottom: "calc(var(--bottomnav-h) + 16px + env(safe-area-inset-bottom))" }}
            toastOptions={{
              duration: 4000,
              // The design's Toast: the inverse surface, medium shadow, 12px corners.
              style: {
                background: "var(--inverse)",
                color: "var(--on-inverse)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-md)",
                fontSize: "14px",
                lineHeight: "20px",
                maxWidth: "420px",
              },
              success: {
                iconTheme: {
                  primary: "var(--success)",
                  secondary: "var(--on-inverse)",
                },
              },
              error: {
                iconTheme: {
                  primary: "var(--danger)",
                  secondary: "var(--on-inverse)",
                },
              },
            }}
          />
          </IconProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}