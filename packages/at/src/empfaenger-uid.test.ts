import { describe, expect, it } from "vitest";
import { EMPFAENGER_UID_HINWEIS_AT, type EmpfaengerUidAngabenAT, pruefeEmpfaengerUidAT } from "./index.ts";

const fall: EmpfaengerUidAngabenAT = {
  bruttobetrag: 1_200_000,
  vereinfacht: false,
  ausstellerInland: true,
  unternehmerischerBezug: true,
  empfaengerUid: { art: "fehlt" },
};

describe("Empfänger-UID bei gewöhnlichen Inlandsrechnungen (#39)", () => {
  it.each([999_999, 1_000_000])("verlangt bis einschließlich 10.000 Euro (%i Cent) keine UID", (bruttobetrag) => {
    expect(pruefeEmpfaengerUidAT({ ...fall, bruttobetrag }).status).toBe("nicht-erforderlich");
  });

  it("verlangt ab 10.000,01 Euro grundsätzlich die UID", () => {
    expect(pruefeEmpfaengerUidAT({ ...fall, bruttobetrag: 1_000_001 }).status).toBe("fehlt");
  });

  it.each([{ unternehmerischerBezug: false }, { ausstellerInland: false }, { vereinfacht: true }])("kennt die gesetzlichen Ausnahmen %o", (abweichung) => {
    expect(pruefeEmpfaengerUidAT({ ...fall, ...abweichung }).status).toBe("nicht-erforderlich");
  });

  it.each([{ unternehmerischerBezug: null }, { ausstellerInland: null }, { vereinfacht: null }])(
    "unterscheidet unbekannte Voraussetzungen %o von Ausnahmen",
    (abweichung) => {
      expect(pruefeEmpfaengerUidAT({ ...fall, ...abweichung }).status).toBe("pruefen");
    },
  );

  it("benötigt unter der Grenze keine B2B-Einordnung", () => {
    expect(pruefeEmpfaengerUidAT({ ...fall, bruttobetrag: 1_000_000, unternehmerischerBezug: null, ausstellerInland: null, vereinfacht: null }).status).toBe(
      "nicht-erforderlich",
    );
  });

  it.each(["ATU10223006", "DE123456789"])("erkennt die explizit angegebene Empfänger-UID %s", (uid) => {
    expect(pruefeEmpfaengerUidAT({ ...fall, empfaengerUid: { art: "angegeben", uid } }).status).toBe("angegeben");
  });

  it.each([" ", EMPFAENGER_UID_HINWEIS_AT])("verwechselt leeren Wert oder Hinweis nicht mit einer UID", (uid) => {
    expect(pruefeEmpfaengerUidAT({ ...fall, empfaengerUid: { art: "angegeben", uid } }).status).toBe("fehlt");
  });

  it.each(["keine-gueltige-uid", "nicht-bekanntgegeben"] as const)("liefert den Hinweis nach Rz 1554 für %s", (art) => {
    expect(pruefeEmpfaengerUidAT({ ...fall, empfaengerUid: { art, hinweisVorhanden: false } })).toEqual({
      status: "hinweis-fehlt",
      hinweis: EMPFAENGER_UID_HINWEIS_AT,
    });
    expect(pruefeEmpfaengerUidAT({ ...fall, empfaengerUid: { art, hinweisVorhanden: true } })).toEqual({
      status: "hinweis",
      hinweis: EMPFAENGER_UID_HINWEIS_AT,
    });
  });

  it("behandelt eine unbekannte UID-Situation nicht als bestätigte Ausnahme", () => {
    expect(pruefeEmpfaengerUidAT({ ...fall, empfaengerUid: { art: "unbekannt" } }).status).toBe("pruefen");
  });

  it.each([null, -1, NaN, 1.1, Infinity, Number.MAX_SAFE_INTEGER + 1])("weist ungültige Centwerte zurück", (bruttobetrag) => {
    expect(pruefeEmpfaengerUidAT({ ...fall, bruttobetrag }).status).toBe("pruefen");
  });
});
