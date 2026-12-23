import { describe, expect, it } from "vitest";
import { BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT, type BasispauschalierungVorjahrAT, pruefeBasispauschalierungUmsatzgrenzeAT } from "./index.ts";

const pruefe = (vorjahr: BasispauschalierungVorjahrAT, jahr = 2026) => pruefeBasispauschalierungUmsatzgrenzeAT({ jahr, vorjahr });
const bestaetigt = (umsatz: number): BasispauschalierungVorjahrAT => ({ art: "bestaetigt", umsatz });

describe("Jahreswerte (§ 17 Abs. 1 und 2 Z 2 EStG 1988, § 124b Z 474 EStG 1988)", () => {
  it.each([
    [2024, 22_000_000, 1200, 2_640_000, 600, 1_320_000],
    [2025, 32_000_000, 1350, 4_320_000, 600, 1_920_000],
    [2026, 42_000_000, 1500, 6_300_000, 600, 2_520_000],
    [2027, 42_000_000, 1500, 6_300_000, 600, 2_520_000],
  ])("%i", (jahr, umsatzgrenze, satz, hoechstbetrag, reduzierterSatz, reduzierterHoechstbetrag) => {
    expect(BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.find((stand) => stand.jahr === jahr)).toMatchObject({
      umsatzgrenze,
      allgemein: { satz, hoechstbetrag },
      reduziert: { satz: reduzierterSatz, hoechstbetrag: reduzierterHoechstbetrag },
    });
  });

  it("enthält nur die geprüften Jahre, jedes einmal", () => {
    expect(BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.map(({ jahr }) => jahr)).toEqual([2024, 2025, 2026, 2027]);
  });
});

describe("Umsatzgrenze auf den Cent (§ 17 Abs. 2 Z 2 EStG 1988: „nicht mehr als“)", () => {
  it.each([
    [2024, 22_000_000],
    [2025, 32_000_000],
    [2026, 42_000_000],
    [2027, 42_000_000],
  ])("%i: genau die Grenze ist eingehalten, ein Cent mehr nicht", (jahr, umsatzgrenze) => {
    expect(pruefe(bestaetigt(umsatzgrenze), jahr)).toEqual({ status: "eingehalten", rechtsstand: jahr, umsatzgrenze });
    expect(pruefe(bestaetigt(umsatzgrenze + 1), jahr)).toEqual({ status: "ueberschritten", rechtsstand: jahr, umsatzgrenze });
  });

  it("nimmt die Grenze des Veranlagungsjahres, nicht die des Vorjahres: 400.000 € aus 2025 für 2026", () => {
    expect(pruefe(bestaetigt(40_000_000), 2026)).toMatchObject({ status: "eingehalten", umsatzgrenze: 42_000_000 });
    expect(pruefe(bestaetigt(40_000_000), 2025)).toMatchObject({ status: "ueberschritten", umsatzgrenze: 32_000_000 });
  });

  it("wertet einen bestätigten Vorjahresumsatz von 0 € als eingehalten", () => {
    expect(pruefe(bestaetigt(0))).toMatchObject({ status: "eingehalten" });
  });
});

describe("Sonderfälle des Vorjahres (EStR 2000 Rz 4103)", () => {
  it("rechnet nicht auf ein volles Jahr hoch: 300.000 € aus sechs Monaten bleiben 300.000 €", () => {
    expect(pruefe(bestaetigt(30_000_000))).toMatchObject({ status: "eingehalten" });
  });

  it.each(["neueroeffnung", "einzelrechtsnachfolge"] as const)("%s: Ohne Vorjahresumsatz gilt die Grenze nicht", (art) => {
    expect(pruefe({ art })).toEqual({ status: "grenze-gilt-nicht", rechtsstand: 2026, grund: art });
  });

  it("nimmt bei Gesamtrechtsnachfolge den Umsatz des Rechtsvorgängers", () => {
    expect(pruefe({ art: "gesamtrechtsnachfolge", umsatz: 42_000_000 })).toMatchObject({ status: "eingehalten" });
    expect(pruefe({ art: "gesamtrechtsnachfolge", umsatz: 42_000_001 })).toMatchObject({ status: "ueberschritten" });
  });

  it("verlangt bei unbekanntem Vorjahr eine Klärung, statt 0 € oder eine Neueröffnung anzunehmen", () => {
    expect(pruefe({ art: "unbekannt" })).toEqual({ status: "klaerungsbedarf", grund: "vorjahresumsatz" });
  });
});

describe("Nicht unterstützte Jahre und ungültige Eingaben", () => {
  it.each([2023, 2028])("%i: rechnet nicht mit den Werten eines anderen Jahres", (jahr) => {
    expect(pruefe(bestaetigt(1_000_000), jahr)).toEqual({ status: "rechtsstand-nicht-unterstuetzt" });
  });

  it.each([2026.5, Number.NaN])("Jahr %d ist ungültig", (jahr) => {
    expect(pruefe(bestaetigt(1_000_000), jahr)).toEqual({ status: "ungueltige-eingabe", feld: "jahr" });
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])("Umsatz %d ist ungültig", (umsatz) => {
    expect(pruefe(bestaetigt(umsatz))).toEqual({ status: "ungueltige-eingabe", feld: "vorjahr.umsatz" });
    expect(pruefe({ art: "gesamtrechtsnachfolge", umsatz })).toEqual({ status: "ungueltige-eingabe", feld: "vorjahr.umsatz" });
  });

  it("meldet eine unbekannte Art des Vorjahres", () => {
    expect(pruefe({ art: "geschaetzt" } as unknown as BasispauschalierungVorjahrAT)).toEqual({ status: "ungueltige-eingabe", feld: "vorjahr.art" });
  });
});
