import type { Metadata } from "next";
import { Noto_Sans_Devanagari } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { LanguageProvider } from "../lib/i18n";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import SiteBackdrop from "../components/scene/SiteBackdrop";
import { SceneProvider } from "../lib/sceneState";

const noto = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sans-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Paala — field-level frost warning",
  description: "Field-level frost risk warnings and crop protection advice for Indian farmers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi">
      <body className={`${noto.variable} font-sans antialiased`}>
        <LanguageProvider>
          <SceneProvider>
          <SiteBackdrop />
          <SiteHeader />
          <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">{children}</main>
          <SiteFooter />
          </SceneProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
