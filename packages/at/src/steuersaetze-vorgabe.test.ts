import { afterEach, describe, expect, it, vi } from "vitest";

/* Wo Haben AT einer neuen Position ihren Satz gibt und wie viele Sätze die REST-API annimmt (haben-at#77). */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft

async function app(land: "AT" | undefined) {
  vi.stubEnv("VITE_HABEN_LAND", land);
  vi.resetModules();
  const [vorgabe, rest, api] = await Promise.all([
    import(`${APP}/server/modules/belege/kostenstellen-vorgabe.ts`),
    import(`${APP}/routes/_app/belege/-beleg-steuer-gehalten.ts`),
    import(`${APP}/server/modules/api/belege-bearbeiten-schemas.ts`),
  ]);
  return { ...vorgabe, ...rest, ...api };
}

afterEach(() => vi.unstubAllEnvs());

describe.each([
  ["AT", 2000, "120,00", 12_000, true],
  [undefined, 1900, "119,00", 11_900, false],
] as const)("Vorgaben am Eingangsbeleg (Land %s)", (land, satz, gesamt, rest, fuenfSaetze) => {
  it("die leere Position mit Kostenstelle trägt den Normalsatz", async () => {
    const { vorgabePosition } = await app(land);
    expect(vorgabePosition({ kost1Id: "k1", kost2Id: null }).map((p: { taxRate: number }) => p.taxRate)).toEqual([satz]);
  });

  it("„Rest ergänzen“ rechnet die neue Position mit dem Normalsatz: 100,00 € netto", async () => {
    const { restErgaenzen } = await app(land);
    const { neu } = restErgaenzen([], {}, new Set(), gesamt, rest, "netto", false);
    expect([neu.taxRate, neu.betrag]).toEqual([satz, "100,00"]);
  });

  it("die REST-API nimmt vier positive Sätze und 0 % nur in Haben AT an", async () => {
    const { documentPatchSchema } = await app(land);
    const amounts = [2000, 1000, 1300, 490, 0].map((taxRate) => ({ taxRate, tax: taxRate }));
    const fehler = (documentPatchSchema.safeParse({ amounts }).error?.issues ?? []).filter((f: { path: PropertyKey[] }) => f.path[0] === "amounts");
    expect(fehler.map((f: { code: string }) => f.code)).toEqual(fuenfSaetze ? [] : ["too_big"]);
  });
});
