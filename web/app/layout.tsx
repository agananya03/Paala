import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { LanguageProvider } from "../lib/i18n";
import SiteHeader from "../components/SiteHeader";

export const metadata: Metadata = {
  title: "Paala — field-level frost warning",
  description: "Field-level frost risk warnings and crop protection advice for Indian farmers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi">
      <body className="font-sans antialiased">
        <LanguageProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">{children}</main>
          <footer className="border-t border-stone-200 px-4 py-6 text-center text-xs text-stone-500 sm:px-6">
            Paala · Open-Meteo data CC BY 4.0
          </footer>
        </LanguageProvider>
      </body>
    </html>
  );
}
