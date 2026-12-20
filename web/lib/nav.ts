import type { MessageKey } from "./i18n";

export interface NavItem {
  href: string;
  label: MessageKey;
}

// Shown in the header on wider screens; everything is in the menu.
export const PRIMARY_NAV: NavItem[] = [
  { href: "/fields", label: "navMyFields" },
  { href: "/setup", label: "navSetup" },
  { href: "/replay", label: "navReplay" },
  { href: "/track-record", label: "navRecord" },
];

export const LEARN_NAV: NavItem[] = [
  { href: "/how-it-works", label: "navHow" },
  { href: "/area", label: "areaMap" },
  { href: "/guide", label: "navGuide" },
  { href: "/help", label: "navHelp" },
  { href: "/judges", label: "judgePage" },
];

export function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/fields") return pathname === "/fields" || pathname.startsWith("/field/");
  return pathname === href || pathname.startsWith(`${href}/`);
}
