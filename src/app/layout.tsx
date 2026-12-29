import type { Metadata, Viewport } from "next";
import "@fontsource-variable/jost";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Aganira iSpaces — Interiors rooted in heritage",
    template: "%s · Aganira iSpaces",
  },
  description:
    "Aganira iSpaces designs premium interiors that carry the warmth of Chettinad craft into modern homes. From Chettinad and Rajasthan to coastal, Japandi and Italian, explore the styles we design, then plan your own rooms with our designers.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  openGraph: {
    title: "Aganira iSpaces",
    description: "Premium interiors rooted in Chettinad heritage.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#24170f",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
