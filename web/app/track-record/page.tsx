import type { Metadata } from "next";
import TrackRecordView from "../../components/TrackRecordView";

export const metadata: Metadata = { title: "Track record · Paala" };

export default function Page() {
  return <TrackRecordView />;
}
