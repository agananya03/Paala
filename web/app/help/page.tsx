import type { Metadata } from "next";
import HelpView from "../../components/HelpView";

export const metadata: Metadata = { title: "Help · Paala" };

export default function Page() {
  return <HelpView />;
}
