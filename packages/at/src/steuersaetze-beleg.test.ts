import { afterEach, describe, expect, it, vi } from "vitest";

/* Die Zweige der App nach `land` für die Steuersätze am Eingangsbeleg (haben-at#77), mit und ohne VITE_HABEN_LAND=AT. */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft

async function app(land: "AT" | undefined) {
  vi.stubEnv("VITE_HABEN_LAND", land);
  vi.resetModules();
  const [feld, lesen, vomBeleg, schema, bestaetigung] = await Promise.all([
    import(`${APP}/lib/tax-rate-field.ts`),
    import(`${APP}/server/modules/belege/steuersatz-lesen.ts`),
    import(`${APP}/lib/steuersaetze.ts`),
    import(`${APP}/server/modules/belege/beleg-schema.ts`),
    import(`${APP}/server/modules/belege/average-rate-confirmation.ts`),
  ]);
  // Das Formular (feld) zuletzt: taxRateDate gibt es auch in der Bestätigung am Server
  return { ...lesen, ...vomBeleg, ...schema, ...bestaetigung, ...feld };
}

const saetze = (zeilen: { rate: number }[]) => zeilen.map((zeile) => zeile.rate);

interface Schema {
  safeParse(eingabe: unknown): { error?: { issues: { code: string; path: PropertyKey[] }[] } };
}

/** Nur die Fehler an `amounts`; die übrigen Felder des Belegs fehlen hier */
const fehlerAnBetraegen = (schema: Schema, amounts: unknown) =>
  (schema.safeParse({ amounts }).error?.issues ?? []).filter((fehler) => fehler.path[0] === "amounts").map((fehler) => fehler.code);

afterEach(() => vi.unstubAllEnvs());

describe("Steuersätze am Eingangsbeleg in Haben AT", () => {
  it("bietet am 1.7.2026 20, 10, 13 und 4,9 % an, am 30.6.2026 kein 4,9 %", async () => {
    const at = await app("AT");
    expect(saetze(at.taxRatePresets({ date: "2026-07-01" }))).toEqual([2000, 1000, 1300, 490, 0]);
    expect(saetze(at.taxRatePresets({ date: "2026-06-30" }))).toEqual([2000, 1000, 1300, 0]);
    expect(at.saetzeVomBeleg("2026-06-30")).toEqual([2000, 1000, 1300, 0]);
    expect(at.neuerSatz).toBe(2000);
  });

  it("Lieferung 30.6.2026, Rechnung 5.7.2026: Es zählt der Tag der Leistung", async () => {
    const at = await app("AT");
    const datum = at.taxRateDate({ documentDate: "2026-07-05", serviceFrom: "2026-06-30", serviceTo: "" });
    expect(saetze(at.taxRatePresets({ date: datum }))).toEqual([2000, 1000, 1300, 0]);
  });

  it("verlangt für 20 % keinen Haken nach § 24 UStG und hält für keinen Satz einen fest", async () => {
    const at = await app("AT");
    const stand = { applies: true, date: "2026-07-01", reverseCharge: null };
    expect(at.confirmationAfterChange({ ...stand, rates: [1900] }, { ...stand, rates: [1900], forRate: 1900 })).toBe(false);
    expect(at.pendingRates({ booked: false, confirmed: false, reverseCharge: false, date: "2026-07-01", rows: [{ taxRate: 2000, deductible: true }] })).toEqual(
      [],
    );
  });

  it("die Auslesung nennt ausländische Sätze ohne den deutschen § 24 und schweigt zu regulären", async () => {
    const at = await app("AT");
    expect(at.eigenerSatzHinweis([2000, 490], "2026-07-01", "EUR")).toBeNull();
    const hinweis = at.eigenerSatzHinweis([1900], "2026-07-01", "EUR");
    expect(hinweis).toContain("kennt Haben AT am Tag der Leistung nicht");
    expect(hinweis).not.toMatch(/§\s24|aus Österreich/);
  });

  it("das Schema nimmt vier positive Sätze und 0 % an einem Beleg an", async () => {
    const zeilen = [2000, 1000, 1300, 490, 0].map((taxRate) => ({ taxRate, net: 10_000, tax: taxRate }));
    const at = await app("AT");
    expect(fehlerAnBetraegen(at.documentInputSchema, zeilen)).toEqual([]);
    const de = await app(undefined);
    expect(fehlerAnBetraegen(de.documentInputSchema, zeilen)).toEqual(["too_big"]);
  });

  it("ohne die Variable bleibt alles deutsch", async () => {
    const de = await app(undefined);
    expect(saetze(de.taxRatePresets({ date: "2026-07-01" }))).toEqual([1900, 700, 0]);
    expect(de.saetzeVomBeleg("2026-07-01")).toEqual([1900, 700, 0]);
    expect(de.neuerSatz).toBe(1900);
    expect(de.eigenerSatzHinweis([2000], "2026-07-01", "EUR")).toMatch(/§\s24/);
    const stand = { applies: true, date: "2026-07-01", reverseCharge: null, rates: [780] };
    expect(de.confirmationAfterChange(stand, { ...stand, forRate: 780 })).toBe(true);
  });
});
