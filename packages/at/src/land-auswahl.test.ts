import type { Land } from "@haben/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { kilometergeldAT } from "./index.ts";

/**
 * Der Zweig in `apps/web/src/lib/land.ts` ist die Abweichung von Haben AT (haben-at#46); getestet wird er hier, weil Tests
 * von Haben nicht angepasst werden. Vitest liest `import.meta.env.VITE_HABEN_LAND` aus `process.env`. Der Pfad steht in
 * einer Variablen, damit `tsc` für dieses Paket die Datei der App (mit den Typen von Vite) nicht mitprüft.
 */
const LAND_DER_APP = "../../../apps/web/src/lib/land.ts";

/** Nach `resetModules` sind die Pakete neu geladen; verglichen wird deshalb über Werte, nicht über die Objekte */
async function landDerApp(): Promise<Land> {
  vi.resetModules();
  return ((await import(LAND_DER_APP)) as { land: Land }).land;
}

describe("Auswahl des Landes in der App (haben-at#46)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("wählt Österreich bei VITE_HABEN_LAND=AT", async () => {
    vi.stubEnv("VITE_HABEN_LAND", "AT");
    const land = await landDerApp();
    expect(land.inland).toBe("AT");
    expect(land.kilometergeld.hinweis).toBe(kilometergeldAT.hinweis);
  });

  it("bleibt ohne Angabe oder mit einem anderen Wert deutsch", async () => {
    vi.stubEnv("VITE_HABEN_LAND", undefined);
    expect((await landDerApp()).inland).toBe("DE");
    vi.stubEnv("VITE_HABEN_LAND", "at");
    expect((await landDerApp()).inland).toBe("DE");
  });
});
