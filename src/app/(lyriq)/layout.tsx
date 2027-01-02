import type { Metadata, Viewport } from "next";
import "@/lyriq/index.css";
import { themeBootScript } from "@/lyriq/themes";

// Phone-first. Status bar is opaque black on the Home Screen app so the header can never sit under the clock;
// bars still pad by the safe-area insets (notch in landscape, home indicator at the bottom).
// Pinch zoom stays on for accessibility; inputs are 16px+ so iOS does not zoom on focus.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#141416",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://www.writewithlyriq.com"),
  title: "LYRIQ",
  description: "Write lyrics, record vocal takes over your beat, and see them timed line by line.",
  alternates: { canonical: "/" },
  manifest: "/manifest.webmanifest",
  openGraph: {
    url: "https://www.writewithlyriq.com",
    images: ["/launch/og.png"],
    title: "LYRIQ",
    description: "Write lyrics, record vocal takes over your beat, and see them timed line by line.",
  },
  twitter: {
    card: "summary_large_image",
    title: "LYRIQ",
    description: "Write lyrics, record vocal takes over your beat, and see them timed line by line.",
    images: ["/launch/og.png"],
  },
  appleWebApp: { capable: true, statusBarStyle: "black", title: "LYRIQ" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function LyriqRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Picks the design system (?theme=, remembered, or default) before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
        {/* Inter is the stand-in for SF Pro on non-Apple devices (Apple devices use the system SF Pro). The service worker caches it for offline use. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-ios-bg text-ios-text font-sans antialiased">
        {children}
        {/* Vercel Web Analytics: page views only, no cookies, no song data. Does nothing until Analytics is switched on in Vercel. */}
        <script defer src="/_vercel/insights/script.js" />
      </body>
    </html>
  );
}
