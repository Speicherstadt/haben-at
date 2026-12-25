import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_KEYS } from "@haben/core";
import { describe, expect, it } from "vitest";
import { EKR_ERLOESE, EKR_KATEGORIEN, ekrErloeskonto, ekrKonto, STEUERSAETZE_AT } from "./index.ts";

describe("Zuordnung zum EKR", () => {
  it("führt jede Ausgabenkategorie von Haben, nicht mehr und nicht weniger", () => {
    expect(Object.keys(EKR_KATEGORIEN).sort()).toEqual([...EXPENSE_CATEGORY_KEYS].sort());
  });

  it("nennt je Eintrag eine vierstellige Nummer mit Bezeichnung und Seite der Quelle oder einen Grund", () => {
    for (const zuordnung of [...Object.values(EKR_KATEGORIEN), ...EKR_ERLOESE.values()]) {
      if ("offen" in zuordnung) expect(zuordnung.offen).not.toBe("");
      else {
        expect(zuordnung.konto).toMatch(/^\d{4}$/);
        expect(zuordnung.bezeichnung).not.toBe("");
        expect(zuordnung.quelle).toMatch(/Handbuch SAF-T AT .*, S\. \d+$/);
      }
    }
  });

  it.each(EXPENSE_CATEGORY_KEYS)("führt %s aus SKR03 und SKR04 zum selben Eintrag", (kategorie) => {
    const { SKR03, SKR04 } = EXPENSE_CATEGORIES[kategorie];
    expect(ekrKonto("SKR03", SKR03)).toBe(EKR_KATEGORIEN[kategorie]);
    expect(ekrKonto("SKR04", SKR04)).toBe(EKR_KATEGORIEN[kategorie]);
  });

  it("ordnet Büromaterial wie im Beispiel aus #95 zu", () => {
    expect(ekrKonto("SKR03", "4930")).toMatchObject({ konto: "7600" });
    expect(ekrKonto("SKR04", "6815")).toMatchObject({ konto: "7600" });
  });

  it("meldet ein Konto ohne Kategorie, statt eines zu raten", () => {
    expect(ekrKonto("SKR03", "1200")).toEqual({ offen: "Konto 1200 im SKR03 gehört zu keiner Ausgabenkategorie" });
  });

  it("lässt das Konto offen, wo die Kategorie in Österreich kein eindeutiges hat", () => {
    expect(EKR_KATEGORIEN.miete).toHaveProperty("offen");
    expect(EKR_KATEGORIEN.geraeteMiete).toHaveProperty("offen");
    expect(EKR_KATEGORIEN.versorgungskassen).toHaveProperty("offen");
    expect(EKR_KATEGORIEN.berufsgenossenschaft).toHaveProperty("offen");
  });
});

describe("Erlöskonten im EKR", () => {
  it("hat für jeden österreichischen Steuersatz einen Eintrag", () => {
    expect(new Set(STEUERSAETZE_AT.map((s) => s.rate))).toEqual(new Set(EKR_ERLOESE.keys()));
  });

  it("nennt 20 und 10 % aus dem Handbuch", () => {
    expect(ekrErloeskonto(2000)).toMatchObject({ konto: "4000" });
    expect(ekrErloeskonto(1000)).toMatchObject({ konto: "4010" });
  });

  it.each([1300, 490, 0])("lässt %i Basispunkte offen, bis eine Steuerberatung die Nummer bestätigt", (satz) => {
    expect(ekrErloeskonto(satz)).toHaveProperty("offen");
  });

  it("meldet einen Satz, der nicht in STEUERSAETZE_AT steht", () => {
    expect(ekrErloeskonto(700)).toEqual({ offen: "Kein Satz aus STEUERSAETZE_AT: 700 Basispunkte" });
  });
});
