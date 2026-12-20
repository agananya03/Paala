import type { Metadata } from "next";
import { Noto_Sans_Devanagari, Manrope } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import "./farm.css";
import "./pages.css";
import "./journal.css";
import "./bloom.css";
import "./chat.css"; /* opt-in look, only under <html data-look="bloom"> */
import "./friendly.css"; /* farmer-friendly default surfaces and typography */
import { LanguageProvider } from "../lib/i18n";
import AccountGate from "../components/AccountGate";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import ChatWidget from "../components/ChatWidget";
import SiteBackdrop from "../components/scene/SiteBackdrop";
import { SceneProvider } from "../lib/sceneState";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });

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
    <html lang="hi" suppressHydrationWarning>
      <head>
        {/* Apply the saved palette and look before the first paint. Bloom is the default look.
            Precedence: ?look=bloom / ?look=classic > saved choice (paala.look) > bloom. */}
        <script dangerouslySetInnerHTML={{ __html:
          "(function(){var d=document.documentElement,q=null,l=null,t=null;" +
          "try{q=new URLSearchParams(location.search).get('look')}catch(e){}" +
          "try{if(q==='bloom'||q==='classic')localStorage.setItem('paala.look',q);l=localStorage.getItem('paala.look');t=localStorage.getItem('paala.theme')}catch(e){}" +
          "if(q==='bloom'||(q!=='classic'&&l!=='classic')){d.dataset.look='bloom';d.dataset.theme='dark'}else if(t==='dark')d.dataset.theme='dark'})()",
        }} />
      </head>
      <body className={`${noto.variable} ${manrope.variable} font-sans antialiased`}>
        <LanguageProvider>
          <SceneProvider>
          <SiteBackdrop />
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-6"><AccountGate>{children}</AccountGate></main>
          <SiteFooter />
          <ChatWidget />
          </SceneProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
