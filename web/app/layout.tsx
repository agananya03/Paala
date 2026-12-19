import type { Metadata } from "next";
import { Noto_Sans_Devanagari } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { LanguageProvider } from "../lib/i18n";
import SiteHeader from "../components/SiteHeader";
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
          <footer className="border-t border-white/10 bg-[#050914]/60 px-4 py-6 text-center text-xs text-white/60 backdrop-blur sm:px-6">
            Paala · Open-Meteo data CC BY 4.0
          </footer>
          </SceneProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
