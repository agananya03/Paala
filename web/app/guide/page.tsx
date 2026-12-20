import type { Metadata } from "next";
import GuideView from "../../components/GuideView";

export const metadata: Metadata = { title: "Frost guide · Paala" };

export default function Page() {
  return <GuideView />;
}
