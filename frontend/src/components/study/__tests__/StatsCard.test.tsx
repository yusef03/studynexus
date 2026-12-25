import { screen } from "@testing-library/react";
import { StatsCard } from "../StatsCard";
import { mockApi } from "@/test/fixtures";
import { renderApp } from "@/test/render";
import type { StatsResponse } from "@/types/study";

const stats: StatsResponse = {
  gpa: 1.67, gpa_genau: 1.672, praedikat: { de: "Prima", en: "Great" }, auszeichnung: true, erreichte_ects: 42, zusatz_ects: 5,
  gesamt_ects: 210, fortschritt_prozent: 20, bestandene_module: 7, nicht_bestandene_module: 1, offene_module: 9, meilensteine: [],
};
const STATS = "GET /api/me/stats";

describe("StatsCard", () => {
  it("zeigt Note, Prädikat, ECTS und Fortschritt", async () => {
    mockApi({ [STATS]: stats, "GET /api/me/plan": { abschluss_semester: "2028S", abschluss_fachsemester: 8 } });
    renderApp(<StatsCard />);
    expect(await screen.findByText("1,67")).toBeInTheDocument();
    expect(screen.getByText("Prima · mit Auszeichnung · genau 1,672")).toBeInTheDocument();
    expect(screen.getByText("+ 5 ECTS zusätzlich")).toBeInTheDocument();
    expect(await screen.findByText("SoSe 2028")).toBeInTheDocument();
    expect(screen.getByText("nach 8 Semestern")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
  });

  it("nutzt die Sprache der Oberfläche", async () => {
    mockApi({ [STATS]: stats });
    renderApp(<StatsCard />, "en");
    expect(await screen.findByText("1.67")).toBeInTheDocument();
    expect(screen.getByText(/Great · with distinction/)).toBeInTheDocument();
  });

  it("kommt ohne Noten aus", async () => {
    mockApi({ [STATS]: { ...stats, gpa: null, gpa_genau: null, praedikat: null, auszeichnung: false, zusatz_ects: 0 } });
    renderApp(<StatsCard />);
    expect(await screen.findAllByText("—")).toHaveLength(2);
    expect(screen.queryByText(/zusätzlich/)).not.toBeInTheDocument();
  });

  it("meldet Ladefehler", async () => {
    mockApi({});
    renderApp(<StatsCard />);
    expect(await screen.findByText("Fehler beim Laden der Statistiken")).toBeInTheDocument();
  });
});
