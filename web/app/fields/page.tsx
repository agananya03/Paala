import type { Metadata } from "next";
import FieldsPage from "./FieldsPage";

export const metadata: Metadata = { title: "My fields · Paala" };

export default function Page() {
  return <FieldsPage />;
}
