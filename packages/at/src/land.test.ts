import { fahrtKilometergeld, LAND_DE, type Land } from "@haben/core";
import { describe, expect, it } from "vitest";
import { kilometergeldAT, LAND_AT, LANDESVORGABEN_AT } from "./index.ts";

/** Felder von `Land`, die in Haben AT bewusst deutsch bleiben; ein neues Feld aus Haben kommt erst nach einer Entscheidung hierher */
const BEWUSST_DEUTSCH: (keyof Land)[] = [];

describe("Land Österreich für Haben AT (haben-at#46)", () => {
  it("rechnet Fahrten mit dem österreichischen Kilometergeld, nicht mit der deutschen Entfernungspauschale", () => {
    expect(LAND_AT.kilometergeld).toBe(kilometergeldAT);
    // 100 km Pkw: 0,50 € nach § 10 RGV statt 0,30 € nach BRKG
    expect(fahrtKilometergeld(LAND_AT.kilometergeld, { datum: "2026-04-14", km: 100, fahrzeug: "pkw", hinUndZurueck: false })?.betrag).toBe(5000);
    expect(LAND_AT.kilometergeld.hinweis).not.toMatch(/Entfernungspauschale/);
  });

  it("nimmt Inland, PLZ und eigene UID aus den Ländervorgaben (haben-at#21)", () => {
    expect(LAND_AT.inland).toBe("AT");
    expect(LAND_AT.firmenPlz).toBe(LANDESVORGABEN_AT.firmenPlz);
    expect(LAND_AT.eigeneUstId).toBe(LANDESVORGABEN_AT.eigeneUstId);
  });

  it("bietet keine Pauschale für Wege zur Betriebsstätte an (Speicherstadt/haben#3957)", () => {
    expect(LAND_AT.entfernungspauschale).toBe(false);
  });

  it("bietet die deutschen Pauschalen für Homeoffice und Arbeitszimmer nicht an und nennt kein deutsches Formular", () => {
    expect(LAND_AT.homeofficePauschale).toBe(false);
    expect(LAND_AT.arbeitszimmerPauschale).toBe(false);
    expect(LAND_AT.gewinnFormular).toBe("Einnahmen-Ausgaben-Rechnung");
  });

  it("nennt unter der Kachel „Fahrten“ keinen deutschen Satz und keinen Betrag, weil der vom Datum abhängt", () => {
    expect(LAND_AT.kilometergeld.kurz).toBe("Amtliches Kilometergeld");
  });

  it("übernimmt kein Feld unbemerkt aus Deutschland", () => {
    const deutsch = (Object.keys(LAND_DE) as (keyof Land)[]).filter((feld) => LAND_AT[feld] === LAND_DE[feld]);
    expect(deutsch).toEqual(BEWUSST_DEUTSCH);
  });
});
