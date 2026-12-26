import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/*
 * Offene Belege aus einem anderen Programm übernehmen (archiv/legacy-open-uebernahme.ts) in Haben AT (haben-at#43). Haben
 * lässt nur 19, 7 und 0 % zu (legacy-open-gruende.ts), österreichische Sätze also nicht. Die Übernahme ist eine
 * Belegbuchung gegen den Saldenvortrag ohne Steuerschlüssel, die Sperre für VStAndere in post() berührt sie nicht.
 */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft
const { leeren, setupTestDb, testDatabaseUrl } = await import(`${APP}/server/test-db.ts`);
const AKTEUR = "at";

describe.skipIf(!testDatabaseUrl)("Übernahme offener Belege in Haben AT (Postgres, haben-at#43)", () => {
  // biome-ignore lint/suspicious/noExplicitAny: Die Module der App kommen über einen Pfad, den tsc hier nicht auflöst
  let sql: any, legacy: any, bank: any, storage: any;

  beforeAll(async () => {
    vi.stubEnv("VITE_HABEN_LAND", "AT");
    vi.resetModules();
    sql = await setupTestDb();
    legacy = await import(`${APP}/server/modules/archiv/legacy-open.ts`);
    bank = await import(`${APP}/server/modules/bank/index.ts`);
    storage = await import(`${APP}/server/storage.ts`);
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    // Kein Landeszustand in spätere Testdateien desselben Workers
    vi.resetModules();
    await sql?.end();
  });

  async function firma(kontenrahmen: "SKR03" | "SKR04", versteuerung: "ist" | "soll") {
    await leeren(sql)`truncate write_offs, allocations, bank_transactions, bank_imports, bank_accounts, journal_lines, journal_entries,
      document_amounts, documents, invoice_lines, invoices, lexoffice_voucher_files, lexoffice_vouchers, lexoffice_imports,
      contact_versions, contacts, company, seals, audit_log, audit_chain cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban, versteuerung, kontenrahmen)
      values (1, 'Testfirma', 'Musterstraße 1', '1010', 'Wien', 'rechnung@example.com', '+43 1 1', '198/113/10010',
              'ATU12345675', 'BY', 'DE89370400440532013000', ${versteuerung}, ${kontenrahmen})`;
    await sql`insert into lexoffice_imports (status, progress) values ('fertig', ${JSON.stringify({ phase: "fertig" })}::jsonb)`;
  }

  async function uebernehmen(number: string, rate: number, net: number, tax: number) {
    const gross = net + tax;
    const taxes = [{ rate, net, tax }];
    const [row] = await sql`insert into lexoffice_vouchers (source, lexoffice_id, import_id, type, direction, number, date, due_date, status,
        contact_name, net, tax, gross, taxes, categories, payment, raw)
      values ('lexoffice', ${crypto.randomUUID()}, (select id from lexoffice_imports limit 1), 'purchaseinvoice', 'ausgabe',
        ${number}, '2026-09-25', '2026-09-25', 'open', 'Papier Huber', ${net}, ${tax}, ${gross},
        ${JSON.stringify(taxes)}::jsonb, ${JSON.stringify([{ categoryId: "x", name: "Bürobedarf", ...taxes[0] }])}::jsonb,
        ${JSON.stringify({ status: "openRevenue", openAmount: gross, paidDate: null, items: [] })}::jsonb,
        ${JSON.stringify({ address: { name: "Papier Huber" } })}::jsonb)
      returning id`;
    const sha = await storage.storeFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 43, ...new TextEncoder().encode(number)]));
    await sql`insert into lexoffice_voucher_files (voucher_id, role, filename, mime_type, sha256, size)
      values (${row.id}, 'anhang', ${`${number}.jpg`}, 'image/jpeg', ${sha}, 10)`;
    return row.id as string;
  }

  const zeilen = async () =>
    (
      await sql`select e.source_type, l.account, l.debit - l.credit as saldo, l.tax_code from journal_lines l
        join journal_entries e on e.id = l.entry_id order by e.source_type, l.account`
    ).map((r: { source_type: string; account: string; saldo: string; tax_code: string | null }) => [r.source_type, r.account, Number(r.saldo), r.tax_code]);

  for (const [kontenrahmen, versteuerung] of [
    ["SKR03", "ist"],
    ["SKR04", "soll"],
  ] as const) {
    it.each([2000, 780])(
      `lässt einen Beleg zu %i Basispunkten nicht übernehmen (${kontenrahmen}, ${versteuerung})`,
      async (rate) => {
        await firma(kontenrahmen, versteuerung);
        await uebernehmen(`ER-${rate}`, rate, 10_000, rate);
        expect((await legacy.openLegacyItems()).map((i: { blocker: string | null }) => i.blocker)).toEqual(["Steuersatz, den Haben nicht kennt"]);
        expect(await legacy.takeOverAll(AKTEUR)).toEqual([]);
      },
      60_000,
    );

    it(`übernimmt einen Beleg zu 19 % ohne Steuerschlüssel und mindert die Vorsteuer mit Skonto (${kontenrahmen}, ${versteuerung})`, async () => {
      await firma(kontenrahmen, versteuerung);
      const voucher = await uebernehmen("ER-1900", 1900, 10_000, 1900);
      expect(await legacy.takeOverAll(AKTEUR)).toEqual([{ number: "ER-1900" }]);
      expect((await zeilen()).map((z: unknown[]) => [z[0], z[3]])).toEqual([
        ["document", null],
        ["document", null],
      ]);
      const [{ id }] = await sql`select id from documents where lexoffice_voucher_id = ${voucher}`;
      await bank.writeOff(AKTEUR, { kind: "skontoErhalten", documentId: id, date: "2026-10-02", amount: -595 });
      const konto = kontenrahmen === "SKR03" ? "1576" : "1406";
      expect((await zeilen()).filter((z: unknown[]) => z[1] === konto).map((z: unknown[]) => z[3])).toEqual(["VSt19"]);
    }, 60_000);
  }
});
