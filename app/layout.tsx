import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ASM Vikas | Employee Attendance",
  description: "Secure selfie-based employee attendance for every device.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/asm-vikas-icon.png",
    shortcut: "/asm-vikas-icon.png",
    apple: "/asm-vikas-icon.png",
  },
};

// maximumScale stops iOS Safari auto-zooming the page when a button or input is
// tapped (people can still pinch-zoom elsewhere). viewportFit "cover" is needed
// for the env(safe-area-inset-*) padding the camera screen uses around the notch.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
