import { describe, expect, it } from "vitest";
import { sollMonatAT } from "./steuerentstehung.ts";
import { istRegulaererSteuersatzAT } from "./steuersaetze.ts";

// Erwartungen aus § 19 Abs. 2 Z 1 lit. a UStG 1994 idF BGBl. I Nr. 97/2025 und den Testfällen aus #38
describe("Soll-Monat nach § 19 Abs. 2 Z 1 lit. a UStG 1994 (#38)", () => {
  it.each([
    ["2026-10-15", "2026-10-20", "2026-10"],
    ["2026-10-15", "2026-11-05", "2026-11"],
    ["2026-10-15", "2026-12-05", "2026-11"],
    ["2026-12-20", "2027-01-10", "2027-01"],
  ])("Leistung %s, Rechnung %s: %s", (leistungsdatum, rechnungsdatum, monat) => {
    expect(sollMonatAT(leistungsdatum, rechnungsdatum)).toBe(monat);
  });

  it("Lieferung 30.6.2026 mit Rechnung 5.7.2026 gehört in den Juli; den Satz bestimmt weiter der Tag der Leistung", () => {
    expect(sollMonatAT("2026-06-30", "2026-07-05")).toBe("2026-07");
    expect(istRegulaererSteuersatzAT(1000, "2026-06-30")).toBe(true);
    expect(istRegulaererSteuersatzAT(490, "2026-06-30")).toBe(false);
    expect(istRegulaererSteuersatzAT(490, "2026-07-01")).toBe(true);
  });

  it("Rechnung vor der Leistung oder am letzten Tag des Leistungsmonats: Leistungsmonat", () => {
    expect(sollMonatAT("2026-10-15", "2026-09-30")).toBe("2026-10");
    expect(sollMonatAT("2026-10-15", "2026-10-31")).toBe("2026-10");
    expect(sollMonatAT("2026-10-31", "2026-11-01")).toBe("2026-11");
  });

  it("noch nicht fakturiert: höchstens ein Monat Verschiebung, also der Folgemonat; die Leistung fällt nicht heraus", () => {
    expect(sollMonatAT("2026-10-15", null)).toBe("2026-11");
    expect(sollMonatAT("2026-12-31", null)).toBe("2027-01");
  });

  it("kein Monat bei ungültigem Datum oder vor 2025", () => {
    expect(sollMonatAT("2026-02-30", "2026-03-01")).toBeNull();
    expect(sollMonatAT("2026-10-15", "5.11.2026")).toBeNull();
    expect(sollMonatAT("2026-10-15", "2026-11-31")).toBeNull();
    expect(sollMonatAT("2024-12-31", null)).toBeNull();
    expect(sollMonatAT("2025-01-01", null)).toBe("2025-02");
    expect(sollMonatAT("", null)).toBeNull();
  });
});
