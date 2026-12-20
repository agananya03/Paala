"use client";

import FieldsBoard from "../../components/FieldsBoard";
import PageIntro from "../../components/PageIntro";
import { useLanguage } from "../../lib/i18n";

export default function FieldsPage() {
  const { t } = useLanguage();
  return (
    <div className="space-y-4">
      <PageIntro title={t("boardTitle")} intro={t("boardIntro")} />
      <FieldsBoard />
    </div>
  );
}
