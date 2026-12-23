import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource/bagel-fat-one";
import "@fontsource-variable/onest";
import "./globals.css";

export const metadata: Metadata = {
  icons: {
    icon: { url: "/boss-of-earth-favicon.webp", type: "image/webp" },
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: "Boss of Earth: vote for one world leader",
  description: "195 leaders, one planet, and you get one vote. The top 10 fight it out in the final.",
  openGraph: { title: "Who should run the whole planet?", description: "195 leaders. You get one vote. The clock is running." },
};
export const viewport: Viewport = { themeColor: "#e3172e" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
