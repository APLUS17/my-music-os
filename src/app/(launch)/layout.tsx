import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./launch.css";

// Self-hosted at build time, so the page needs no font CDN. Apple devices use the system SF Pro first.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });

// Own root layout so the launch page's CSS can never collide with the app at `/` or `/classic`.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export const metadata: Metadata = {
  title: "LYRIQ: Songs, not memos.",
  description:
    "Hum it over a beat. LYRIQ writes down what you sang, times every line, and splits the beat into parts you can loop. Free in beta, no account.",
  openGraph: {
    title: "LYRIQ: Songs, not memos. Songs, not notes.",
    description: "Hum it over a beat. LYRIQ writes it down and finds the song. Free in beta, no account.",
  },
  icons: {
    icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function LaunchRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="lq">{children}</body>
    </html>
  );
}
