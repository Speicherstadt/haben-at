import { describe, expect, it } from "vitest";
import { istKalenderdatum, kilometergeld, kilometersatz } from "./kilometergeld.ts";
import { FAHRZEUGE_AT, KILOMETERGELD_STAENDE } from "./kilometergeld-saetze.ts";

// Erwartungen aus § 10 Abs. 3 und 5 RGV idF BGBl. I Nr. 144/2024 (ab 1.1.2025) und BGBl. I Nr. 26/2025 (ab 1.7.2025)
describe("Kilometergeld Österreich (#14)", () => {
  it("Pkw: 100 km ergeben am 1.1.2025, am 1.7.2025 und 2026 jeweils 50,00 €", () => {
    expect(kilometergeld(100_000, "2025-01-01", "pkw")).toBe(5000);
    expect(kilometergeld(100_000, "2025-07-01", "pkw")).toBe(5000);
    expect(kilometergeld(100_000, "2026-03-15", "pkw")).toBe(5000);
  });

  it("Motorrad: 100 km ergeben am 30.6.2025 50,00 €, ab 1.7.2025 und 2026 25,00 €", () => {
    expect(kilometergeld(100_000, "2025-06-30", "motorrad")).toBe(5000);
    expect(kilometergeld(100_000, "2025-07-01", "motorrad")).toBe(2500);
    expect(kilometergeld(100_000, "2026-12-31", "motorrad")).toBe(2500);
  });

  it("Fahrrad: 100 km ergeben am 30.6.2025 50,00 €, ab 1.7.2025 und 2026 25,00 €", () => {
    expect(kilometergeld(100_000, "2025-06-30", "fahrrad")).toBe(5000);
    expect(kilometergeld(100_000, "2025-07-01", "fahrrad")).toBe(2500);
    // Ab 1.10.2026 zählt L1e-B nicht mehr als Fahrrad (BGBl. I Nr. 17/2026); der Satz für Fahrräder bleibt
    expect(kilometergeld(100_000, "2026-10-01", "fahrrad")).toBe(2500);
  });

  it("nennt den Rechtsstand, nach dem gerechnet ist", () => {
    expect(kilometersatz("2025-06-30", "motorrad")).toEqual({ satz: 50, stand: "rgv-2025-01" });
    expect(kilometersatz("2025-07-01", "motorrad")).toEqual({ satz: 25, stand: "rgv-2025-07" });
  });

  it("kein ersatzweiser Satz vor 2025, nach 2026, bei unbekannter Fahrzeugart oder ungültigem Datum", () => {
    expect(kilometersatz("2024-12-31", "pkw")).toBeNull();
    expect(kilometersatz("2027-01-01", "pkw")).toBeNull();
    // die Fahrzeugarten von Haben gibt es hier nicht
    expect(kilometersatz("2025-03-01", "andere")).toBeNull();
    expect(kilometersatz("2025-03-01", "")).toBeNull();
    expect(kilometersatz("2025-02-30", "pkw")).toBeNull();
    expect(kilometersatz("1.3.2025", "pkw")).toBeNull();
    expect(kilometergeld(100_000, "2027-01-01", "pkw")).toBeNull();
  });

  it("Strecke in Tausendsteln Kilometer, kaufmännisch auf Cent gerundet, für keine Strecke nichts", () => {
    expect(kilometergeld(12_300, "2025-08-01", "motorrad")).toBe(308);
    // 2,3 km × 0,25 € = 0,575 €, kaufmännisch 0,58 €; als Gleitkommazahl wäre es 57,4999…
    expect(kilometergeld(2_300, "2025-07-01", "motorrad")).toBe(58);
    // auch bei 0,50 € mit zwei Nachkommastellen: 1,15 km = 0,575 €
    expect(kilometergeld(1_150, "2025-07-01", "pkw")).toBe(58);
    expect(kilometergeld(0, "2025-08-01", "pkw")).toBe(0);
    expect(kilometergeld(-5_000, "2025-08-01", "pkw")).toBe(0);
  });

  it("Datum: nur echte Kalendertage in der Form JJJJ-MM-TT", () => {
    expect(istKalenderdatum("2024-02-29")).toBe(true);
    expect(istKalenderdatum("2025-02-29")).toBe(false);
    expect(istKalenderdatum("2025-13-01")).toBe(false);
    expect(istKalenderdatum("2025-1-01")).toBe(false);
  });

  it("die Rechtsstände schließen lückenlos aneinander an, jeder mit Satz für jede Fahrzeugart und Quelle", () => {
    for (const [i, stand] of KILOMETERGELD_STAENDE.entries()) {
      expect(stand.gueltigAb <= stand.gueltigBis).toBe(true);
      expect(stand.quelle).toMatch(/^§ 10 .*RGV .*https:\/\/www\.ris\.bka\.gv\.at\//);
      for (const fahrzeug of FAHRZEUGE_AT) expect(Number.isInteger(stand.saetze[fahrzeug])).toBe(true);
      const naechster = KILOMETERGELD_STAENDE[i + 1];
      if (naechster) {
        const tagDanach = new Date(`${stand.gueltigBis}T00:00:00Z`);
        tagDanach.setUTCDate(tagDanach.getUTCDate() + 1);
        expect(naechster.gueltigAb).toBe(tagDanach.toISOString().slice(0, 10));
      }
    }
  });
});
