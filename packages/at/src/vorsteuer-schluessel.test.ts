import {
  abziehbareSteuer,
  ACCOUNTS,
  documentPosting,
  type InvoiceTotals,
  inputTaxAccount,
  inputTaxCode,
  isLegacyLineOnNewInputTaxAccount,
  type Kontenrahmen,
  LAND_DE,
  meldeVorsteuerSchluessel,
  type PostingLine,
  verprobeBuchung,
  vorsteuerSchluesselSatz,
  zeilenWieHeute,
} from "@haben/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LAND_AT } from "./land.ts";

/*
 * Steuerschlüssel der Vorsteuer je österreichischem Satz (haben-at#43): `VSt:<Basispunkte>`. Nur das Schreiben hängt am
 * Land, gelesen wird der Satz aus dem Schlüssel.
 */

const rahmen: Kontenrahmen[] = ["SKR03", "SKR04"];

/** Beträge je Satz: [Satz, Netto, Steuer] */
const summen = (...zeilen: [number, number, number][]): InvoiceTotals => {
  const taxes = zeilen.map(([rate, base, tax]) => ({ rate, base, tax }));
  const net = taxes.reduce((s, t) => s + t.base, 0);
  const tax = taxes.reduce((s, t) => s + t.tax, 0);
  return { net, tax, gross: net + tax, taxes };
};

const kurz = (lines: readonly PostingLine[]) => lines.map((l) => [l.account, l.debit, l.credit, l.taxCode]);

describe("Schlüssel VSt:<Basispunkte> lesen", () => {
  it("liest nur kanonische ganze Zahlen im erlaubten Bereich", () => {
    expect(["VSt:2000", "VSt:1000", "VSt:1300", "VSt:490", "VSt:1", "VSt:2500"].map(vorsteuerSchluesselSatz)).toEqual([2000, 1000, 1300, 490, 1, 2500]);
    for (const code of ["VSt:02000", "VSt:abc", "VSt:0", "VSt:2501", "VSt:-100", "VSt:20.5", "VSt:", "VSt: 2000", "VSt:2000 ", "VSt19", "VStAndere", null])
      expect(vorsteuerSchluesselSatz(code), String(code)).toBeNull();
  });

  it("zählt eine Zeile mit VSt:* auf „Abziehbare Vorsteuer“ als Vorsteuer, auch ohne gemeldetes Land", () => {
    for (const kr of rahmen) {
      const konten = ACCOUNTS[kr].vorsteuer;
      expect(isLegacyLineOnNewInputTaxAccount(kr, { account: konten.custom, taxCode: "VSt:2000" })).toBe(false);
      expect(isLegacyLineOnNewInputTaxAccount(kr, { account: konten.custom, taxCode: "VStAndere" })).toBe(false);
      expect(isLegacyLineOnNewInputTaxAccount(kr, { account: konten.custom, taxCode: "VSt:abc" })).toBe(true);
      // Auf den 2020-Konten hat ein AT-Schlüssel nichts verloren
      expect(isLegacyLineOnNewInputTaxAccount(kr, { account: konten[1600], taxCode: "VSt:2000" })).toBe(true);
    }
  });
});

describe("Deutscher Weg bleibt", () => {
  it("bucht ohne gemeldetes Land 19, 7 und einen eigenen Satz wie bisher", () => {
    expect([1900, 700, 1600, 500, 0, 780].map(inputTaxCode)).toEqual(["VSt19", "VSt7", "VSt16", "VSt5", "keineVSt", "VStAndere"]);
    expect(inputTaxCode(2000)).toBe("VStAndere");
    expect(LAND_DE.vorsteuerSchluessel(2000)).toBeNull();
  });
});

describe("Land Österreich", () => {
  beforeAll(() => meldeVorsteuerSchluessel(LAND_AT.vorsteuerSchluessel));
  afterAll(() => meldeVorsteuerSchluessel(LAND_DE.vorsteuerSchluessel));

  it("vergibt nur für die Sätze der Satztabelle einen eigenen Schlüssel", () => {
    expect([2000, 1000, 1300, 490].map(inputTaxCode)).toEqual(["VSt:2000", "VSt:1000", "VSt:1300", "VSt:490"]);
    expect(inputTaxCode(0)).toBe("keineVSt");
    expect(inputTaxCode(1900)).toBe("VSt19");
    expect(inputTaxCode(780)).toBe("VStAndere");
    expect(() => inputTaxCode(2501)).toThrow(RangeError);
  });

  it("bucht alle Sätze auf „Abziehbare Vorsteuer“: SKR03 1570, SKR04 1400", () => {
    for (const rate of [2000, 1000, 1300, 490]) {
      expect(inputTaxAccount("SKR03", rate)).toBe("1570");
      expect(inputTaxAccount("SKR04", rate)).toBe("1400");
    }
  });

  it.each(rahmen)("bucht den Testbeleg mit 20 und 10 % in zwei Vorsteuerzeilen, USt laut Beleg (%s)", (kr) => {
    const totals = summen([2000, 2906, 582], [1000, 291, 29]);
    expect(totals.gross).toBe(3808);
    const lines = documentPosting(totals, "buero", kr, "einzelunternehmen", "bank");
    const vorsteuer = inputTaxAccount(kr, 2000);
    expect(lines.filter((l) => l.account === vorsteuer).map((l) => [l.debit, l.taxCode])).toEqual([
      [582, "VSt:2000"],
      [29, "VSt:1000"],
    ]);
    expect(lines.reduce((s, l) => s + l.debit - l.credit, 0)).toBe(0);
    // 29,06 € zu 20 % wären 5,81 €; der Belegwert 5,82 € bleibt und liegt in der Toleranz der Verprobung
    for (const versteuerung of ["ist", "soll"] as const) expect(verprobeBuchung(kr, versteuerung, lines)).toEqual([]);
  });

  it.each(rahmen)("verprobt jeden Satz für sich, obwohl sich die Sätze ein Konto teilen (%s)", (kr) => {
    const lines = documentPosting(summen([2000, 10_000, 2000], [1000, 10_000, 1000]), "buero", kr, "einzelunternehmen", "bank");
    // Vorsteuer beider Sätze vertauscht: Die Summe auf dem Konto stimmt, je Satz nicht
    const vertauscht = lines.map((l) =>
      l.account !== inputTaxAccount(kr, 2000) ? l : { ...l, taxCode: l.taxCode === "VSt:2000" ? ("VSt:1000" as const) : ("VSt:2000" as const) },
    );
    expect(
      verprobeBuchung(kr, "soll", vertauscht)
        .map((a) => [a.satz, a.art, a.steuer, a.erwartet])
        .sort((a, b) => Number(a[0]) - Number(b[0])),
    ).toEqual([
      [1000, "vorsteuer", 2000, 1000],
      [2000, "vorsteuer", 1000, 2000],
    ]);
    const zuWenig = lines.map((l) => (l.taxCode === "VSt:1000" && l.account === inputTaxAccount(kr, 1000) ? { ...l, debit: 500 } : l));
    expect(verprobeBuchung(kr, "ist", zuWenig)).toEqual([{ satz: 1000, art: "vorsteuer", bemessung: 10_000, steuer: 500, erwartet: 1000 }]);
  });

  it.each(rahmen)("verprobt den Vorsteueranteil und einen Satz ohne Abzug neben einem mit (%s)", (kr) => {
    const totals = summen([2000, 10_000, 2000], [1000, 10_000, 1000]);
    totals.taxes[0]!.vorsteuerAnteil = 6000;
    totals.taxes[1]!.vorsteuerAnteil = 0;
    const lines = documentPosting(totals, "buero", kr, "einzelunternehmen", "bank");
    expect(lines.filter((l) => l.account === inputTaxAccount(kr, 2000)).map((l) => [l.debit, l.taxCode])).toEqual([[abziehbareSteuer(2000, 6000), "VSt:2000"]]);
    expect(verprobeBuchung(kr, "soll", lines)).toEqual([]);
  });

  // „Handyrechnung mit Privatanteil“ (haben-at#36): 60,00 € brutto, 30 % privat
  it.each(rahmen)("bucht die Handyrechnung mit 30 Prozent Privatanteil mit und ohne Abzug (%s)", (kr) => {
    const totals = summen([2000, 5000, 1000]);
    const konten = ACCOUNTS[kr];
    const buchen = (abzug: boolean) => kurz(documentPosting(totals, "telefon", kr, "einzelunternehmen", "bank", abzug, "4920", 30));
    expect(buchen(true)).toEqual([
      ["4920", 3500, 0, "VSt:2000"],
      [konten.vorsteuer.custom, 700, 0, "VSt:2000"],
      [konten.privatentnahmen, 1800, 0, null],
      [konten.verbindlichkeiten, 0, 6000, null],
    ]);
    expect(buchen(false)).toEqual([
      ["4920", 4200, 0, "keineVSt"],
      [konten.privatentnahmen, 1800, 0, null],
      [konten.verbindlichkeiten, 0, 6000, null],
    ]);
  });

  it.each(rahmen)("meldet VSt:2000 auf einem falschen Vorsteuerkonto als Abweichung (%s)", (kr) => {
    const konten = ACCOUNTS[kr];
    const zeilen: PostingLine[] = [
      { account: "4930", debit: 10_000, credit: 0, taxCode: "VSt:2000" },
      { account: konten.vorsteuer[1600], debit: 2000, credit: 0, taxCode: "VSt:2000" },
      { account: konten.verbindlichkeiten, debit: 0, credit: 12_000, taxCode: null },
    ];
    expect(verprobeBuchung(kr, "soll", zeilen)).toEqual([{ satz: 2000, art: "vorsteuer", bemessung: 10_000, steuer: 0, erwartet: 2000 }]);
  });

  it.each(rahmen)("verprobt 20 % sauber, auch wenn ein Land 19 % als VSt:1900 anmeldet (%s)", (kr) => {
    meldeVorsteuerSchluessel((satz) => (satz === 1900 ? "VSt:1900" : LAND_AT.vorsteuerSchluessel(satz)));
    try {
      const lines = documentPosting(summen([2000, 10_000, 2000]), "buero", kr, "einzelunternehmen", "bank");
      expect(verprobeBuchung(kr, "soll", lines)).toEqual([]);
    } finally {
      meldeVorsteuerSchluessel(LAND_AT.vorsteuerSchluessel);
    }
  });
});

describe("Gegenbuchung einer Altbuchung", () => {
  it("behält VStAndere, auch wenn heute je Satz gebucht würde", () => {
    const zeile = (account: string, debit: number, credit: number, taxCode: PostingLine["taxCode"]): PostingLine => ({ account, debit, credit, taxCode });
    const gebucht = [zeile("4930", 10_000, 0, "VStAndere"), zeile("1570", 2000, 0, "VStAndere"), zeile("1600", 0, 12_000, null)];
    const heute = gebucht.map((l) => (l.taxCode ? { ...l, taxCode: "VSt:2000" as const } : l));
    expect(zeilenWieHeute(gebucht, heute)).toEqual(gebucht);
  });
});
