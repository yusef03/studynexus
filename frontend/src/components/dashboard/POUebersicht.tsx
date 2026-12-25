"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Calculator, CheckCircle2, Circle, ExternalLink, Info, Lock, RotateCcw, Shield, Shuffle } from "lucide-react";
import { Hinweis, Laden, Seitenkopf } from "@/components/ui/feedback";
import { useModuleCatalog, useUserProgram, useUserStats } from "@/hooks/queries/study";
import { PruefungsartChip } from "@/components/study/PruefungsartChip";
import { anforderungen, formatNote, localText } from "@/lib/regelwerk";
import { cn } from "@/lib/utils";

function SectionCard({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="bg-card border rounded-xl shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-6 py-4 border-b bg-muted/20 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-primary">
        {icon}
        <h2 className="font-semibold text-sm">{title}</h2>
      </div>
      <div className="px-6 py-4">{children}</div>
    </section>
  );
}

function Rules({ items }: { items: (string | null | false | undefined)[] }) {
  return (
    <ul className="space-y-2 list-disc pl-4 marker:text-primary">
      {items.filter((x): x is string => !!x).map((x) => <li key={x} className="text-sm">{x}</li>)}
    </ul>
  );
}

/** Zeigt die Regeln der eigenen Prüfungsordnung. Alle Inhalte kommen aus Regelwerk und Modulkatalog. */
export function POUebersicht() {
  const t = useTranslations("dashboard.poUebersicht");
  const tReq = useTranslations("dashboard.requirements");
  const locale = useLocale();
  const { data: stats, isLoading: statsLoading } = useUserStats();
  const { data: program, isLoading: programLoading } = useUserProgram();
  const { data: catalog = [] } = useModuleCatalog(program?.exam_regulation_id);

  const r = program?.regelwerk;
  const kuerzel = (list: typeof catalog) => list.map((m) => m.kuerzel ?? m.name).join(", ");
  const abweichend = r ? catalog.filter((m) => m.max_versuche !== r.versuche.standard) : [];
  const unbenotet = catalog.filter((m) => !m.ist_benotet);
  const wahlpflicht = catalog.filter((m) => m.modul_typ === "WAHLPFLICHT");

  return (
    <div className="max-w-4xl space-y-6">
      <Seitenkopf
        title={t("title")}
        description={program ? `${program.program.name} (${program.program.abschluss}) · ${program.exam_regulation.version}` : t("subtitle")}
      />

      {(statsLoading || programLoading) && <Laden text={t("loading")} />}

      {program && !program.regelwerk_hinterlegt && <Hinweis art="warnung">{t("noRules")}</Hinweis>}

      {r && (
        <>
          {stats && stats.meilensteine.length > 0 && (
            <SectionCard icon={<Lock />} title={t("milestones")}>
              <ul className="divide-y">
                {stats.meilensteine.map((m) => (
                  <li key={m.key} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{localText(m.name, locale)}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{anforderungen(m, tReq).join(" · ")}</p>
                    </div>
                    <span className={cn("inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap", m.erfuellt ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                      {m.erfuellt ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                      {m.erfuellt ? t("met") : t("open")}
                    </span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          <SectionCard icon={<BookOpen />} title={t("grades")}>
            {r.bewertung.praedikate.length > 0 && (
              <dl className="divide-y mb-4">
                {r.bewertung.praedikate.map((p, i, alle) => {
                  const noten = r.bewertung.noten.filter((n) => n <= p.bis && (i === 0 || n > alle[i - 1].bis));
                  return (
                    <div key={p.bis} className="flex justify-between gap-4 py-2 text-sm">
                      <dt className="font-medium">{localText(p.name, locale)}</dt>
                      <dd className="text-muted-foreground tabular-nums">{noten.map((n) => formatNote(n, locale)).join(" · ")}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
            <p className="text-xs text-muted-foreground">{t("passLimit", { note: formatNote(r.bewertung.bestanden_bis, locale) })}</p>
          </SectionCard>

          <SectionCard icon={<Calculator />} title={t("finalGrade")}>
            <Rules
              items={[
                t(`weighting.${r.bewertung.gewichtung}`),
                t(`rounding.${r.bewertung.rundung}`, { n: r.bewertung.nachkommastellen }),
                r.bewertung.auszeichnung_bis !== null && t("distinction", { note: formatNote(r.bewertung.auszeichnung_bis, locale) }),
                unbenotet.length > 0 && t("ungraded", { list: kuerzel(unbenotet) }),
              ]}
            />
          </SectionCard>

          {(r.wahlpflicht || r.sammelmodule.length > 0) && (
            <SectionCard icon={<Shuffle />} title={t("choices")}>
              <Rules
                items={[
                  r.wahlpflicht && t("electives", { n: r.wahlpflicht.anzahl, total: wahlpflicht.length }),
                  ...r.sammelmodule.flatMap((s) => [
                    t("subjects", {
                      name: catalog.find((m) => m.kuerzel === s.modul)?.name ?? s.modul,
                      n: s.anzahl,
                      ects: s.ects_pro_fach,
                    }),
                    ...s.kategorien.filter((k) => k.mindestens > 0).map((k) => t("subjectsMin", { n: k.mindestens, name: localText(k.name, locale) })),
                  ]),
                  !r.zusatzmodule_zaehlen && t("extraNotCounted"),
                ]}
              />
            </SectionCard>
          )}

          <SectionCard icon={<RotateCcw />} title={t("attempts")}>
            <Rules
              items={[
                t("attemptsStandard", { n: r.versuche.standard }),
                ...abweichend.map((m) => t("attemptsModule", { name: m.name, n: m.max_versuche })),
                r.versuche.wiederholungsfrist_monate !== null && t("retakeDeadline", { n: r.versuche.wiederholungsfrist_monate }),
                r.versuche.ergaenzungspruefungen_max !== null && t("oralExams", { n: r.versuche.ergaenzungspruefungen_max }),
                r.versuche.verbesserungen_max !== null && t("improvements", { n: r.versuche.verbesserungen_max }),
                r.versuche.verbesserung_bis_semester !== null && t("improvementsUntil", { n: r.versuche.verbesserung_bis_semester }),
              ]}
            />
          </SectionCard>

          {r.pruefungsarten.length > 0 && (
            <SectionCard icon={<Shield />} title={t("examTypes")}>
              <ul className="divide-y">
                {r.pruefungsarten.map((p) => (
                  <li key={p.kuerzel} className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 py-2.5">
                    <span className="sm:w-56 shrink-0"><PruefungsartChip kuerzel={p.kuerzel} regelwerk={r} /></span>
                    <span className="text-xs text-muted-foreground">{kuerzel(catalog.filter((m) => m.pruefungsart === p.kuerzel))}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          {r.hinweise.length > 0 && (
            <SectionCard icon={<Info />} title={t("notes")}>
              <Rules items={r.hinweise.map((h) => localText(h, locale))} />
            </SectionCard>
          )}

          {r.quellen.length > 0 && (
            <div className="text-xs text-muted-foreground space-y-1">
              <p>{t("disclaimer")}</p>
              {r.quellen.map((q) => (
                <p key={q.name}>
                  {t("source")}:{" "}
                  {q.url ? (
                    <a href={q.url} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1">
                      {q.name} <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : q.name}
                </p>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
