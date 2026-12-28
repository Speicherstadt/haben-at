import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/*
 * Eingangsbelege mit österreichischen Steuersätzen buchen (haben-at#77), gegen Postgres. Jeder Satz trägt im Journal seinen
 * Schlüssel VSt:<Basispunkte> (haben-at#43); Skonto, Freigabe und Altbuchungen prüft vorsteuer-buchen.test.ts.
 */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft
const { leeren, setupTestDb, testDatabaseUrl } = await import(`${APP}/server/test-db.ts`);

describe.skipIf(!testDatabaseUrl)("Belege mit österreichischen Sätzen buchen (Postgres)", () => {
  // biome-ignore lint/suspicious/noExplicitAny: Die Module der App kommen über einen Pfad, den tsc hier nicht auflöst
  let documents: any, mitKontierung: any, sql: any;
  let lauf = 0;

  beforeAll(async () => {
    vi.stubEnv("VITE_HABEN_LAND", "AT");
    vi.resetModules();
    sql = await setupTestDb();
    documents = await import(`${APP}/server/modules/belege/index.ts`);
    ({ mitKontierung } = await import(`${APP}/server/modules/belege/test-kontierung.ts`));
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    await sql?.end();
  });

  async function firma(kontenrahmen: string, versteuerung: string, kleinunternehmer = false) {
    await leeren(sql)`truncate journal_lines, journal_entries, document_amounts, document_splits, documents, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban,
        versteuerung, kontenrahmen, rechtsform, kleinunternehmer, payment_term_days, journal_ab)
      values (1, 'Testfirma', 'Musterstraße 1', '1010', 'Wien', 'rechnung@example.com', '+43 1 1', '198/113/10010',
              'ATU12345675', 'BY', 'DE89370400440532013000', ${versteuerung}, ${kontenrahmen}, 'einzelunternehmen',
              ${kleinunternehmer}, 14, 2026)`;
  }

  async function entwurf(amounts: { taxRate: number; net: number; tax: number; vorsteuerAnteil?: number }[], abweichend = {}) {
    lauf++;
    const { id } = await documents.uploadDocument("at", { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 77, lauf]), filename: `beleg-${lauf}.jpg` });
    const felder = {
      supplierName: "Papier Huber",
      supplierUstId: "",
      invoiceNumber: `AT/${lauf}`,
      documentDate: "2026-07-05",
      dueDate: null,
      serviceFrom: null,
      serviceTo: null,
      category: "buero",
      payment: "bank",
      note: "",
      reverseCharge: null,
      currency: "EUR",
      averageTaxRateApplies: false,
      amounts,
      ...abweichend,
    };
    await documents.updateDocument("at", id, mitKontierung(felder));
    return id;
  }

  /**
   * Vorsteuerzeilen der Belegbuchung. Bei Istbesteuerung liegt die Vorsteuer bis zur Zahlung auf dem Zwischenkonto (SKR03
   * 1548, SKR04 1434; haben-at#44, § 12 Abs. 1 Z 1 lit. a UStG 1994), mit demselben Schlüssel je Satz.
   */
  const vorsteuer = async (id: string, versteuerung: "ist" | "soll" = "soll") =>
    (await sql`select l.debit, l.tax_code from journal_lines l join journal_entries e on e.id = l.entry_id
      where e.source_type = 'document' and e.source_id = ${id}
        and l.account in ${sql(versteuerung === "ist" ? ["1548", "1434"] : ["1570", "1400"])} order by l.debit`) as { debit: number; tax_code: string }[];

  for (const [kontenrahmen, versteuerung] of [
    ["SKR03", "ist"],
    ["SKR04", "soll"],
  ] as const) {
    it(`bucht 20 % ohne Haken als Vorsteuer (${kontenrahmen}, ${versteuerung})`, async () => {
      await firma(kontenrahmen, versteuerung);
      const id = await entwurf([{ taxRate: 2000, net: 10_000, tax: 2_000 }]);
      await documents.bookDocument("at", id);
      expect((await vorsteuer(id, versteuerung)).map((z) => [Number(z.debit), z.tax_code])).toEqual([[2_000, "VSt:2000"]]);
    });
  }

  for (const [kontenrahmen, versteuerung] of [
    ["SKR03", "ist"],
    ["SKR04", "soll"],
  ] as const) {
    it(`bucht 20 und 10 % an einem Beleg mit zwei Vorsteuerzeilen (${kontenrahmen}, ${versteuerung})`, async () => {
      await firma(kontenrahmen, versteuerung);
      const id = await entwurf([
        { taxRate: 2000, net: 10_000, tax: 2_000 },
        { taxRate: 1000, net: 5_000, tax: 500 },
      ]);
      await documents.bookDocument("at", id);
      expect((await vorsteuer(id, versteuerung)).map((z) => [Number(z.debit), z.tax_code])).toEqual([
        [500, "VSt:1000"],
        [2_000, "VSt:2000"],
      ]);
    });

    it(`bucht 20 % mit und 10 % ohne Vorsteuer an einem Beleg (${kontenrahmen}, ${versteuerung})`, async () => {
      await firma(kontenrahmen, versteuerung);
      const id = await entwurf([
        { taxRate: 2000, net: 10_000, tax: 2_000 },
        { taxRate: 1000, net: 10_000, tax: 1_000, vorsteuerAnteil: 0 },
      ]);
      await documents.bookDocument("at", id);
      expect((await vorsteuer(id, versteuerung)).map((z) => [Number(z.debit), z.tax_code])).toEqual([[2_000, "VSt:2000"]]);
    });
  }

  it("eine Berichtigung nach dem 1.7.2026 behält die 10 % der Leistung vom 30.6.2026", async () => {
    await firma("SKR04", "soll");
    const leistung = { serviceFrom: "2026-06-30", serviceTo: "2026-06-30" };
    const id = await entwurf([{ taxRate: 1000, net: 10_000, tax: 1_000 }], leistung);
    await documents.bookDocument("at", id);
    await entwurf([{ taxRate: 1000, net: -2_000, tax: -200 }], { ...leistung, documentDate: "2026-08-10" }).then((g) => documents.bookDocument("at", g));
    const zeilen = await sql`select sum(l.debit - l.credit)::int as vorsteuer from journal_lines l where l.account = '1400' and l.tax_code = 'VSt:1000'`;
    expect(zeilen[0].vorsteuer).toBe(800);
  });

  it("bucht 20 und 10 % ohne Vorsteuerabzug: Die Steuer ist Aufwand", async () => {
    await firma("SKR03", "ist", true);
    const id = await entwurf([
      { taxRate: 2000, net: 10_000, tax: 2_000 },
      { taxRate: 1000, net: 5_000, tax: 500 },
    ]);
    await documents.bookDocument("at", id);
    expect(await vorsteuer(id)).toEqual([]);
    expect(await vorsteuer(id, "ist")).toEqual([]);
  });

  it("bucht 4,9 % für eine Leistung vom 30.6.2026 nicht, 10 % schon", async () => {
    await firma("SKR03", "ist");
    const leistung = { serviceFrom: "2026-06-30", serviceTo: "2026-06-30" };
    await expect(documents.bookDocument("at", await entwurf([{ taxRate: 490, net: 10_000, tax: 490 }], leistung))).rejects.toThrow(
      /kennt Haben AT am Tag der Leistung nicht/,
    );
    const id = await entwurf([{ taxRate: 1000, net: 10_000, tax: 1_000 }], leistung);
    await documents.bookDocument("at", id);
    expect((await vorsteuer(id, "ist")).map((z) => Number(z.debit))).toEqual([1_000]);
  });
});
