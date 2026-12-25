"use client";

import { useLocale, useTranslations } from "next-intl";
import { Select } from "@/components/ui/select";
import { useUserModules } from "@/hooks/queries/study";
import { modulName } from "@/lib/module";
import { semesterLabel } from "@/lib/semesterUtils";

interface Props {
  id: string;
  value: string | null;
  onChange: (id: string | null, name: string | null) => void;
}

export function ModuleSelect({ id, value, onChange }: Props) {
  const t = useTranslations("common");
  const locale = useLocale();
  const { data: gruppen = [] } = useUserModules();
  return (
    <Select
      id={id}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null, e.target.value ? e.target.selectedOptions[0].text : null)}
    >
      <option value="">{t("noModule")}</option>
      {gruppen.map((g) => (
        <optgroup key={g.semester ?? "offen"} label={g.semester ? semesterLabel(g.semester, locale) : t("withoutSemester")}>
          {g.modules.map((sm) => <option key={sm.id} value={sm.id}>{modulName(sm)}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}
