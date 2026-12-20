import type { Metadata } from "next";
import HowItWorksView from "../../components/HowItWorksView";

export const metadata: Metadata = { title: "How it works · Paala" };

export default function Page() {
  return <HowItWorksView />;
}
