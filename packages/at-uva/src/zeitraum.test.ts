import { describe, expect, it } from "vitest";
import { istUvaZeitraum, uvaFaelligkeit, uvaMonate, type UvaZeitraum } from "./zeitraum.ts";

const monat = (jahr: number, m: number): UvaZeitraum => ({ jahr, art: "monat", monat: m });
const quartal = (jahr: number, q: number): UvaZeitraum => ({ jahr, art: "quartal", quartal: q });

describe("Voranmeldungszeitraum", () => {
  it("nennt ersten und letzten Monat", () => {
    expect(uvaMonate(monat(2026, 7))).toEqual({ von: "2026-07", bis: "2026-07" });
    expect(uvaMonate(quartal(2026, 1))).toEqual({ von: "2026-01", bis: "2026-03" });
    expect(uvaMonate(quartal(2026, 4))).toEqual({ von: "2026-10", bis: "2026-12" });
  });

  it("lehnt Zeiträume ab, die es nicht gibt", () => {
    for (const falsch of [monat(2026, 0), monat(2026, 13), monat(2026, 1.5), quartal(2026, 0), quartal(2026, 5), monat(Number.NaN, 1)]) {
      expect(istUvaZeitraum(falsch)).toBe(false);
      expect(() => uvaMonate(falsch)).toThrow(RangeError);
    }
  });
});

describe("Fälligkeit", () => {
  it.each([
    ["Werktag", monat(2026, 7), "2026-09-15"],
    ["Juni 2026: Samstag und Mariä Himmelfahrt, Beispiel des BMF", monat(2026, 6), "2026-08-17"],
    ["Sonntag", monat(2026, 1), "2026-03-16"],
    ["Oktober fällt noch ins selbe Jahr", monat(2026, 10), "2026-12-15"],
    ["November fällt ins nächste Jahr", monat(2026, 11), "2027-01-15"],
    ["Dezember fällt ins nächste Jahr", monat(2026, 12), "2027-02-15"],
    ["Quartal wie sein letzter Monat", quartal(2026, 2), "2026-08-17"],
    ["Karfreitag und Ostermontag", monat(2022, 2), "2022-04-19"],
    ["Samstag, danach Pfingstmontag", quartal(2027, 1), "2027-05-18"],
    ["Christi Himmelfahrt", monat(2042, 3), "2042-05-16"],
    ["Fronleichnam", monat(2028, 4), "2028-06-16"],
    ["Mariä Himmelfahrt an einem Freitag", monat(2025, 6), "2025-08-18"],
    ["15. November (Leopold) gilt nicht bundesweit", monat(2027, 9), "2027-11-15"],
  ])("%s", (_, zeitraum, faellig) => {
    expect(uvaFaelligkeit(zeitraum)).toBe(faellig);
  });
});
