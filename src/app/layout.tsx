import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClipPulse",
  description: "Campaign tracking and verified clipper earnings.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
