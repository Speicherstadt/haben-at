import { afterEach, describe, expect, it, vi } from "vitest";
import { kleinunternehmerGrenzenAT } from "./kleinunternehmer-stand.ts";

/*
 * Haben AT nimmt Stand und Warnungen zur Kleinunternehmergrenze aus `pruefeKleinunternehmerAT` (haben-at#87): 55.000 €
 * auch im Gründungsjahr, Vorwarnung ab 80 %, Toleranz bis 60.500 €. Der Umsatz bleibt der vereinnahmte Umsatz, den
 * Haben rechnet; die Datenbank ist hier eine Attrappe.
 */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft

const umsatz = vi.hoisted(() => ({ jahre: new Map<number, number>() }));
vi.mock("../../../apps/web/src/server/db/index.ts", () => ({ db: {} }));
vi.mock("../../../apps/web/src/server/modules/auswertungen/gesamtumsatz.ts", () => ({
  gesamtumsatzForYear: async (jahr: number) => ({ included: umsatz.jahre.get(jahr) ?? 0, complete: true }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  umsatz.jahre.clear();
});

describe("Grenzen der Kleinunternehmerregelung in Haben AT", () => {
  it("warnt ab 44.000 € vor, darunter nicht", () => {
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: false, aktuell: 4_400_000, vorjahr: 0 }).naheAktuell).toBe(true);
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: false, aktuell: 4_399_999, vorjahr: 0 }).naheAktuell).toBe(false);
  });

  it("nennt 55.000 € als Grenze und 60.500 € als Toleranz, auch im Gründungsjahr", () => {
    const grenzen = { jahresgrenze: 5_500_000, vorjahresgrenze: 5_500_000, toleranzgrenze: 6_050_000 };
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: false, aktuell: 5_800_000, vorjahr: 0 })).toEqual({
      ...grenzen,
      naheAktuell: true,
      vorjahresgrenzeUeberschritten: false,
    });
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: true, aktuell: 3_000_000, vorjahr: 0 })).toMatchObject(grenzen);
  });

  it("beendet die Befreiung, wenn das Vorjahr über 55.000 € lag, nicht im Gründungsjahr", () => {
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: false, aktuell: 0, vorjahr: 5_500_001 }).vorjahresgrenzeUeberschritten).toBe(true);
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: false, aktuell: 0, vorjahr: 5_500_000 }).vorjahresgrenzeUeberschritten).toBe(false);
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: true, aktuell: 0, vorjahr: 9_000_000 }).vorjahresgrenzeUeberschritten).toBe(false);
  });

  it("zählt einen negativen Saldo als 0 €", () => {
    expect(kleinunternehmerGrenzenAT({ jahr: 2026, gruendungsjahr: false, aktuell: -100, vorjahr: -100 }).naheAktuell).toBe(false);
  });

  it("bricht für ein Jahr ohne geprüften Rechtsstand ab, statt Grenzen zu raten", () => {
    expect(() => kleinunternehmerGrenzenAT({ jahr: 2028, gruendungsjahr: false, aktuell: 0, vorjahr: 0 })).toThrow(/2028/);
  });
});

/** `kleinunternehmerStand` und `pruefeUmsatzgrenze` aus Haben mit `VITE_HABEN_LAND`, Stichtag 15.12.2026 */
async function haben(landWert: "AT" | "DE") {
  vi.stubEnv("VITE_HABEN_LAND", landWert);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
  vi.resetModules();
  const [{ kleinunternehmerStand }, { pruefeUmsatzgrenze, UmsatzgrenzeError }] = await Promise.all([
    import(`${APP}/server/modules/auswertungen/kleinunternehmer.ts`),
    import(`${APP}/server/modules/rechnungen/umsatzgrenze.ts`),
  ]);
  const rechnung = { kind: "rechnung", issueDate: "2026-12-15", taxTreatment: "kleinunternehmer", taxDetails: null };
  const festschreiben = (netto: number, foundedOn: string | null = "2020-01-01") =>
    pruefeUmsatzgrenze({}, rechnung, netto, { foundedOn, kleinunternehmer: true }, kleinunternehmerStand);
  return { kleinunternehmerStand, festschreiben, UmsatzgrenzeError };
}

describe("Stand und Warnung beim Festschreiben in Haben AT", () => {
  it("zeigt den Stand mit den österreichischen Grenzen", async () => {
    umsatz.jahre.set(2026, 4_500_000);
    const { kleinunternehmerStand } = await haben("AT");
    expect(await kleinunternehmerStand("2026-12-15", "2020-01-01", {})).toMatchObject({
      jahr: 2026,
      aktuell: { netto: 4_500_000 },
      naheAktuell: true,
      jahresgrenze: 5_500_000,
      toleranzgrenze: 6_050_000,
    });
  });

  it("warnt erst mit der Rechnung, die 55.000 € überschreitet, auch innerhalb der Toleranz", async () => {
    umsatz.jahre.set(2026, 5_000_000);
    const { festschreiben, UmsatzgrenzeError } = await haben("AT");
    await expect(festschreiben(500_000)).resolves.toBeUndefined();
    await expect(festschreiben(500_001)).rejects.toBeInstanceOf(UmsatzgrenzeError);
    await expect(festschreiben(500_001)).rejects.toMatchObject({ grenze: 5_500_000, vorjahresumsatz: undefined });
  });

  it("warnt im Gründungsjahr nicht schon ab 25.000 € wie in Deutschland", async () => {
    umsatz.jahre.set(2026, 2_400_000);
    const { festschreiben } = await haben("AT");
    await expect(festschreiben(200_000, "2026-03-01")).resolves.toBeUndefined();
  });

  it("warnt bei einem Vorjahr über 55.000 € schon bei der ersten Rechnung", async () => {
    umsatz.jahre.set(2025, 5_600_000);
    const { festschreiben } = await haben("AT");
    await expect(festschreiben(10_000)).rejects.toMatchObject({ vorjahresumsatz: 5_600_000 });
  });

  it("lässt Haben für Deutschland bei 100.000 € und 25.000 € Vorjahr", async () => {
    umsatz.jahre.set(2025, 2_600_000);
    const { kleinunternehmerStand } = await haben("DE");
    const stand = await kleinunternehmerStand("2026-12-15", "2020-01-01", {});
    expect(stand).toMatchObject({ jahresgrenze: 10_000_000, vorjahresgrenze: 2_500_000, vorjahresgrenzeUeberschritten: true });
    expect(stand).not.toHaveProperty("toleranzgrenze");
  });
});

const REACT = "react"; // packages/at hat keine Typen für React
const REACT_SERVER = "react-dom/server";
vi.mock("@tanstack/react-router", () => ({ Link: (props: { children: unknown }) => props.children }));

/** Text der Hinweise auf der Startseite in Haben AT bei diesem Umsatz */
async function hinweise(netto: number) {
  umsatz.jahre.set(2026, netto);
  const { kleinunternehmerStand } = await haben("AT");
  const [{ createElement }, { renderToStaticMarkup }, { KleinunternehmerHinweise }] = await Promise.all([
    import(REACT),
    import(REACT_SERVER),
    import(`${APP}/components/KleinunternehmerHinweise.tsx`),
  ]);
  const stand = await kleinunternehmerStand("2026-12-15", "2020-01-01", {});
  return renderToStaticMarkup(createElement(KleinunternehmerHinweise, { stand }))
    .replace(/<[^>]+>/g, " ")
    .replaceAll("\u00a0", " ");
}

describe("Hinweise zur Kleinunternehmergrenze in Haben AT", () => {
  it("nennt § 6 Abs. 1 Z 27 UStG und die Toleranz bei der Vorwarnung", async () => {
    const text = await hinweise(4_500_000);
    expect(text).toContain("§ 6 Abs. 1 Z 27 UStG");
    expect(text).not.toContain("§ 19 UStG");
    expect(text).toContain("mit Toleranz bis 60.500,00 €");
  });

  it("lässt die Befreiung innerhalb der Toleranz für dieses Jahr bestehen", async () => {
    expect(await hinweise(5_800_000)).toContain("innerhalb der Toleranz bis 60.500,00 €. Die Befreiung gilt in diesem Jahr weiter");
  });

  it("meldet das Ende der Befreiung über 60.500 €", async () => {
    expect(await hinweise(6_050_001)).toContain("über der Toleranzgrenze von 60.500,00 €");
  });
});
