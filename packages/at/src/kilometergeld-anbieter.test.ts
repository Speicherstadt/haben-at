import { fahrtKilometergeld, fahrzeugLabel } from "@haben/core";
import { describe, expect, it } from "vitest";
import { kilometergeldAT } from "./kilometergeld-anbieter.ts";

const fahrt = (datum: string, km: number, fahrzeug: string, hinUndZurueck = false) =>
  fahrtKilometergeld(kilometergeldAT, { datum, km, fahrzeug, hinUndZurueck });

describe("österreichischer Anbieter für das Kilometergeld in Haben (haben-at#46)", () => {
  it("bietet Pkw, Motorrad und Fahrrad an, Pkw zuerst als Vorgabe im Formular", () => {
    expect(kilometergeldAT.fahrzeuge.map((f) => f.id)).toEqual(["pkw", "motorrad", "fahrrad"]);
    expect(fahrzeugLabel(kilometergeldAT, "motorrad")).toBe("Motorrad oder Motorfahrrad");
  });

  it("rechnet eine Fahrt über die Rechnung von Haben mit den Sätzen nach § 10 RGV", () => {
    // 42,5 km hin und zurück mit dem Pkw: 85 km × 0,50 € (§ 10 Abs. 3 Z 2 RGV)
    expect(fahrt("2026-04-14", 42.5, "pkw", true)).toEqual({ einfach: 42_500, strecke: 85_000, satz: 50, stand: "rgv-2025-07", betrag: 4250 });
    // Motorrad am Stichtag: 50 Cent bis 30.6.2025, 25 Cent ab 1.7.2025
    expect(fahrt("2025-06-30", 100, "motorrad")?.betrag).toBe(5000);
    expect(fahrt("2025-07-01", 100, "motorrad")?.betrag).toBe(2500);
    // 2,3 km Fahrrad × 0,25 € = 57,5 Cent, kaufmännisch 58
    expect(fahrt("2026-03-02", 2.3, "fahrrad")?.betrag).toBe(58);
  });

  it("liefert keinen Satz ohne Rechtsstand oder für eine Fahrzeugart aus Haben", () => {
    expect(fahrt("2024-12-31", 10, "pkw")).toBeNull();
    expect(fahrt("2027-01-01", 10, "pkw")).toBeNull();
    expect(fahrt("2026-04-14", 10, "andere")).toBeNull();
  });

  it("nennt im Hinweis die Fahrzeugarten und die Regel, aber kein Datum, keinen Betrag und nichts aus deutschem Recht", () => {
    expect(kilometergeldAT.hinweis).toBe(
      "Betriebliche Fahrten mit deinem privaten Pkw, Motorrad oder Fahrrad: das amtliche Kilometergeld nach § 10 RGV, für " +
        "Betriebsausgaben über die Kilometergeldverordnung. Der Satz richtet sich nach dem Datum der Fahrt. Auch der Weg " +
        "von deiner Wohnung zur Betriebsstätte und zurück zählt als Fahrt, außer du wohnst aus persönlichen Gründen " +
        "weiter als 120 km entfernt. Heimfahrten zwischendurch, etwa zum Mittagessen, zählen in der Regel nicht.",
    );
    expect(kilometergeldAT.hinweis).not.toMatch(/€|seit|\d{4}|Entfernungspauschale|BRKG|EStG/);
  });

  it("alle Fahrzeugarten tragen die österreichischen Bezeichnungen", () => {
    expect(kilometergeldAT.fahrzeuge).toEqual([
      { id: "pkw", label: "Pkw oder Kombi" },
      { id: "motorrad", label: "Motorrad oder Motorfahrrad" },
      { id: "fahrrad", label: "Fahrrad oder E-Bike (bis 250 W und 25 km/h)" },
    ]);
  });
});
