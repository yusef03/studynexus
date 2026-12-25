"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { localText } from "@/lib/regelwerk";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { useAddModule, useModuleCatalog } from "@/hooks/queries/study";
import type { StudentModuleResponse, UserProgramResponse } from "@/types/study";

interface Props {
  program: UserProgramResponse;
  studentModules: StudentModuleResponse[];
  onClose: () => void;
}

const CATALOG = "catalog";
const EXTRA = "extra";

export function AddModuleModal({ program, studentModules, onClose }: Props) {
  const t = useTranslations("dashboard.addModule");
  const locale = useLocale();
  const { regelwerk } = program;
  const { data: catalog = [], isLoading, isError } = useModuleCatalog(program.exam_regulation_id);
  const addModule = useAddModule();

  // CATALOG, EXTRA oder die ID eines Sammelmoduls
  const [mode, setMode] = useState(CATALOG);
  const [moduleId, setModuleId] = useState("");
  const [name, setName] = useState("");
  const [ects, setEcts] = useState("");
  const [benotet, setBenotet] = useState(true);
  const [kategorie, setKategorie] = useState("");

  const added = new Set(studentModules.map((sm) => sm.module_id));
  const wahlmodule = catalog.filter((m) => m.modul_typ !== "PFLICHT");
  const available = wahlmodule.filter((m) => !added.has(m.id));
  const gewaehlt = studentModules.filter((sm) => sm.module?.modul_typ === "WAHLPFLICHT").length;
  const noetig = regelwerk.wahlpflicht?.anzahl;

  const sammelmodule = regelwerk.sammelmodule.flatMap((regel) => {
    const modul = catalog.find((m) => m.kuerzel === regel.modul);
    return modul ? [{ regel, modul }] : [];
  });
  const sammel = sammelmodule.find((s) => s.modul.id === mode);
  const vorhanden = studentModules.filter((sm) => sm.parent_module_id === mode).length;

  const changeMode = (next: string) => {
    setMode(next);
    setKategorie("");
    const regel = sammelmodule.find((s) => s.modul.id === next)?.regel;
    setEcts(regel ? String(regel.ects_pro_fach) : "");
  };

  const applySuggestion = (index: string) => {
    const vorschlag = sammel?.regel.vorschlaege[Number(index)];
    if (index === "" || !vorschlag) return;
    setName(vorschlag.name);
    setEcts(String(vorschlag.ects));
    setKategorie(vorschlag.kategorie ?? "");
  };

  const handleSave = () => {
    const body =
      mode === CATALOG
        ? { module_id: moduleId }
        : {
            custom_name: name.trim(),
            custom_ects: Number(ects),
            custom_ist_benotet: benotet,
            ...(sammel && { parent_module_id: sammel.modul.id, kategorie: kategorie || null }),
          };
    addModule.mutate(body, { onSuccess: onClose });
  };

  const canSave =
    mode === CATALOG ? !!moduleId : name.trim().length > 0 && Number.isInteger(Number(ects)) && Number(ects) > 0;

  const modes = [
    { key: CATALOG, title: t("modeCatalog"), desc: noetig ? t("modeCatalogDesc", { n: noetig, total: wahlmodule.length }) : "" },
    ...sammelmodule.map(({ regel, modul }) => ({
      key: modul.id,
      title: modul.name,
      desc: t("modeSubjectDesc", { n: regel.anzahl, ects: regel.ects_pro_fach }),
    })),
    { key: EXTRA, title: t("modeExtra"), desc: regelwerk.zusatzmodule_zaehlen ? t("modeExtraCounts") : t("modeExtraDesc") },
  ];

  return (
    <Dialog
      title={t("title")}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={addModule.isPending}>{t("close")}</Button>
          <Button onClick={handleSave} disabled={!canSave || addModule.isPending || isLoading || isError}>
            {addModule.isPending ? t("saving") : t("save")}
          </Button>
        </>
      }
    >
          {isLoading && <p className="text-sm text-muted-foreground">{t("loading")}</p>}
          {isError && <p className="text-sm text-destructive" role="alert">{t("loadError")}</p>}

          {!isLoading && !isError && (
            <>
              <div className="space-y-2">
                {modes.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={mode === m.key}
                    onClick={() => changeMode(m.key)}
                    className={cn(
                      "w-full rounded-md border px-3 py-2 text-left transition-colors",
                      mode === m.key
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-input text-muted-foreground hover:border-foreground/40",
                    )}
                  >
                    <div className="font-medium text-sm">{m.title}</div>
                    {m.desc && <div className="text-xs opacity-80 mt-0.5">{m.desc}</div>}
                  </button>
                ))}
              </div>

              {mode === CATALOG && (
                <div className="space-y-1.5">
                  <Label htmlFor="add-module-select">{t("selectModuleLabel")}</Label>
                  {available.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("noModules")}</p>
                  ) : (
                    <Select id="add-module-select" value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
                      <option value="">{t("selectModule")}</option>
                      {available.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.kuerzel ? `${m.kuerzel} – ` : ""}{m.name} ({m.ects} ECTS)
                        </option>
                      ))}
                    </Select>
                  )}
                  {noetig !== undefined && (
                    <p className="text-xs text-muted-foreground">
                      {gewaehlt < noetig ? t("chosen", { count: gewaehlt, max: noetig }) : t("moreThanNeeded", { max: noetig })}
                    </p>
                  )}
                </div>
              )}

              {mode !== CATALOG && (
                <>
                  {sammel && sammel.regel.vorschlaege.length > 0 && (
                    <div className="space-y-1.5">
                      <Label htmlFor="add-suggestion">{t("suggestion")}</Label>
                      <Select id="add-suggestion" defaultValue="" onChange={(e) => applySuggestion(e.target.value)}>
                        <option value="">{t("suggestionNone")}</option>
                        {sammel.regel.vorschlaege.map((v, i) => (
                          <option key={v.name} value={i}>{v.name}</option>
                        ))}
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="add-custom-name">{t("customName")}</Label>
                    <Input id="add-custom-name" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>

                  {sammel && sammel.regel.kategorien.length > 0 && (
                    <div className="space-y-1.5">
                      <Label htmlFor="add-category">{t("category")}</Label>
                      <Select id="add-category" value={kategorie} onChange={(e) => setKategorie(e.target.value)}>
                        <option value="">{t("categoryNone")}</option>
                        {sammel.regel.kategorien.map((k) => (
                          <option key={k.key} value={k.key}>{localText(k.name, locale)}</option>
                        ))}
                      </Select>
                      {sammel.regel.kategorien.filter((k) => k.mindestens > 0).map((k) => (
                        <p key={k.key} className="text-xs text-muted-foreground">
                          {t("categoryMin", { n: k.mindestens, name: localText(k.name, locale) })}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="add-custom-ects">{t("customEcts")}</Label>
                    <Input id="add-custom-ects" type="number" min="1" max="60" value={ects} onChange={(e) => setEcts(e.target.value)} />
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input type="checkbox" checked={benotet} onChange={(e) => setBenotet(e.target.checked)} className="h-4 w-4 rounded border-input" />
                    {t("isGraded")}
                  </label>

                  {sammel && (
                    <p className="text-xs text-muted-foreground">
                      {vorhanden < sammel.regel.anzahl
                        ? t("chosen", { count: vorhanden, max: sammel.regel.anzahl })
                        : t("moreThanNeeded", { max: sammel.regel.anzahl })}
                    </p>
                  )}
                </>
              )}
            </>
          )}

          {addModule.isError && <Hinweis art="fehler">{addModule.error.message || t("saveError")}</Hinweis>}
    </Dialog>
  );
}
