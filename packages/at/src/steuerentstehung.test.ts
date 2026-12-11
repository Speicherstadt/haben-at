import type { Cents } from "@haben/core";
import { describe, expect, it } from "vitest";
import { type AusgangsrechnungAT, sollMonatAT, umsatzsteuerNachMonatAT } from "./steuerentstehung.ts";

// Erwartungen aus § 19 Abs. 2 Z 1 lit. a und b UStG 1994 idF BGBl. I Nr. 97/2025 und den Testfällen aus #38
const rechnung = (teil: Partial<AusgangsrechnungAT>): AusgangsrechnungAT => ({
  besteuerung: "soll",
  leistungsdatum: "2026-10-15",
  rechnungsdatum: "2026-10-20",
  satz: 2000,
  brutto: 120_000,
  zahlungen: [],
  ...teil,
});

const monate = (r: AusgangsrechnungAT) => {
  const ergebnis = umsatzsteuerNachMonatAT(r);
  if ("pruefen" in ergebnis) throw new Error(ergebnis.pruefen);
  return ergebnis.monate.map(({ monat, steuer }) => [monat, steuer]);
};

const pruefgrund = (r: AusgangsrechnungAT) => {
  const ergebnis = umsatzsteuerNachMonatAT(r);
  return "pruefen" in ergebnis ? ergebnis.pruefen : null;
};

describe("Soll-Monat nach § 19 Abs. 2 Z 1 lit. a UStG 1994 (#38)", () => {
  it("Leistungsmonat, bei Rechnung nach Monatsende genau ein Monat später", () => {
    expect(sollMonatAT("2026-10-15", "2026-10-20")).toBe("2026-10");
    expect(sollMonatAT("2026-10-15", "2026-11-05")).toBe("2026-11");
    expect(sollMonatAT("2026-10-15", "2026-12-05")).toBe("2026-11");
    expect(sollMonatAT("2026-12-20", "2027-01-10")).toBe("2027-01");
  });

  it("Rechnung vor der Leistung: Leistungsmonat", () => {
    expect(sollMonatAT("2026-10-15", "2026-09-30")).toBe("2026-10");
  });

  it("noch nicht fakturiert: höchstens ein Monat Verschiebung, also der Folgemonat; die Leistung fällt nicht heraus", () => {
    expect(sollMonatAT("2026-10-15", null)).toBe("2026-11");
    expect(sollMonatAT("2026-12-31", null)).toBe("2027-01");
  });

  it("kein Monat bei ungültigem Datum", () => {
    expect(sollMonatAT("2026-02-30", "2026-03-01")).toBeNull();
    expect(sollMonatAT("2026-10-15", "5.11.2026")).toBeNull();
  });
});

describe("Umsatzsteuer gewöhnlicher Ausgangsrechnungen nach Monat (#38)", () => {
  it.each([
    ["2026-10-15", "2026-10-20", "2026-12-10", "2026-10", "2026-12"],
    ["2026-10-15", "2026-11-05", "2026-12-10", "2026-11", "2026-12"],
    ["2026-10-15", "2026-12-05", "2026-12-10", "2026-11", "2026-12"],
    ["2026-12-20", "2027-01-10", "2027-01-20", "2027-01", "2027-01"],
  ])("Leistung %s, Rechnung %s, Zahlung %s: Soll %s, Ist %s, je 200 €", (leistungsdatum, rechnungsdatum, zahlung, soll, ist) => {
    const zahlungen = [{ datum: zahlung, betrag: 120_000 }];
    expect(monate(rechnung({ leistungsdatum, rechnungsdatum, zahlungen }))).toEqual([[soll, 20_000]]);
    expect(monate(rechnung({ besteuerung: "ist", leistungsdatum, rechnungsdatum, zahlungen }))).toEqual([[ist, 20_000]]);
  });

  it("Anzahlung 600 € im September, Leistung Oktober, Schlussrechnung November, Rest Dezember", () => {
    const r = rechnung({
      rechnungsdatum: "2026-11-05",
      zahlungen: [
        { datum: "2026-09-15", betrag: 60_000 },
        { datum: "2026-12-10", betrag: 60_000 },
      ],
    });
    expect(monate(r)).toEqual([
      ["2026-09", 10_000],
      ["2026-11", 10_000],
    ]);
    expect(monate({ ...r, besteuerung: "ist" })).toEqual([
      ["2026-09", 10_000],
      ["2026-12", 10_000],
    ]);
  });

  it("ganz vorausbezahlt: bei Soll bleibt für den Leistungsmonat nichts", () => {
    expect(monate(rechnung({ zahlungen: [{ datum: "2026-09-15", betrag: 120_000 }] }))).toEqual([["2026-09", 20_000]]);
  });

  it("Ist ohne Zahlung: noch keine Steuer; Teilzahlungen ergeben zusammen genau die Steuer der Rechnung", () => {
    expect(monate(rechnung({ besteuerung: "ist" }))).toEqual([]);
    const drittel = [
      { datum: "2026-10-20", betrag: 40_000 },
      { datum: "2026-11-20", betrag: 40_000 },
      { datum: "2026-12-20", betrag: 40_000 },
    ];
    const ergebnis = umsatzsteuerNachMonatAT(rechnung({ besteuerung: "ist", zahlungen: drittel }));
    const teile = "monate" in ergebnis ? ergebnis.monate : [];
    expect(teile.map((t) => [t.monat, t.steuer])).toEqual([
      ["2026-10", 6667],
      ["2026-11", 6666],
      ["2026-12", 6667],
    ]);
    expect(teile.reduce((summe, t) => summe + t.steuer, 0)).toBe(20_000);
  });

  it("Satz nach dem Tag der Leistung: Lieferung 30.6.2026 zu 10 % mit Rechnung 5.7.2026 gehört bei Soll in den Juli", () => {
    const r = rechnung({ leistungsdatum: "2026-06-30", rechnungsdatum: "2026-07-05", satz: 1000, brutto: 110_000 });
    expect(monate(r)).toEqual([["2026-07", 10_000]]);
    expect(pruefgrund({ ...r, satz: 490, brutto: 104_900 })).toMatch(/4,9\s%/);
  });

  it("begünstigte Lieferung am 1.7.2026 zu 4,9 %", () => {
    expect(monate(rechnung({ leistungsdatum: "2026-07-01", rechnungsdatum: "2026-07-01", satz: 490, brutto: 104_900 }))).toEqual([["2026-07", 4900]]);
  });

  it("Anzahlung im Leistungsmonat vor dem Leistungstag bleibt dort, der Rest folgt bei später Rechnung dem Folgemonat", () => {
    const r = rechnung({ rechnungsdatum: "2026-11-05", zahlungen: [{ datum: "2026-10-05", betrag: 60_000 }] });
    expect(monate(r)).toEqual([
      ["2026-10", 10_000],
      ["2026-11", 10_000],
    ]);
  });

  it("noch nicht fakturiert: der Rest steht vorläufig im Folgemonat und ist als ohne Rechnung gekennzeichnet", () => {
    expect(umsatzsteuerNachMonatAT(rechnung({ rechnungsdatum: null }))).toEqual({
      monate: [{ monat: "2026-11", entgelt: 100_000, steuer: 20_000, grund: "ohne-rechnung" }],
    });
  });

  it("Zahlungen in beliebiger Reihenfolge werden nach Datum versteuert", () => {
    const durcheinander = [
      { datum: "2026-12-20", betrag: 40_000 },
      { datum: "2026-10-20", betrag: 40_000 },
      { datum: "2026-11-20", betrag: 40_000 },
    ];
    expect(monate(rechnung({ besteuerung: "ist", zahlungen: durcheinander }))).toEqual([
      ["2026-10", 6667],
      ["2026-11", 6666],
      ["2026-12", 6667],
    ]);
  });

  it("Zahlung am Tag der Leistung ist keine Anzahlung: bei Soll zählt der Soll-Monat", () => {
    const r = rechnung({ rechnungsdatum: "2026-11-05", zahlungen: [{ datum: "2026-10-15", betrag: 120_000 }] });
    expect(monate(r)).toEqual([["2026-11", 20_000]]);
  });

  it("jeder Teil nennt Grund und Bemessungsgrundlage; ein Monat kann mehrmals vorkommen", () => {
    const r = rechnung({
      zahlungen: [
        { datum: "2026-10-01", betrag: 60_000 },
        { datum: "2026-10-30", betrag: 60_000 },
      ],
    });
    expect(umsatzsteuerNachMonatAT(r)).toEqual({
      monate: [
        { monat: "2026-10", entgelt: 50_000, steuer: 10_000, grund: "anzahlung" },
        { monat: "2026-10", entgelt: 50_000, steuer: 10_000, grund: "leistung" },
      ],
    });
    expect(umsatzsteuerNachMonatAT({ ...r, besteuerung: "ist" })).toEqual({
      monate: [
        { monat: "2026-10", entgelt: 50_000, steuer: 10_000, grund: "zahlung" },
        { monat: "2026-10", entgelt: 50_000, steuer: 10_000, grund: "zahlung" },
      ],
    });
  });

  it("Ist: eine Zahlung, deren Steuer auf 0 gerundet ist, bleibt mit ihrem Entgelt; die nächste trägt den Rest", () => {
    const r = rechnung({
      besteuerung: "ist",
      zahlungen: [
        { datum: "2026-10-20", betrag: 2 },
        { datum: "2026-11-20", betrag: 119_998 },
      ],
    });
    expect(umsatzsteuerNachMonatAT(r)).toEqual({
      monate: [
        { monat: "2026-10", entgelt: 2, steuer: 0, grund: "zahlung" },
        { monat: "2026-11", entgelt: 99_998, steuer: 20_000, grund: "zahlung" },
      ],
    });
  });

  it("zur Prüfung statt rechnen: Anzahlung über einen Satzwechsel, Überzahlung, Korrektur, vor 2025, deutscher Satz, 0 %, keine ganzen Cent", () => {
    const anzahlungVorWechsel = rechnung({
      leistungsdatum: "2026-07-10",
      rechnungsdatum: "2026-07-10",
      satz: 490,
      brutto: 104_900,
      zahlungen: [{ datum: "2026-06-20", betrag: 50_000 }],
    });
    expect(pruefgrund(anzahlungVorWechsel)).toMatch(/Satzwechsel/);
    expect(pruefgrund(rechnung({ zahlungen: [{ datum: "2026-12-10", betrag: 120_001 }] }))).toMatch(/mehr/);
    const gutschrift: Cents = -120_000;
    expect(pruefgrund(rechnung({ brutto: gutschrift }))).toMatch(/Korrektur/);
    expect(pruefgrund(rechnung({ leistungsdatum: "2024-12-20", rechnungsdatum: "2024-12-20" }))).toMatch(/vor 2025/);
    expect(pruefgrund(rechnung({ satz: 1900 }))).toMatch(/19\s%/);
    expect(pruefgrund(rechnung({ satz: 0 }))).toMatch(/[Ss]teuerfrei/);
    expect(pruefgrund(rechnung({ brutto: 1200.5 }))).toMatch(/ganzen Cent/);
    expect(pruefgrund(rechnung({ zahlungen: [{ datum: "2026-12-10", betrag: Number.NaN }] }))).toMatch(/ganzen Cent/);
    expect(pruefgrund(rechnung({ zahlungen: [{ datum: "2026-13-01", betrag: 1000 }] }))).toMatch(/Datum/);
  });
});
