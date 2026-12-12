import { describe, expect, it } from "vitest";
import { lineareJahresAfa } from "./index.ts";

const anlage = { afaBasis: 120_000, nutzungsdauer: 3, inbetriebnahme: "2026-07-01" };

describe("Österreichische lineare Jahres-AfA", () => {
  it.each([
    ["2026-01-01", 2026, 40_000, 80_000],
    ["2026-06-30", 2026, 40_000, 80_000],
    ["2026-07-01", 2025, 0, 120_000],
    ["2026-07-01", 2026, 20_000, 100_000],
    ["2026-07-01", 2027, 40_000, 60_000],
    ["2026-07-01", 2028, 40_000, 20_000],
    ["2026-07-01", 2029, 20_000, 0],
    ["2026-07-01", 2030, 0, 0],
    ["2026-12-31", 2026, 20_000, 100_000],
    ["2028-02-29", 2028, 40_000, 80_000],
    [null, 2026, 0, 120_000],
  ] as const)("berechnet für Inbetriebnahme %s im Jahr %i die AfA und den Restbuchwert", (inbetriebnahme, jahr, afa, restbuchwert) => {
    expect(lineareJahresAfa({ ...anlage, inbetriebnahme }, jahr)).toEqual({ afa, restbuchwert });
  });

  it.each([
    [2026, 16_667, 83_334],
    [2027, 33_334, 50_000],
    [2028, 33_333, 16_667],
    [2029, 16_667, 0],
  ])("rundet bis %i kumulativ auf Cent", (jahr, afa, restbuchwert) => {
    expect(lineareJahresAfa({ ...anlage, afaBasis: 100_001 }, jahr)).toEqual({ afa, restbuchwert });
  });

  it("rundet im arithmetischen Einjahresfall einen halben Cent auf und zählt ihn nur einmal", () => {
    const gering = { ...anlage, afaBasis: 1, nutzungsdauer: 1 };
    expect(lineareJahresAfa(gering, 2026)).toEqual({ afa: 1, restbuchwert: 0 });
    expect(lineareJahresAfa(gering, 2027)).toEqual({ afa: 0, restbuchwert: 0 });
    expect(lineareJahresAfa({ ...gering, nutzungsdauer: 2 }, 2026)).toEqual({ afa: 0, restbuchwert: 1 });
    expect(lineareJahresAfa({ ...gering, afaBasis: 0 }, 2026)).toEqual({ afa: 0, restbuchwert: 0 });
  });

  it.each(["2026-01-01", "2026-07-01"])("schreibt ab %s die Basis centgenau und nur einmal ab", (inbetriebnahme) => {
    const afaBasis = Number.MAX_SAFE_INTEGER;
    let verbleibend = afaBasis;
    for (const jahr of [2025, 2026, 2027, 2028, 2029, 2030]) {
      const ergebnis = lineareJahresAfa({ ...anlage, afaBasis, inbetriebnahme }, jahr);
      if (!ergebnis) throw new Error("Gültige Eingabe ohne Ergebnis");
      expect(ergebnis.afa).toBeGreaterThanOrEqual(0);
      verbleibend -= ergebnis.afa;
      expect(ergebnis.restbuchwert).toBe(verbleibend);
      expect(verbleibend).toBeGreaterThanOrEqual(0);
    }
    expect(verbleibend).toBe(0);
  });

  it("rundet bei arithmetischen Grenzwerten für Betrag und Nutzungsdauer ohne Gleitkommafehler", () => {
    const afaBasis = Number.MAX_SAFE_INTEGER;
    // Ein Jahr dient hier als arithmetischer Grenzwert.
    expect(lineareJahresAfa({ ...anlage, afaBasis, nutzungsdauer: 1 }, 2026)).toEqual({
      afa: 4_503_599_627_370_496,
      restbuchwert: 4_503_599_627_370_495,
    });
    const langeNutzung = { ...anlage, afaBasis, nutzungsdauer: afaBasis, inbetriebnahme: "0001-01-01" };
    expect(lineareJahresAfa(langeNutzung, afaBasis - 1)).toEqual({ afa: 1, restbuchwert: 1 });
    expect(lineareJahresAfa(langeNutzung, afaBasis)).toEqual({ afa: 1, restbuchwert: 0 });
  });

  it.each(["", "2026-02-29", "2028-02-30", "2026-04-31", "2026-13-01", "2026-7-01", "0000-01-01"])(
    "meldet das ungültige Inbetriebnahmedatum %j auch für ein früheres Jahr",
    (inbetriebnahme) => {
      expect(lineareJahresAfa({ ...anlage, inbetriebnahme }, 2025)).toBeNull();
    },
  );

  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity])("meldet die ungültige AfA-Basis %s", (afaBasis) => {
    expect(lineareJahresAfa({ ...anlage, afaBasis, inbetriebnahme: null }, 2026)).toBeNull();
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity])("meldet die ungültige Nutzungsdauer %s", (nutzungsdauer) => {
    expect(lineareJahresAfa({ ...anlage, nutzungsdauer }, 2026)).toBeNull();
  });

  it.each([0, -1, 2026.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity])("meldet das ungültige Wirtschaftsjahr %s", (jahr) => {
    expect(lineareJahresAfa(anlage, jahr)).toBeNull();
  });

  it("meldet eine ungültige Nutzungsdauer auch bei ausstehender Inbetriebnahme", () => {
    expect(lineareJahresAfa({ ...anlage, inbetriebnahme: null, nutzungsdauer: -3 }, 2026)).toBeNull();
  });

  it("meldet ein ungültiges Wirtschaftsjahr auch bei ausstehender Inbetriebnahme", () => {
    expect(lineareJahresAfa({ ...anlage, inbetriebnahme: null }, 2026.5)).toBeNull();
  });
});
