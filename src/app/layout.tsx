import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "redroofhouse studio - ระบบแทรกกิ้งงานรายเดือน",
  description: "Kanban Board ส่วนตัวสำหรับจัดการงานรายเดือน พร้อมเชื่อมต่อ Supabase Cloud",
  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th">
      <body className="antialiased selection:bg-indigo-500 selection:text-white overflow-x-clip max-w-full">
        {children}
      </body>
    </html>
  );
}
