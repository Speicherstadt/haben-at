import { describe, expect, it } from "vitest";
import { uvaEinreichung, type UvaEinreichung, type UvaEinreichungAngaben, uvaRhythmus } from "./pflicht.ts";

describe("Monat oder Vierteljahr", () => {
  it("wechselt über 100.000 € Vorjahresumsatz auf den Monat", () => {
    expect(uvaRhythmus(2026, 6_000_000)).toEqual({ art: "quartal", monatWaehlbar: true });
    expect(uvaRhythmus(2026, 10_000_000)).toEqual({ art: "quartal", monatWaehlbar: true });
    expect(uvaRhythmus(2026, 10_000_001)).toEqual({ art: "monat" });
  });

  it("rät für Jahre vor 2025 nicht", () => {
    expect(uvaRhythmus(2024, 0)).toEqual({ art: "nicht-unterstuetzt" });
    expect(uvaRhythmus(2025, 0).art).toBe("quartal");
  });
});

describe("Einreichen oder intern", () => {
  const angaben: UvaEinreichungAngaben = {
    zeitraum: { jahr: 2026, art: "quartal", quartal: 3 },
    vorjahresumsatzOhneBefreite: 5_000_000,
    nurUnechtBefreiteUmsaetze: false,
    zahllast: 10_000,
    vomFinanzamtAufgefordert: false,
    rechtzeitigBezahlt: true,
  };

  it.each<[string, Partial<UvaEinreichungAngaben>, UvaEinreichung]>([
    ["50.000 € und bezahlt", {}, { art: "intern", zahlungOffen: false }],
    ["50.000 €, Zahlung noch offen", { rechtzeitigBezahlt: null }, { art: "intern", zahlungOffen: true }],
    ["50.000 €, zu spät bezahlt", { rechtzeitigBezahlt: false }, { art: "einreichen", grund: "nicht-rechtzeitig-bezahlt" }],
    ["genau 55.000 €", { vorjahresumsatzOhneBefreite: 5_500_000 }, { art: "intern", zahlungOffen: false }],
    ["55.000,01 €", { vorjahresumsatzOhneBefreite: 5_500_001 }, { art: "einreichen", grund: "vorjahresumsatz" }],
    ["55.000,01 € ohne Zahllast", { vorjahresumsatzOhneBefreite: 5_500_001, zahllast: 0 }, { art: "einreichen", grund: "vorjahresumsatz" }],
    [
      "UStR Rz 2751, Arzt 01/2025: nur befreite Umsätze",
      { vorjahresumsatzOhneBefreite: 10_000_000, nurUnechtBefreiteUmsaetze: true, zahllast: 0 },
      { art: "nichts" },
    ],
    [
      "UStR Rz 2751, Arzt 02/2025: auch steuerpflichtige Umsätze",
      { vorjahresumsatzOhneBefreite: 10_000_000, zahllast: 60_000 },
      { art: "einreichen", grund: "vorjahresumsatz" },
    ],
    [
      "UStR Rz 2751, Arzt 03/2025: befreite Umsätze und ein Erwerb",
      { vorjahresumsatzOhneBefreite: 10_000_000, nurUnechtBefreiteUmsaetze: true, zahllast: 300_000 },
      { art: "einreichen", grund: "vorjahresumsatz" },
    ],
    [
      "nur befreite Umsätze, aber Überschuss",
      { vorjahresumsatzOhneBefreite: 10_000_000, nurUnechtBefreiteUmsaetze: true, zahllast: -1 },
      { art: "einreichen", grund: "vorjahresumsatz" },
    ],
    [
      "nur befreite Umsätze, aber Aufforderung des Finanzamts",
      { nurUnechtBefreiteUmsaetze: true, zahllast: 0, vomFinanzamtAufgefordert: true },
      { art: "einreichen", grund: "aufforderung" },
    ],
    ["Überschuss bei 50.000 €", { zahllast: -1 }, { art: "einreichen-fuer-gutschrift" }],
    ["weder Zahllast noch Überschuss", { zahllast: 0, rechtzeitigBezahlt: null }, { art: "nichts" }],
    ["Aufforderung des Finanzamts", { zahllast: 0, vomFinanzamtAufgefordert: true }, { art: "einreichen", grund: "aufforderung" }],
    ["Zeitraum vor 2025", { zeitraum: { jahr: 2024, art: "monat", monat: 12 } }, { art: "nicht-unterstuetzt" }],
  ])("%s", (_, anders, erwartet) => {
    expect(uvaEinreichung({ ...angaben, ...anders })).toEqual(erwartet);
  });
});
