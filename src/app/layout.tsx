import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";
import "./studio.css";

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
