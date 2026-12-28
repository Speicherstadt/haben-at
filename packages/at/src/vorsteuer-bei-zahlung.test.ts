import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type BelegZahlungAT, vorsteuerJeMonatAT } from "./vorsteuer-zahlung.ts";

/*
 * Vorsteuer erst bei Zahlung (haben-at#44), gegen Postgres: Wer nach vereinnahmten Entgelten versteuert, zieht die
 * Vorsteuer erst mit der Zahlung ab (§ 12 Abs. 1 Z 1 lit. a UStG 1994). Die Fälle stammen aus haben-at#37, „spätere
 * Einbindung“; je Monat muss das Journal dasselbe ergeben wie `vorsteuerJeMonatAT`.
 */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft
const { leeren, setupTestDb, testDatabaseUrl } = await import(`${APP}/server/test-db.ts`);

const IBAN = "DE89370400440532013000";
const AKTEUR = "at";
const SATZ = 2000;

describe.skipIf(!testDatabaseUrl)("Vorsteuer erst bei Zahlung in Haben AT (Postgres, haben-at#44)", () => {
  // biome-ignore lint/suspicious/noExplicitAny: Die Module der App kommen über einen Pfad, den tsc hier nicht auflöst
  let sql: any, documents: any, mitKontierung: any, bank: any, cash: any, vat: any, core: any, abgleich: any, db: any, anteile: any, land: any;
  let lauf = 0;
  let zwischenkonto = "1548";
  let vorsteuerKonto = "1570";

  beforeAll(async () => {
    vi.stubEnv("VITE_HABEN_LAND", "AT");
    vi.resetModules();
    sql = await setupTestDb();
    core = await import("@haben/core");
    documents = await import(`${APP}/server/modules/belege/index.ts`);
    ({ mitKontierung } = await import(`${APP}/server/modules/belege/test-kontierung.ts`));
    bank = await import(`${APP}/server/modules/bank/index.ts`);
    cash = await import(`${APP}/server/modules/bank/cash.ts`);
    vat = await import(`${APP}/server/modules/umsatzsteuer/vat-figures.ts`);
    abgleich = await import(`${APP}/server/modules/auswertungen/abgleich.ts`);
    ({ db } = await import(`${APP}/server/db/index.ts`));
    anteile = await import(`${APP}/server/modules/umsatzsteuer/vorsteuer-anteile.ts`);
    ({ land } = await import(`${APP}/lib/land.ts`));
  }, 60_000);

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.resetModules();
    await sql?.end();
  });

  async function firma(versteuerung: "ist" | "soll", kontenrahmen: "SKR03" | "SKR04" = "SKR03") {
    zwischenkonto = core.ACCOUNTS[kontenrahmen].vorsteuerNochNichtAbziehbar;
    vorsteuerKonto = core.ACCOUNTS[kontenrahmen].vorsteuer.custom;
    await leeren(sql)`truncate seals, audit_log, write_offs, allocations, bank_transactions, bank_imports, bank_accounts, journal_lines,
      journal_entries, cash_entries, document_cancellations, document_amounts, documents, contacts, cost_centers, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban,
        versteuerung, kontenrahmen, rechtsform, kleinunternehmer, payment_term_days, journal_ab)
      values (1, 'Testfirma', 'Musterstraße 1', '1010', 'Wien', 'rechnung@example.com', '+43 1 1', '198/113/10010',
              'ATU12345675', 'BY', ${IBAN}, ${versteuerung}, ${kontenrahmen}, 'einzelunternehmen', false, 14, 2026)`;
  }

  /** Angaben eines Eingangsbelegs mit 20 %; `net`/`tax` in Cent, `vorsteuerAnteil` in Basispunkten (10000 = voll abziehbar) */
  function angaben(net: number, tax: number, felder: Record<string, unknown> = {}, vorsteuerAnteil?: number) {
    const amounts = [{ taxRate: SATZ, net, tax, ...(vorsteuerAnteil === undefined ? {} : { vorsteuerAnteil }) }];
    return mitKontierung({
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
      ...felder,
    });
  }

  /** Legt den Beleg als Entwurf an, ohne zu buchen */
  async function entwurf(input: unknown) {
    lauf++;
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 44, lauf % 256, Math.floor(lauf / 256)]);
    const { id } = await documents.uploadDocument(AKTEUR, { bytes, filename: `beleg-${lauf}.jpg` });
    await documents.updateDocument(AKTEUR, id, input);
    return id as string;
  }

  /** Bucht einen Eingangsbeleg mit 20 % (Angaben wie `angaben`) */
  async function beleg(net: number, tax: number, felder: Record<string, unknown> = {}, vorsteuerAnteil?: number) {
    const id = await entwurf(angaben(net, tax, felder, vorsteuerAnteil));
    await documents.bookDocument(AKTEUR, id);
    return id;
  }

  /** Zahlung auf den Beleg über die Bank; `cents` als Ausgang positiv */
  async function zahlen(documentId: string, datum: string, cents: number) {
    lauf++;
    const [jahr, monat, tag] = datum.split("-");
    const de = `${tag}.${monat}.${jahr!.slice(2)}`;
    const zweck = `Zahlung ${lauf}`;
    const csv =
      `"Girokonto";"${IBAN}"\n\n` +
      `"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n` +
      `"${de}";"${de}";"Gebucht";"Testfirma";"Papier Huber";"${zweck}";"Überweisung";"DE02120300000000202051";"${(-cents / 100).toFixed(2).replace(".", ",")}";"";"";""\n`;
    await bank.importStatement(AKTEUR, { bytes: new TextEncoder().encode(csv), filename: `${lauf}.csv` }, null);
    const transactionId = (await sql`select id from bank_transactions where purpose = ${zweck}`)[0].id as string;
    await bank.allocate(AKTEUR, { kind: "document", transactionId, documentId, amount: -cents });
  }

  async function saldo(konto: string): Promise<number> {
    const [row] = await sql`select coalesce(sum(debit - credit), 0)::int as saldo from journal_lines where account = ${konto}`;
    return row.saldo;
  }
  /** Kz 66 des Monats; die Liste der Belege (Nebenbuch) ergibt dieselbe Summe */
  async function kz66(month: number, year = 2026): Promise<number> {
    const figures = await vat.computeVatFigures({ year, month });
    expect(
      figures.inputTax.reduce((s: number, z: { tax: number }) => s + z.tax, 0),
      `Nebenbuch ${year}-${month}`,
    ).toBe(figures.kz66);
    return figures.kz66;
  }
  /** Abgleich Journal gegen die Vorgänge ohne Befund */
  async function stimmig() {
    const { zeilen } = await abgleich.abgleichJahr(2026, "2026-12-20");
    expect(abgleich.abweichungen(zeilen)).toEqual([]);
  }
  /** Kz 66 je Monat Juli bis Dezember 2026 */
  const kz66Juli = async () => Promise.all([7, 8, 9, 10, 11, 12].map((m) => kz66(m)));
  const paket = (brutto: number, anteil = 100): BelegZahlungAT => ({
    brutto,
    satz: SATZ,
    leistungsdatum: "2026-07-05",
    rechnungsdatum: "2026-07-05",
    privatanteil: 100 - anteil,
    abzugsfaehig: anteil > 0,
  });

  it("Rechnung über 1.200 € mit 200 € Umsatzsteuer: ohne Zahlung keine Vorsteuer", async () => {
    await firma("ist");
    await beleg(100_000, 20_000);
    expect(await kz66Juli()).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await saldo(vorsteuerKonto)).toBe(0);
    expect(await saldo(zwischenkonto)).toBe(20_000);
    await stimmig();
  });

  it.each(["SKR03", "SKR04"] as const)("zwei Teilzahlungen à 600 € in verschiedenen Monaten: je 100 € Vorsteuer (%s)", async (kontenrahmen) => {
    await firma("ist", kontenrahmen);
    const id = await beleg(100_000, 20_000);
    await zahlen(id, "2026-08-10", 60_000);
    await zahlen(id, "2026-09-10", 60_000);
    expect(await kz66Juli()).toEqual([0, 10_000, 10_000, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
    await stimmig();
  });

  it("drei Teilzahlungen à 400 €: zusammen genau 200 €, je Monat wie vorsteuerJeMonatAT", async () => {
    await firma("ist");
    const id = await beleg(100_000, 20_000);
    const zahlungen = [
      { datum: "2026-08-10", betrag: 40_000 },
      { datum: "2026-09-10", betrag: 40_000 },
      { datum: "2026-10-10", betrag: 40_000 },
    ];
    for (const z of zahlungen) await zahlen(id, z.datum, z.betrag);
    const erwartet = vorsteuerJeMonatAT(paket(120_000), zahlungen)!;
    expect(erwartet.map((m) => m.vorsteuer)).toEqual([6667, 6666, 6667]);
    expect(await kz66Juli()).toEqual([0, 6667, 6666, 6667, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
    await stimmig();
  });

  it("60 € mit 20 % und 30 % nicht abziehbar: 3,50 € nach 30 € Zahlung, 7,00 € nach voller Zahlung", async () => {
    await firma("ist");
    const id = await beleg(5000, 1000, {}, 7000);
    await zahlen(id, "2026-08-10", 3000);
    expect(await kz66(8)).toBe(350);
    await zahlen(id, "2026-09-10", 3000);
    expect(await kz66Juli()).toEqual([0, 350, 350, 0, 0, 0]);
    expect(vorsteuerJeMonatAT(paket(6000, 70), [{ datum: "2026-08-10", betrag: 3000 }])).toEqual([{ monat: "2026-08", vorsteuer: 350 }]);
  });

  it("ohne Abzugsberechtigung keine Vorsteuer, auch nach voller Zahlung", async () => {
    await firma("ist");
    const id = await beleg(100_000, 20_000, {}, 0);
    await zahlen(id, "2026-08-10", 120_000);
    expect(await kz66Juli()).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
  });

  it("Rechnung im Dezember, Zahlung im Jänner: Vorsteuer erst im Jänner", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-20T10:00:00Z"));
    await firma("ist");
    const id = await beleg(100_000, 20_000, { documentDate: "2026-12-10" });
    expect(await kz66(12)).toBe(0);
    await zahlen(id, "2027-01-08", 120_000);
    expect(await kz66(12)).toBe(0);
    expect(await kz66(1, 2027)).toBe(20_000);
  });

  it("Anzahlung vor der Leistung: Abzug mit der Zahlung, kein zweiter bei der Leistung", async () => {
    await firma("ist");
    const id = await beleg(100_000, 20_000, { serviceFrom: "2026-09-01", serviceTo: "2026-09-30" });
    await zahlen(id, "2026-08-10", 120_000);
    expect(await kz66Juli()).toEqual([0, 20_000, 0, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
  });

  it("Leistung nach dem Beleg, Zahlung erst danach: nichts zur Ausführung, alles mit der Zahlung", async () => {
    await firma("ist");
    const id = await beleg(100_000, 20_000, { serviceFrom: "2026-09-01", serviceTo: "2026-09-30" });
    expect(await kz66Juli()).toEqual([0, 0, 0, 0, 0, 0]);
    await zahlen(id, "2026-10-10", 120_000);
    expect(await kz66Juli()).toEqual([0, 0, 0, 20_000, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
    await stimmig();
  });

  it("bar bezahlt: Vorsteuer am Tag des Belegs, denn dann ist gezahlt", async () => {
    await firma("ist");
    await cash.createCashEntry(AKTEUR, { kind: "einlage", date: "2026-07-01", amount: 200_000 }, "2026-07-01");
    await beleg(100_000, 20_000, { payment: "kasse" });
    expect(await kz66Juli()).toEqual([20_000, 0, 0, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
  });

  it("bar bezahlt, Leistung erst später: Anzahlung, Vorsteuer mit der Barzahlung (§ 12 Abs. 1 Z 1 lit. b UStG 1994)", async () => {
    await firma("ist");
    await cash.createCashEntry(AKTEUR, { kind: "einlage", date: "2026-07-01", amount: 200_000 }, "2026-07-01");
    await beleg(100_000, 20_000, { payment: "kasse", serviceFrom: "2026-09-01", serviceTo: "2026-09-30" });
    expect(await kz66Juli()).toEqual([20_000, 0, 0, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
    await stimmig();
  });

  // Bewusste Grenze: Haben bucht den Beleg zum Belegdatum und die Zahlung getrennt (#3625); die Vorsteuer bleibt beim Belegdatum
  it("privat bezahlt mit späterem „Bezahlt am“: Vorsteuer wie in Haben zum Belegdatum, nichts bleibt geparkt", async () => {
    await firma("ist");
    await beleg(100_000, 20_000, { payment: "privat", paidAt: "2026-08-10" });
    expect(await kz66Juli()).toEqual([20_000, 0, 0, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
    await stimmig();
  });

  it("ein Beleg mit Freigabe zur Ausführung (gebucht vor haben-at#44) bleibt bei ihr", async () => {
    // Gebucht nach der Regel von vor haben-at#44 (wie in Haben): Die Freigabe zur Ausführung im September steht im Journal
    await firma("ist");
    const { inland } = land;
    land.inland = "DE";
    core.meldeVorsteuerSchluessel(() => null);
    const id = await beleg(100_000, 20_000, { serviceFrom: "2026-09-15", serviceTo: "2026-09-15" }).finally(() => {
      land.inland = inland;
      core.meldeVorsteuerSchluessel(land.vorsteuerSchluessel);
    });
    expect(await db.transaction((tx: unknown) => anteile.bisZurZahlungGeparkt(tx, id))).toBe(false);
    expect(await db.transaction((tx: unknown) => anteile.fuehrtFreigabe(tx, id))).toBe(true);
    expect(await kz66Juli()).toEqual([0, 0, 20_000, 0, 0, 0]);
    await stimmig();
  });

  it("die Vorschau „So wird gebucht“ nennt bei Ist die Zahlung, nicht die Ausführung", async () => {
    await firma("ist");
    const hinweis = async (felder: Record<string, unknown>, vorsteuerAnteil?: number) => {
      const input = angaben(100_000, 20_000, felder, vorsteuerAnteil);
      return (await documents.buchungsvorschau(await entwurf(input), input)).hinweis;
    };
    const zahlung = "Die Vorsteuer wartet auf die Zahlung. Mit jeder Zahlung gibt Haben ihren Anteil frei.";
    expect(await hinweis({})).toBe(zahlung);
    expect(await hinweis({ serviceFrom: "2026-09-01", serviceTo: "2026-09-30" })).toBe(zahlung);
    expect(await hinweis({}, 0)).toBe(null);
    await firma("soll");
    expect(await hinweis({ serviceFrom: "2026-09-01", serviceTo: "2026-09-30" })).toMatch(/wartet auf die Ausführung der Leistung/);
    expect(await hinweis({})).toBe(null);
  });

  it("bei Sollbesteuerung wie in Haben: Vorsteuer mit Rechnung und Leistung", async () => {
    await firma("soll");
    await beleg(100_000, 20_000);
    expect(await kz66Juli()).toEqual([20_000, 0, 0, 0, 0, 0]);
    expect(await saldo(zwischenkonto)).toBe(0);
  });
});
