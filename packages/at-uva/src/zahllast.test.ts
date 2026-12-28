import { describe, expect, it } from "vitest";
import type { U30Betraege } from "./kennzahlen.ts";
import { uvaZahllast } from "./zahllast.ts";

describe("Zahllast", () => {
  it.each<[string, U30Betraege, number]>([
    ["je 100 € zu 20, 10, 13 und 4,9 %", { "000": 40_000, "022": 10_000, "029": 10_000, "006": 10_000, "124": 10_000 }, 4_790],
    ["dazu 3,50 € Vorsteuer", { "000": 40_000, "022": 10_000, "029": 10_000, "006": 10_000, "124": 10_000, "060": 350 }, 4_440],
    ["Entgeltsminderung über die Bemessung hinaus als Berichtigung", { "000": 100_000, "022": 100_000, "029": 0, "090": -500 }, 19_500],
    ["Reverse Charge ohne Vorsteuerabzug", { "000": 0, "057": 2_000 }, 2_000],
    ["Reverse Charge mit Vorsteuerabzug", { "000": 0, "057": 2_000, "066": 2_000 }, 0],
    ["Bauleistungen, Beispiel 2.2 Nr. 2 des BMF: 067 und 090 heben sich auf", { "000": 0, "067": 100_000, "090": -100_000 }, 0],
    ["innergemeinschaftliche Erwerbe", { "070": 50_000, "072": 10_000, "125": 10_000, "073": 10_000, "008": 10_000, "088": 10_000 }, 6_690],
    ["Jungholz und Mittelberg, Zusatzsteuer 10 und 7 %", { "037": 10_000, "052": 10_000, "007": 10_000 }, 3_600],
    ["Steuerschulden", { "056": 1, "057": 10, "048": 100, "044": 1_000, "032": 10_000 }, 11_111],
    ["Vorsteuern", { "060": 1, "061": 10, "083": 100, "065": 1_000, "066": 10_000, "082": 100_000 }, -111_111],
    ["übrige Vorsteuern", { "087": 1, "089": 10, "064": 100 }, -111],
    ["nicht abzugsfähige Vorsteuer kommt zurück", { "060": 1_000, "062": 400 }, -600],
    ["Berichtigung nach § 12 zugunsten des Unternehmers", { "063": -250 }, -250],
    ["reine Angaben", { "000": 1, "001": 1, "021": 1, "011": 1, "016": 1, "020": 1, "070": 1, "071": 1, "076": 1, "077": 1 }, 0],
    ["steuerfreie Umsätze", { "012": 1_000, "015": 1_000, "017": 1_000, "018": 1_000, "019": 1_000 }, 0],
    ["100,99 € werden nicht auf volle Euro gekürzt", { "000": 10_099, "022": 10_099 }, 2_020],
  ])("%s", (_, betraege, erwartet) => {
    expect(uvaZahllast(betraege)).toBe(erwartet);
  });

  it("lehnt eine Kennzahl ab, die nicht übermittelt wird, statt sie zu übergehen", () => {
    const ausDemFormular = { "000": 100_000, "022": 100_000, "095": 20_000 };
    expect(() => uvaZahllast(ausDemFormular)).toThrow("Die Kennzahl 095 gibt es in der U30 nicht.");
  });
});
