import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_KEYS, type ExpenseCategory } from "@haben/core";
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
    expect(EKR_KATEGORIEN.geschenke).toHaveProperty("offen");
    expect(EKR_KATEGORIEN.geschenkeNichtAbziehbar).toHaveProperty("offen");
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

// Nummer und gedruckte Seite je Kategorie, abgelesen im Handbuch SAF-T AT (BMF 2009), Anhang 5.2, S. 139–159
const HANDBUCH: Partial<Record<ExpenseCategory, [string, number]>> = {
  software: ["7480", 154],
  reparatur: ["7205", 153],
  geraeteLeasing: ["7440", 154],
  hardware: ["0680", 141],
  telefon: ["7380", 154],
  internet: ["7381", 154],
  buero: ["7600", 154],
  entsorgung: ["7225", 154],
  literatur: ["7630", 154],
  fortbildung: ["7770", 155],
  fahrtkosten: ["7340", 154],
  uebernachtung: ["7340", 154],
  porto: ["7390", 154],
  verpackung: ["5450", 150],
  ausgangsfrachten: ["7300", 154],
  werbung: ["7650", 154],
  bewirtung: ["7660", 155],
  beratung: ["7750", 155],
  buchfuehrung: ["7740", 155],
  wareneinkauf: ["5000", 150],
  bezugsnebenkosten: ["5440", 150],
  zoelle: ["5440", 150],
  fremdleistung: ["5700", 151],
  geldverkehr: ["7790", 155],
  kfzBetrieb: ["7323", 154],
  kfzVersicherung: ["7330", 154],
  kfzSteuer: ["7332", 154],
  kfzReparatur: ["7325", 154],
  kfzLeasing: ["7440", 154],
  kfzSonstige: ["7335", 154],
  versicherung: ["7700", 155],
  beitraege: ["7785", 155],
  sonstiges: ["7840", 155],
  anlage: ["0660", 141],
  einfuhrumsatzsteuer: ["2510", 144],
  privatentnahme: ["9610", 159],
};

describe("EKR-Nummern gegen das Handbuch", () => {
  it("führt hier genau die Kategorien mit Konto: Ein neues oder nicht mehr offenes Konto braucht Nummer und Seite", () => {
    const mitKonto = EXPENSE_CATEGORY_KEYS.filter((k) => !("offen" in EKR_KATEGORIEN[k]));
    expect(Object.keys(HANDBUCH).sort()).toEqual([...mitKonto].sort());
  });
  it.each(Object.entries(HANDBUCH))("%s steht im Handbuch unter %j", (kategorie, [konto, seite]) => {
    expect(EKR_KATEGORIEN[kategorie as ExpenseCategory]).toMatchObject({ konto, quelle: expect.stringMatching(new RegExp(`, S\\. ${seite}$`)) });
  });
  it("Erlöse 20 % und 10 % auf S. 147", () => {
    expect(EKR_ERLOESE.get(2000)).toMatchObject({ konto: "4000", quelle: expect.stringMatching(/S\. 147$/) });
    expect(EKR_ERLOESE.get(1000)).toMatchObject({ konto: "4010", quelle: expect.stringMatching(/S\. 147$/) });
  });
});
