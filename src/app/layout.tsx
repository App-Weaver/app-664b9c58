import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import { UpdateNotice } from "@/components/update-notice";
import "./globals.css";

const barlow = Barlow({
  variable: "--font-barlow",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  weight: ["600"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Blackjack", template: "%s | Blackjack" },
  description:
    "Practice card counting and optimal blackjack play on a real, unshuffled shoe. Drill the count, rank your EV accuracy, or share a table with friends.",
};

export const viewport: Viewport = {
  themeColor: "#14553F",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${barlow.variable} ${barlowCondensed.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <UpdateNotice />
        <Analytics />
      </body>
    </html>
  );
}
