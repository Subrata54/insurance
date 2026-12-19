import type { Metadata, Viewport } from "next";
import "./globals.css";
import Shell from "@/components/Shell";

export const metadata: Metadata = {
  title: "RenewDesk — Insurance renewal reminders",
  description: "Track vehicle insurance expiry and send WhatsApp reminders at scale",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased"><Shell>{children}</Shell></body>
    </html>
  );
}
