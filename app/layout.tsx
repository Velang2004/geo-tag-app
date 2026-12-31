import "./globals.css";
export const metadata = {
  title: "Geo Tag App • Geo Tag Dashboard",
  description: "Manage physical verification photos and field assignments.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
