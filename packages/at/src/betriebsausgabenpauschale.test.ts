import { describe, expect, it } from "vitest";
import { type BetriebsausgabenpauschaleEingabeAT, berechneBetriebsausgabenpauschaleAT } from "./index.ts";

/** 2026 mit allgemeinem Satz, Vorjahresumsatz 100.000 € und bestätigten übrigen Voraussetzungen */
const berechne = (eingabe: Partial<BetriebsausgabenpauschaleEingabeAT>) =>
  berechneBetriebsausgabenpauschaleAT({
    jahr: 2026,
    vorjahr: { art: "bestaetigt", umsatz: 10_000_000 },
    voraussetzungen: "bestaetigt",
    satz: "allgemein",
    umsatz: 10_000_000,
    ersetzteReisekosten: 0,
    ...eingabe,
  });

describe("Pauschale vom Umsatz (§ 17 Abs. 1 EStG 1988)", () => {
  it.each([
    [2024, "allgemein", 10_000_000, 1_200_000],
    [2025, "allgemein", 10_000_000, 1_350_000],
    [2026, "allgemein", 10_000_000, 1_500_000],
    [2026, "reduziert", 10_000_000, 600_000],
    [2027, "allgemein", 10_000_000, 1_500_000],
    [2026, "allgemein", 6_000_000, 900_000], // EStR 2000 Rz 4112a
    [2026, "allgemein", 20_000_000, 3_000_000], // EStR 2000 Rz 4132: 240.000 € brutto, gerechnet wird von 200.000 € netto
    [2026, "allgemein", 0, 0],
  ] as const)("%i, %s: Umsatz %i Cent ergibt %i Cent", (jahr, satz, umsatz, pauschale) => {
    expect(berechne({ jahr, satz, umsatz })).toMatchObject({ status: "berechnet", rechtsstand: jahr, pauschale, hoechstbetragErreicht: false });
  });

  it("nennt Bemessungsgrundlage, Satz und Höchstbetrag zur Pauschale", () => {
    expect(berechne({ satz: "reduziert" })).toEqual({
      status: "berechnet",
      rechtsstand: 2026,
      bemessungsgrundlage: 10_000_000,
      satz: 600,
      hoechstbetrag: 2_520_000,
      pauschale: 600_000,
      hoechstbetragErreicht: false,
    });
  });

  it.each([
    [2026, 1_000_002, 150_000], // 1.500,003 €
    [2026, 1_000_030, 150_005], // 1.500,045 €
    [2025, 3_333_300, 449_996], // 4.499,955 €
  ])("rundet kaufmännisch auf Cent: %i, Umsatz %i Cent", (jahr, umsatz, pauschale) => {
    expect(berechne({ jahr, umsatz })).toMatchObject({ pauschale });
  });
});

describe("Höchstbetrag (§ 17 Abs. 1 EStG 1988, EStR 2000 Rz 4113)", () => {
  it.each([
    [2024, "allgemein", 2_640_000],
    [2024, "reduziert", 1_320_000],
    [2025, "allgemein", 4_320_000],
    [2025, "reduziert", 1_920_000],
    [2026, "allgemein", 6_300_000],
    [2026, "reduziert", 2_520_000],
    [2027, "allgemein", 6_300_000],
    [2027, "reduziert", 2_520_000],
  ] as const)("%i, %s: 500.000 € Umsatz ergeben höchstens %i Cent", (jahr, satz, pauschale) => {
    expect(berechne({ jahr, satz, umsatz: 50_000_000 })).toMatchObject({ pauschale, hoechstbetrag: pauschale, hoechstbetragErreicht: true });
  });

  it("ist 2026 mit genau 420.000 € Umsatz erreicht, mit 419.999 € nicht", () => {
    expect(berechne({ umsatz: 42_000_000 })).toMatchObject({ pauschale: 6_300_000, hoechstbetragErreicht: true });
    expect(berechne({ umsatz: 41_999_900 })).toMatchObject({ pauschale: 6_299_985, hoechstbetragErreicht: false });
  });
});

describe("Ersetzte Reise- und Fahrtkosten (§ 17 Abs. 1 EStG 1988, EStR 2000 Rz 4127a)", () => {
  it.each([
    ["mindern den Umsatz", 6_000_000, 100_000, 5_900_000, 885_000],
    ["werden vor dem Höchstbetrag abgezogen", 42_500_000, 1_000_000, 41_500_000, 6_225_000],
    ["können den ganzen Umsatz ausmachen", 100_000, 100_000, 0, 0],
  ])("%s", (_fall, umsatz, ersetzteReisekosten, bemessungsgrundlage, pauschale) => {
    expect(berechne({ umsatz, ersetzteReisekosten })).toMatchObject({ status: "berechnet", bemessungsgrundlage, pauschale, hoechstbetragErreicht: false });
  });
});

describe("Zulässigkeit (§ 17 Abs. 1 bis 3 EStG 1988)", () => {
  it("rechnet mit genau der Umsatzgrenze im Vorjahr, mit einem Cent mehr nicht", () => {
    expect(berechne({ vorjahr: { art: "bestaetigt", umsatz: 42_000_000 } })).toMatchObject({ status: "berechnet", pauschale: 1_500_000 });
    expect(berechne({ vorjahr: { art: "bestaetigt", umsatz: 42_000_001 } })).toEqual({ status: "nicht-zulaessig", grund: "umsatzgrenze" });
  });

  it("rechnet bei einer Neugründung auch mit 500.000 € im laufenden Jahr (EStR 2000 Rz 4103)", () => {
    expect(berechne({ vorjahr: { art: "neugruendung" }, umsatz: 50_000_000 })).toMatchObject({ status: "berechnet", pauschale: 6_300_000 });
  });

  it("verlangt eine Klärung, wenn Vorjahr oder übrige Voraussetzungen unbekannt sind", () => {
    expect(berechne({ vorjahr: { art: "unbekannt" } })).toEqual({ status: "klaerungsbedarf", grund: "vorjahr" });
    expect(berechne({ voraussetzungen: "unbekannt" })).toEqual({ status: "klaerungsbedarf", grund: "voraussetzungen" });
  });

  it.each(["einkunftsart", "buchfuehrung", "sperrfrist"] as const)("ist nicht zulässig und nennt den Grund: %s", (grund) => {
    expect(berechne({ voraussetzungen: grund })).toEqual({ status: "nicht-zulaessig", grund });
  });

  it("meldet einen feststehenden Ausschluss auch, wenn anderes noch zu klären ist", () => {
    expect(berechne({ vorjahr: { art: "bestaetigt", umsatz: 42_000_001 }, voraussetzungen: "unbekannt", satz: "unbekannt" })).toEqual({
      status: "nicht-zulaessig",
      grund: "umsatzgrenze",
    });
    expect(berechne({ vorjahr: { art: "unbekannt" }, voraussetzungen: "buchfuehrung" })).toEqual({ status: "nicht-zulaessig", grund: "buchfuehrung" });
    expect(berechne({ voraussetzungen: "sperrfrist", satz: "unbekannt" })).toEqual({ status: "nicht-zulaessig", grund: "sperrfrist" });
  });
});

describe("Keine Berechnung", () => {
  it("nimmt bei unbekanntem Satz nicht den höheren an (EStR 2000 Rz 4114)", () => {
    expect(berechne({ satz: "unbekannt" })).toEqual({ status: "klaerungsbedarf", grund: "satz" });
  });

  it.each([2023, 2028])("unterstützt %i nicht", (jahr) => {
    expect(berechne({ jahr })).toEqual({ status: "rechtsstand-nicht-unterstuetzt" });
  });

  it.each([-1, 0.5, Number.NaN, "100" as unknown as number])("weist den Betrag %s zurück", (betrag) => {
    expect(berechne({ umsatz: betrag })).toEqual({ status: "ungueltige-eingabe", feld: "umsatz" });
    expect(berechne({ ersetzteReisekosten: betrag })).toEqual({ status: "ungueltige-eingabe", feld: "ersetzteReisekosten" });
  });

  it("weist mehr ersetzte Reisekosten als Umsatz zurück", () => {
    expect(berechne({ umsatz: 100_000, ersetzteReisekosten: 100_001 })).toEqual({ status: "ungueltige-eingabe", feld: "ersetzteReisekosten" });
  });

  it("weist unbekannte Werte und ein ungültiges Vorjahr zurück, statt damit zu rechnen", () => {
    expect(berechne({ satz: "hoch" as "allgemein" })).toEqual({ status: "ungueltige-eingabe", feld: "satz" });
    expect(berechne({ voraussetzungen: "ja" as "bestaetigt" })).toEqual({ status: "ungueltige-eingabe", feld: "voraussetzungen" });
    expect(berechne({ vorjahr: { art: "bestaetigt", umsatz: -1 } })).toEqual({ status: "ungueltige-eingabe", feld: "vorjahr.umsatz" });
  });
});
