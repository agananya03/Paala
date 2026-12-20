import { usePathname } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "../lib/i18n";

export default function PageIntro({ title, intro }: { title: string; intro: string }) {
  const { t } = useLanguage();
  const path = usePathname();
  const plate = path === "/guide" ? "mustard" : path === "/how-it-works" ? "frost"
    : path === "/help" || path === "/setup" ? "farmer" : path === "/replay" ? "mist" : "land";
  return (
    <header className="page-intro">
      <div className="page-heading">
      <Link href="/">← {t("backHome")}</Link>
      <h1>{title}</h1>
      <p>{intro}</p>
      </div>
      <div aria-hidden="true" className={`page-photo plate-${plate}`} />
    </header>
  );
}
