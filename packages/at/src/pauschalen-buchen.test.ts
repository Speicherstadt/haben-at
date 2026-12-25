import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/* Wege von der Wohnung zur Betriebsstätte in Haben AT (haben-at#46), gegen Postgres: Kilometergeld statt Entfernungspauschale. */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft
const { leeren, setupTestDb, testDatabaseUrl } = await import(`${APP}/server/test-db.ts`);

describe.skipIf(!testDatabaseUrl)("Wege zur Betriebsstätte in Haben AT buchen (Postgres)", () => {
  // biome-ignore lint/suspicious/noExplicitAny: Die Module der App kommen über einen Pfad, den tsc hier nicht auflöst
  let buchhaltung: any, sql: any;

  beforeAll(async () => {
    vi.stubEnv("VITE_HABEN_LAND", "AT");
    vi.resetModules();
    sql = await setupTestDb();
    buchhaltung = await import(`${APP}/server/modules/buchhaltung/pauschalen.ts`);
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    await sql?.end();
  });

  async function firma(kontenrahmen: string, versteuerung: string) {
    await leeren(sql)`truncate pauschalen, journal_lines, journal_entries, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban,
        versteuerung, kontenrahmen, rechtsform, payment_term_days, journal_ab)
      values (1, 'Testfirma', 'Musterstraße 1', '1010', 'Wien', 'rechnung@example.com', '+43 1 1', '198/113/10010',
              'ATU12345675', 'BY', 'DE89370400440532013000', ${versteuerung}, ${kontenrahmen}, 'einzelunternehmen', 14, 2026)`;
  }

  // Aufwand und Privateinlage wie in Haben (packages/core/src/pauschalen.ts), nicht das Konto der Entfernungspauschale (4678, 6688)
  for (const [kontenrahmen, versteuerung, aufwand, privateinlage] of [
    ["SKR03", "ist", "4673", "1890"],
    ["SKR04", "soll", "6673", "2180"],
  ] as const) {
    it(`bucht 12 km zur Betriebsstätte und zurück als Fahrt: 24 km × 0,50 € = 12,00 € (${kontenrahmen}, ${versteuerung})`, async () => {
      await firma(kontenrahmen, versteuerung);
      const weg = { art: "fahrt", date: "2026-04-14", description: "Wohnung – Atelier", km: 12, fahrzeug: "pkw", hinUndZurueck: true };
      const pauschale = await buchhaltung.createPauschale("at", weg, "2026-04-30");
      expect(pauschale.amount).toBe(1_200);
      const zeilen = await sql`select account, debit::int, credit::int from journal_lines where entry_id = ${pauschale.journalEntryId} order by debit desc`;
      expect([...zeilen]).toEqual([
        { account: aufwand, debit: 1_200, credit: 0 },
        { account: privateinlage, debit: 0, credit: 1_200 },
      ]);
    });
  }

  it("bucht keine deutsche Entfernungspauschale", async () => {
    await firma("SKR03", "ist");
    const wege = { art: "entfernung", month: "2026-04", tage: 15, km: 12, betriebsstaette: "Atelier" };
    await expect(buchhaltung.createPauschale("at", wege, "2026-04-30")).rejects.toThrow(/keine eigene Pauschale/);
    expect(await sql`select 1 from pauschalen`).toHaveLength(0);
  });
});
