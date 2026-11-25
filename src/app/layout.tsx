import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SOC Forge | SevenWest",
  description: "A browser-first SOC analyst learning and lab platform by SevenWest.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
