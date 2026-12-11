import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { Toaster } from "react-hot-toast";
import SuppressExtensionErrors from "@/components/SuppressExtensionErrors";
import ContextMenuBlocker from "@/components/ContextMenuBlocker";
import InstallPrompt from "@/components/pwa/InstallPrompt";
import PushPrompt from "@/components/pwa/PushPrompt";
import ServiceWorkerRegister from "@/components/pwa/ServiceWorkerRegister";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { installCaptureScript } from "@/lib/installPrompt";
import { themeInitScript } from "@/lib/theme";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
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
        {/* Applies the saved theme before first paint (light is the default). */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: installCaptureScript }} />
      </head>
      <body className="min-h-full bg-background text-foreground antialiased">
        <ThemeProvider>
          <SuppressExtensionErrors />
          <ContextMenuBlocker />
          <ServiceWorkerRegister />
          {children}
          <InstallPrompt />
          <PushPrompt />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 4000,
              style: {
                background: "var(--yellow)",
                color: "var(--yellow-foreground)",
                border: "1px solid var(--border)",
              },
              success: {
                iconTheme: {
                  primary: "var(--primary)",
                  secondary: "var(--primary-foreground)",
                },
              },
              error: {
                iconTheme: {
                  primary: "var(--destructive)",
                  secondary: "var(--yellow)",
                },
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}