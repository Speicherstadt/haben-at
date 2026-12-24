import { describe, expect, it } from "vitest";
import { steuersatzAnbieterAT } from "./steuersatz-anbieter.ts";

const beleg = (rates: number[], date: string, abweichend: Partial<Parameters<typeof steuersatzAnbieterAT.problem>[0]> = {}) =>
  steuersatzAnbieterAT.problem({ rates, date, averageTaxRateApplies: false, vorsteuerAbzug: true, reverseCharge: null, currency: "EUR", ...abweichend });

describe("österreichischer Anbieter der Steuersätze am Eingangsbeleg (haben-at#77)", () => {
  it("nimmt jeden regulären Satz ohne Bestätigung an", () => {
    for (const satz of [2000, 1000, 1300, 490, 0]) expect(beleg([satz], "2026-07-01")).toBeNull();
  });

  it("lehnt 4,9 % vor dem 1.7.2026 und deutsche Sätze ab, auch mit einem gesetzten Haken nach § 24 UStG (DE)", () => {
    expect(beleg([490], "2026-06-30")).toContain("kennt Haben AT am Tag der Leistung nicht");
    expect(beleg([1900], "2026-07-01")).toContain("kennt Haben AT am Tag der Leistung nicht");
    expect(beleg([1900], "2026-07-01", { averageTaxRateApplies: true })).toContain("Vorsteuer");
    expect(beleg([1900], "2026-07-01")).not.toContain("§ 24");
  });

  it("nimmt einen ausländischen Satz ohne Vorsteuerabzug an: Die Steuer ist Aufwand", () => {
    expect(beleg([1900], "2026-07-01", { vorsteuerAbzug: false })).toBeNull();
  });

  it("sagt bei 19 %, dass der Satz in Jungholz und Mittelberg gilt (§ 10 Abs. 4 UStG 1994), sonst nicht", () => {
    expect(beleg([1900], "2026-07-01")).toContain("Jungholz und Mittelberg");
    expect(beleg([700], "2026-07-01")).not.toContain("Jungholz");
  });

  it("beginnt mit dem Regelsatz und lässt jeden Tabellensatz und einen anderen zu", () => {
    expect(steuersatzAnbieterAT.neuerSatz).toBe(2000);
    expect(steuersatzAnbieterAT.hoechstensSaetze).toBe(6);
  });

  it("rechnet ohne Rechtsstand nicht, auch nicht ohne Vorsteuerabzug und zu 0 %", () => {
    expect(steuersatzAnbieterAT.vorgaben("2024-12-31")).toEqual([]);
    for (const satz of [2000, 0]) expect(beleg([satz], "2024-12-31", { vorsteuerAbzug: false })).toContain("vor 2025");
  });

  it("bucht Reverse Charge und Erwerb nicht mit den deutschen Sätzen von Haben", () => {
    for (const satz of [1900, 2000]) expect(beleg([satz], "2026-07-01", { reverseCharge: "eu" })).toContain("Reverse Charge");
  });

  it("hält mehrere Sätze mit Vorsteuer beim Buchen an, solange sie im Journal einen Schlüssel teilen (haben-at#43)", () => {
    expect(steuersatzAnbieterAT.mehrereSaetze([2000, 1000], true)).toContain("20 % und 10 %".replaceAll(" %", "\u00a0%"));
    expect(steuersatzAnbieterAT.mehrereSaetze([2000, 1000], false)).toBeNull();
    expect(steuersatzAnbieterAT.mehrereSaetze([2000, 0], true)).toBeNull();
    expect(steuersatzAnbieterAT.mehrereSaetze([2000], true)).toBeNull();
  });
});
