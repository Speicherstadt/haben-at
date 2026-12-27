import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/*
 * Vorsteuer mit mehreren österreichischen Sätzen im Journal (haben-at#43), gegen Postgres: je Satz der Schlüssel
 * VSt:<Basispunkte> auf „Abziehbare Vorsteuer“ (SKR03 1570, SKR04 1400). Altbuchungen mit VStAndere bleiben lesbar.
 */

const APP = "../../../apps/web/src"; // Variable, damit tsc für packages/at die App-Dateien nicht mitprüft
const { leeren, setupTestDb, testDatabaseUrl } = await import(`${APP}/server/test-db.ts`);

const HEUTE = "2026-12-20";
const IBAN = "DE89370400440532013000";
const AKTEUR = "at";

type Satz = { taxRate: number; net: number; tax: number; vorsteuerAnteil?: number };
/** [Satz, Netto, Steuer] */
const satz = (taxRate: number, net: number, tax: number, vorsteuerAnteil?: number): Satz => ({
  taxRate,
  net,
  tax,
  ...(vorsteuerAnteil === undefined ? {} : { vorsteuerAnteil }),
});
/** Die vier Sätze aus Speicherstadt/haben#2802: 400,00 € netto, 47,90 € Steuer */
const VIER = [satz(2000, 10_000, 2000), satz(1000, 10_000, 1000), satz(1300, 10_000, 1300), satz(490, 10_000, 490)];
const gutschrift = (saetze: Satz[]) => saetze.map((s) => ({ ...s, net: -s.net, tax: -s.tax }));
const PROFILE = [
  ["SKR03", "ist"],
  ["SKR04", "soll"],
] as const;

describe.skipIf(!testDatabaseUrl)("Vorsteuer mit mehreren österreichischen Sätzen (Postgres, haben-at#43)", () => {
  // biome-ignore lint/suspicious/noExplicitAny: Die Module der App kommen über einen Pfad, den tsc hier nicht auflöst
  let sql: any, documents: any, mitKontierung: any, cancellation: any, bank: any, vat: any, reports: any, abgleich: any, verprobung: any, core: any;
  // biome-ignore lint/suspicious/noExplicitAny: wie oben
  let land: any, ledger: any, actorModul: any, datenimport: any, kostenstellen: any;
  let lauf = 0;
  let kr: "SKR03" | "SKR04" = "SKR03";
  let vorsteuerKonto = "1570";
  let zwischenkonto = "1548";

  beforeAll(async () => {
    vi.stubEnv("VITE_HABEN_LAND", "AT");
    vi.resetModules();
    sql = await setupTestDb();
    core = await import("@haben/core");
    documents = await import(`${APP}/server/modules/belege/index.ts`);
    cancellation = await import(`${APP}/server/modules/belege/cancellation.ts`);
    ({ mitKontierung } = await import(`${APP}/server/modules/belege/test-kontierung.ts`));
    bank = await import(`${APP}/server/modules/bank/index.ts`);
    vat = await import(`${APP}/server/modules/umsatzsteuer/vat-figures.ts`);
    reports = await import(`${APP}/server/modules/auswertungen/reports.ts`);
    abgleich = await import(`${APP}/server/modules/auswertungen/abgleich.ts`);
    verprobung = await import(`${APP}/server/modules/auswertungen/abgleich-verprobung.ts`);
    ({ land } = await import(`${APP}/lib/land.ts`));
    ledger = await import(`${APP}/server/modules/buchhaltung/ledger.ts`);
    actorModul = await import(`${APP}/server/db/actor.ts`);
    datenimport = await import(`${APP}/server/modules/datenimport/index.ts`);
    kostenstellen = await import(`${APP}/server/modules/kostenstellen/index.ts`);
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    // Kein Landeszustand in spätere Testdateien desselben Workers
    vi.resetModules();
    await sql?.end();
  });

  async function firma(kontenrahmen: "SKR03" | "SKR04", versteuerung: "ist" | "soll", kleinunternehmer = false) {
    kr = kontenrahmen;
    vorsteuerKonto = core.ACCOUNTS[kr].vorsteuer.custom;
    zwischenkonto = core.ACCOUNTS[kr].vorsteuerNochNichtAbziehbar;
    await leeren(sql)`truncate seals, audit_log, write_offs, allocations, bank_transactions, bank_imports, bank_accounts, journal_lines,
      journal_entries, document_cancellations, document_amounts, documents, contacts, cost_centers, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban,
        versteuerung, kontenrahmen, rechtsform, kleinunternehmer, payment_term_days, journal_ab)
      values (1, 'Testfirma', 'Musterstraße 1', '1010', 'Wien', 'rechnung@example.com', '+43 1 1', '198/113/10010',
              'ATU12345675', 'BY', ${IBAN}, ${versteuerung}, ${kontenrahmen}, 'einzelunternehmen',
              ${kleinunternehmer}, 14, 2026)`;
  }

  async function entwurf(amounts: Satz[], abweichend: Record<string, unknown> = {}) {
    lauf++;
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 43, lauf % 256, Math.floor(lauf / 256)]);
    const { id } = await documents.uploadDocument(AKTEUR, { bytes, filename: `beleg-${lauf}.jpg` });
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
    await documents.updateDocument(AKTEUR, id, mitKontierung(felder));
    return id as string;
  }

  async function gebucht(amounts: Satz[], abweichend: Record<string, unknown> = {}) {
    const id = await entwurf(amounts, abweichend);
    await documents.bookDocument(AKTEUR, id);
    return id;
  }

  /**
   * Bucht, wie Haben AT vor haben-at#43 gebucht hat: jeder österreichische Satz als VStAndere. Nur so entstehen
   * Altbuchungen, die heutige Sperre lässt sie nicht mehr zu.
   */
  async function altbestand<T>(buchen: () => Promise<T>): Promise<T> {
    const { inland } = land;
    land.inland = "DE";
    core.meldeVorsteuerSchluessel(() => null);
    try {
      return await buchen();
    } finally {
      land.inland = inland;
      core.meldeVorsteuerSchluessel(land.vorsteuerSchluessel);
    }
  }

  async function umsatz(datum: string, cents: number) {
    lauf++;
    const [jahr, monat, tag] = datum.split("-");
    const de = `${tag}.${monat}.${jahr!.slice(2)}`;
    const zweck = `Umsatz ${lauf}`;
    const csv =
      `"Girokonto";"${IBAN}"\n\n` +
      `"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n` +
      `"${de}";"${de}";"Gebucht";"Papier Huber";"Testfirma";"${zweck}";"Überweisung";"DE02120300000000202051";"${(cents / 100).toFixed(2).replace(".", ",")}";"";"";""\n`;
    await bank.importStatement(AKTEUR, { bytes: new TextEncoder().encode(csv), filename: `${lauf}.csv` }, null);
    return (await sql`select id from bank_transactions where purpose = ${zweck}`)[0].id as string;
  }

  /** Zahlung auf den Beleg; `cents` wie auf dem Konto (Ausgang negativ) */
  async function zahlen(documentId: string, datum: string, cents: number) {
    const transactionId = await umsatz(datum, cents);
    await bank.allocate(AKTEUR, { kind: "document", transactionId, documentId, amount: cents });
    return (await sql`select id from allocations where document_id = ${documentId} and transaction_id = ${transactionId} and reverses_id is null`)[0]
      .id as string;
  }

  async function zahlenMitSkonto(documentId: string, datum: string, cents: number) {
    const transactionId = await umsatz(datum, cents);
    await bank.allocateWithRest(AKTEUR, { transactionId, target: { kind: "document", documentId }, rest: "skontoErhalten" });
  }

  const skonto = (documentId: string, date: string, amount: number) => bank.writeOff(AKTEUR, { kind: "skontoErhalten", documentId, date, amount });

  /** Saldo (Soll minus Haben) je Steuerschlüssel auf einem Konto, ohne ausgeglichene */
  async function saldo(konto: string) {
    const rows = await sql`select tax_code, sum(debit - credit)::int as saldo from journal_lines where account = ${konto}
      group by tax_code having sum(debit - credit) <> 0 order by tax_code`;
    return Object.fromEntries(rows.map((r: { tax_code: string; saldo: number }) => [r.tax_code, r.saldo]));
  }
  const summe = (werte: Record<string, number>) => Object.values(werte).reduce((s, w) => s + w, 0);
  const vorsteuer = () => saldo(vorsteuerKonto);
  const kz66 = async (month: number) => (await vat.computeVatFigures({ year: 2026, month })).kz66 as number;
  /** Kz 66 aller Monate zusammen; je Monat stimmt die Liste der Belege (Nebenbuch) mit der Kennzahl überein */
  async function kz66Gesamt() {
    let gesamt = 0;
    for (let month = 7; month <= 12; month++) {
      const figures = await vat.computeVatFigures({ year: 2026, month });
      expect(
        figures.inputTax.reduce((s: number, z: { tax: number }) => s + z.tax, 0),
        `Nebenbuch ${month}`,
      ).toBe(figures.kz66);
      gesamt += figures.kz66;
    }
    return gesamt;
  }
  const euerVorsteuer = async () => ((await reports.euerForYear(2026)).ausgaben.find((z: { key: string }) => z.key === "vorsteuer")?.amount ?? 0) as number;

  /** Verprobung und Abgleich Journal gegen Nebenbücher ohne Befund */
  async function stimmig(versteuerung: "ist" | "soll") {
    const buchungen = await verprobung.journalBuchungen("2026-01-01", "2027-01-01");
    for (let month = 7; month <= 12; month++) expect(verprobung.verprobungsZeilen({ year: 2026, month }, buchungen, versteuerung)).toEqual([]);
    const { zeilen } = await abgleich.abgleichJahr(2026, HEUTE);
    expect(abgleich.abweichungen(zeilen)).toEqual([]);
  }

  describe("Buchen, Voranmeldung und EÜR", () => {
    it.each([
      ["SKR03", "ist"],
      ["SKR03", "soll"],
      ["SKR04", "ist"],
      ["SKR04", "soll"],
    ] as const)(
      "Testbeleg mit 20 und 10 %: zwei Vorsteuerzeilen, USt laut Beleg (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht([satz(2000, 2906, 582), satz(1000, 291, 29)]);
        const jeSatz = { "VSt:1000": 29, "VSt:2000": 582 };
        // Ist (haben-at#44): bis zur Zahlung auf dem Zwischenkonto, Kz 66 erst im Monat der Zahlung
        const ist = versteuerung === "ist";
        expect(await vorsteuer()).toEqual(ist ? {} : jeSatz);
        expect(await saldo(zwischenkonto)).toEqual(ist ? jeSatz : {});
        expect(await kz66(7)).toBe(ist ? 0 : 611);
        await zahlen(id, "2026-07-10", -3808);
        expect(await vorsteuer()).toEqual(jeSatz);
        expect(await saldo(zwischenkonto)).toEqual({});
        expect(await kz66(7)).toBe(611);
        expect(await euerVorsteuer()).toBe(611);
        expect((await reports.euerForYear(2026)).totalAusgaben).toBe(3808);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "vier Sätze ohne Abzug: 447,90 € Aufwand, keine Vorsteuer (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung, true);
        const id = await gebucht(VIER);
        const [aufwand] = await sql`select sum(debit)::int as soll from journal_lines where tax_code = 'keineVSt'`;
        expect(aufwand.soll).toBe(44_790);
        expect(await vorsteuer()).toEqual({});
        await zahlen(id, "2026-07-10", -44_790);
        expect((await reports.euerForYear(2026)).totalAusgaben).toBe(44_790);
      },
      60_000,
    );

    it.each(PROFILE)(
      "vier Sätze, Skonto 44,79 € mindert die Vorsteuer um 4,79 € je Satz (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht(VIER);
        const voll = { "VSt:1000": 1000, "VSt:1300": 1300, "VSt:2000": 2000, "VSt:490": 490 };
        // Ist (haben-at#44): bis zur Zahlung auf dem Zwischenkonto
        expect(await vorsteuer()).toEqual(versteuerung === "ist" ? {} : voll);
        expect(await saldo(zwischenkonto)).toEqual(versteuerung === "ist" ? voll : {});
        await zahlenMitSkonto(id, "2026-08-10", -40_311);
        expect(await saldo(zwischenkonto)).toEqual({});
        expect(await vorsteuer()).toEqual({ "VSt:1000": 900, "VSt:1300": 1170, "VSt:2000": 1800, "VSt:490": 441 });
        expect(await kz66Gesamt()).toBe(4790 - 479);
        expect(await euerVorsteuer()).toBe(4790 - 479);
        expect((await reports.euerForYear(2026)).totalAusgaben).toBe(40_311);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "zweites Skonto berichtigt nur den Rest, je Satz (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht(VIER);
        await skonto(id, "2026-08-03", -2239);
        await skonto(id, "2026-08-04", -2240);
        const rest = { "VSt:1000": 900, "VSt:1300": 1170, "VSt:2000": 1800, "VSt:490": 441 };
        // Ist (haben-at#44): Das Skonto mindert die geparkte Vorsteuer, abziehbar wird sie erst mit der Zahlung
        expect(await vorsteuer()).toEqual(versteuerung === "ist" ? {} : rest);
        expect(await saldo(zwischenkonto)).toEqual(versteuerung === "ist" ? rest : {});
        await zahlen(id, "2026-08-10", -40_311);
        expect(await vorsteuer()).toEqual(rest);
        expect(await kz66Gesamt()).toBe(4311);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "Gutschrift „erstattet bereits Bezahltes“ mit Teilerstattung ohne Rundungsrest (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const rechnung = await gebucht(VIER);
        await zahlen(rechnung, "2026-07-10", -44_790);
        const id = await gebucht(gutschrift(VIER), { documentDate: "2026-08-10", erstattetBezahltes: true });
        expect(await saldo(zwischenkonto)).toEqual({ "VSt:1000": -1000, "VSt:1300": -1300, "VSt:2000": -2000, "VSt:490": -490 });

        await zahlen(id, "2026-09-10", 22_395);
        // 23,95 € = 10,00 + 5,00 + 6,50 + 2,45
        expect(await kz66(9)).toBe(-2395);
        expect(await vorsteuer()).toEqual({ "VSt:1000": 500, "VSt:1300": 650, "VSt:2000": 1000, "VSt:490": 245 });
        await zahlen(id, "2026-10-10", 22_395);
        expect(await kz66(10)).toBe(-2395);
        expect(await vorsteuer()).toEqual({});
        expect(await saldo(zwischenkonto)).toEqual({});
        await stimmig(versteuerung);
      },
      60_000,
    );

    // Aus der Gemini-Prüfung zu haben-at#44: Am selben Tag hebt die Aufhebung das Skonto vor der Zahlung auf
    it.each(PROFILE)(
      "Skonto aufgehoben und am selben Tag voll bezahlt: volle Vorsteuer, Nebenbuch wie Journal (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht([satz(2000, 10_000, 2000)]);
        await skonto(id, "2026-08-03", -1200);
        const [erhalten] = await sql`select id from write_offs where document_id = ${id} and reverses_id is null`;
        await bank.reverseWriteOff(AKTEUR, erhalten.id, "2026-08-10");
        await zahlen(id, "2026-08-10", -12_000);
        expect(summe(await vorsteuer())).toBe(2000);
        expect(await kz66Gesamt()).toBe(2000);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "Vorsteueranteil, ein Satz mit und einer ohne Abzug (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht([satz(2000, 10_000, 2000, 6000), satz(1000, 10_000, 1000, 0)]);
        // Ist (haben-at#44): bis zur Zahlung auf dem Zwischenkonto
        expect(await vorsteuer()).toEqual(versteuerung === "ist" ? {} : { "VSt:2000": 1200 });
        expect(await saldo(zwischenkonto)).toEqual(versteuerung === "ist" ? { "VSt:2000": 1200 } : {});
        await zahlenMitSkonto(id, "2026-08-10", -20_700);
        expect(await vorsteuer()).toEqual({ "VSt:2000": 1080 });
        expect(await kz66Gesamt()).toBe(1080);
        expect(await euerVorsteuer()).toBe(1080);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "Aufteilung auf Positionen mit KOST1, je Satz und Kostenstelle (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const a = await kostenstellen.createCostCenter(AKTEUR, { dimension: "kost1", code: "KOST_A", name: "A" });
        const b = await kostenstellen.createCostCenter(AKTEUR, { dimension: "kost1", code: "KOST_B", name: "B" });
        const position = (taxRate: number, net: number, kost1Id: string) => ({ category: "buero", taxRate, net, kost1Id });
        // Leistung nach dem Belegdatum: Freigabe und Skonto teilen die KOST1 nach dem Stand des Kontos
        const id = await gebucht([satz(2000, 10_000, 2000), satz(1000, 10_000, 1000)], {
          serviceFrom: "2026-09-15",
          serviceTo: "2026-09-15",
          positions: [position(2000, 6000, a), position(2000, 4000, b), position(1000, 10_000, b)],
        });
        const jeKost1 = async (konto: string) =>
          (
            await sql`select tax_code, kost1, sum(debit - credit)::int as saldo from journal_lines where account = ${konto}
            group by tax_code, kost1 having sum(debit - credit) <> 0 order by tax_code, kost1`
          ).map((r: { tax_code: string; kost1: string; saldo: number }) => `${r.tax_code}|${r.kost1}|${r.saldo}`);
        const voll = ["VSt:1000|KOST_B|1000", "VSt:2000|KOST_A|1200", "VSt:2000|KOST_B|800"];
        // Ist (haben-at#44): bis zur Zahlung auf dem Zwischenkonto, ebenso je Kostenstelle
        expect(await jeKost1(zwischenkonto)).toEqual(versteuerung === "ist" ? voll : []);
        expect(await jeKost1(vorsteuerKonto)).toEqual(versteuerung === "ist" ? [] : voll);
        await zahlenMitSkonto(id, "2026-10-10", -20_700);
        expect(await jeKost1(zwischenkonto)).toEqual([]);
        expect(await jeKost1(vorsteuerKonto)).toEqual(["VSt:1000|KOST_B|900", "VSt:2000|KOST_A|1080", "VSt:2000|KOST_B|720"]);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "Leistung nach dem Belegdatum: Freigabe zur Leistung, Vorkasse und Aufheben (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht([satz(2000, 10_000, 2000), satz(1000, 10_000, 1000)], { serviceFrom: "2026-09-15", serviceTo: "2026-09-15" });
        const voll = { "VSt:1000": 1000, "VSt:2000": 2000 };
        // Ist (haben-at#44): Die Ausführung gibt nichts frei, nur die Zahlung, auch die Vorkasse (§ 12 Abs. 1 Z 1 lit. b UStG 1994)
        const ist = versteuerung === "ist";
        expect(await saldo(zwischenkonto)).toEqual(ist ? voll : {});
        expect([await kz66(7), await kz66(9)]).toEqual([0, ist ? 0 : 3000]);
        const zuordnung = await zahlen(id, "2026-08-03", -11_500);
        expect([await kz66(8), await kz66(9)]).toEqual([1500, ist ? 0 : 1500]);
        await stimmig(versteuerung);
        await bank.reverseAllocation(AKTEUR, zuordnung, "2026-08-20");
        expect(await saldo(zwischenkonto)).toEqual(ist ? voll : {});
        expect(await vorsteuer()).toEqual(ist ? {} : voll);
        expect([await kz66(8), await kz66(9)]).toEqual([0, ist ? 0 : 3000]);
        await stimmig(versteuerung);
      },
      60_000,
    );

    // „Handyrechnung mit Privatanteil“ (haben-at#36)
    it.each(PROFILE)(
      "Handyrechnung: 30 % privat, Zahlung gleicht die Verbindlichkeit aus (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        for (const kleinunternehmer of [false, true]) {
          await firma(kontenrahmen, versteuerung, kleinunternehmer);
          const id = await gebucht([satz(2000, 5000, 1000)], { category: "telefon", privateShare: 30 });
          const k = core.ACCOUNTS[kr];
          const stand = async (konto: string) => summe(await saldo(konto));
          const aufwand = core.EXPENSE_CATEGORIES.telefon[kr];
          expect([await stand(aufwand), await stand(vorsteuerKonto), await stand(k.privatentnahmen), await stand(k.verbindlichkeiten)]).toEqual(
            // Ist (haben-at#44): die 7,00 € Vorsteuer bis zur Zahlung auf dem Zwischenkonto
            kleinunternehmer ? [4200, 0, 1800, -6000] : [3500, versteuerung === "ist" ? 0 : 700, 1800, -6000],
          );
          await zahlen(id, "2026-07-10", -6000);
          expect(await stand(k.verbindlichkeiten)).toBe(0);
          expect([await stand(vorsteuerKonto), await stand(zwischenkonto)]).toEqual([kleinunternehmer ? 0 : 700, 0]);
          expect(await euerVorsteuer()).toBe(kleinunternehmer ? 0 : 700);
        }
        await stimmig(versteuerung);
      },
      90_000,
    );

    // Die EÜR ordnet Journalzeilen auch nach dem Schlüsseltext (VSt:490 nach VSt:2000), die Nebenbücher nach dem Satz
    it("EÜR aus dem Journal gleich dem Zahlungsanteil je Satz: vier Sätze in Teilzahlungen, Ist", async () => {
      await firma("SKR03", "ist");
      // Je Satz derselbe Nettobetrag, damit die Rundungscents zwischen den Sätzen wandern
      const saetze = VIER.map((s) => satz(s.taxRate, 3333, Math.round((3333 * s.taxRate) / 10_000)));
      const id = await gebucht(saetze);
      const taxes = [...saetze].sort((a, b) => b.taxRate - a.taxRate).map((s) => ({ rate: s.taxRate, base: s.net, tax: s.tax }));
      const gross = taxes.reduce((s, t) => s + t.base + t.tax, 0);
      const totals = { net: 4 * 3333, tax: gross - 4 * 3333, gross, taxes };
      let bezahlt = 0;
      for (const [i, betrag] of [1, 2001, 3333, 4999, 17, gross - 10_351].entries()) {
        await zahlen(id, `2026-08-${String(i + 1).padStart(2, "0")}`, -betrag);
        bezahlt += betrag;
        const euer = await reports.euerForYear(2026);
        const zeile = (key: string) => euer.ausgaben.find((z: { key: string }) => z.key === key)?.amount ?? 0;
        const anteile: { base: number; tax: number }[] = core.paidTaxShares(totals, bezahlt);
        expect([zeile("vorsteuer"), zeile("ausgabe:buero")], `nach ${bezahlt} Cent`).toEqual([
          anteile.reduce((s, a) => s + a.tax, 0),
          anteile.reduce((s, a) => s + a.base, 0),
        ]);
      }
      await stimmig("ist");
    }, 60_000);
  });

  describe("Storno", () => {
    const offen = async () =>
      (
        await sql`select account, tax_code, sum(debit - credit)::int as saldo from journal_lines group by account, tax_code
          having sum(debit - credit) <> 0`
      ).length;
    const gegengebucht = async (id: string) =>
      (
        await sql`select distinct l.tax_code from journal_lines l join journal_entries e on e.id = l.entry_id
          where e.source_id = ${id} and e.reverses_id is not null and l.tax_code is not null order by 1`
      ).map((r: { tax_code: string }) => r.tax_code);

    it.each(PROFILE)(
      "bucht einen Beleg mit zwei Sätzen exakt gegen (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht([satz(2000, 2906, 582), satz(1000, 291, 29)]);
        await cancellation.cancelDocument(AKTEUR, id, { reason: "" }, HEUTE);
        expect(await gegengebucht(id)).toEqual(["VSt:1000", "VSt:2000"]);
        expect(await offen()).toBe(0);
        expect(await kz66Gesamt()).toBe(0);
      },
      60_000,
    );

    it.each(PROFILE)(
      "bucht eine Altbuchung mit VStAndere mit VStAndere gegen (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await altbestand(() => gebucht([satz(2000, 10_000, 2000)]));
        expect(await vorsteuer()).toEqual({ VStAndere: 2000 });
        await cancellation.cancelDocument(AKTEUR, id, { reason: "" }, HEUTE);
        expect(await gegengebucht(id)).toEqual(["VStAndere"]);
        expect(await offen()).toBe(0);
      },
      60_000,
    );
  });

  describe("Altbuchung mit VStAndere, danach neue Buchungen", () => {
    it.each(PROFILE)(
      "Vorkasse und Aufheben vor der Leistung: Zwischenkonto null, nichts doppelt (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await altbestand(() => gebucht([satz(2000, 10_000, 2000)], { serviceFrom: "2026-09-15", serviceTo: "2026-09-15" }));
        expect((await sql`select distinct tax_code from journal_lines where account = ${zwischenkonto}`).map((r: { tax_code: string }) => r.tax_code)).toEqual([
          "VStAndere",
        ]);
        const zuordnung = await zahlen(id, "2026-08-03", -6000);
        expect(summe(await saldo(zwischenkonto))).toBe(0);
        expect(summe(await vorsteuer())).toBe(2000);
        expect([await kz66(7), await kz66(8), await kz66(9)]).toEqual([0, 1000, 1000]);
        await stimmig(versteuerung);
        await bank.reverseAllocation(AKTEUR, zuordnung, "2026-08-20");
        expect(summe(await saldo(zwischenkonto))).toBe(0);
        expect([await kz66(8), await kz66(9)]).toEqual([0, 2000]);
        await zahlen(id, "2026-10-01", -12_000);
        expect(await kz66Gesamt()).toBe(2000);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "Skonto vor der Leistung schreibt je Satz vom Zwischenkonto ab (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await altbestand(() => gebucht([satz(2000, 10_000, 2000)], { serviceFrom: "2026-09-15", serviceTo: "2026-09-15" }));
        await zahlenMitSkonto(id, "2026-08-03", -10_800);
        expect(summe(await saldo(zwischenkonto))).toBe(0);
        expect(summe(await vorsteuer())).toBe(1800);
        expect(await kz66Gesamt()).toBe(1800);
        await stimmig(versteuerung);
      },
      60_000,
    );

    it.each(PROFILE)(
      "zweites Skonto nach einem alten rechnet dessen Minderung an (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        for (const anteil of [undefined, 6000]) {
          await firma(kontenrahmen, versteuerung);
          const id = await altbestand(async () => {
            const beleg = await gebucht([satz(2000, 10_000, 2000, anteil)]);
            await skonto(beleg, "2026-08-03", -600);
            return beleg;
          });
          await skonto(id, "2026-08-04", -600);
          await zahlen(id, "2026-08-10", -10_800);
          const erwartet = anteil === undefined ? 1800 : 1080;
          expect(summe(await vorsteuer())).toBe(erwartet);
          expect(await kz66Gesamt()).toBe(erwartet);
          await stimmig(versteuerung);
        }
      },
      90_000,
    );

    it("eine alte Gutschrift „erstattet bereits Bezahltes“ endet nach neuen Erstattungen auf null", async () => {
      await firma("SKR03", "ist");
      const id = await altbestand(async () => {
        const rechnung = await gebucht([satz(2000, 10_000, 2000)]);
        await zahlen(rechnung, "2026-07-10", -12_000);
        const beleg = await gebucht([satz(2000, -10_000, -2000)], { documentDate: "2026-08-10", erstattetBezahltes: true });
        await zahlen(beleg, "2026-09-01", 6000);
        return beleg;
      });
      await zahlen(id, "2026-10-01", 6000);
      expect(summe(await saldo(zwischenkonto))).toBe(0);
      expect(summe(await vorsteuer())).toBe(0);
      await stimmig("ist");
    }, 60_000);
  });

  describe("Folgebuchungen zu Altbelegen mit eigenem Satz (7,8 %) außerhalb der AT-Tabelle", () => {
    // Stand vor haben-at#77: Die Buchungsreife prüfte den eigenen Satz wie in Haben (§ 24-Bestätigung)
    let neuePruefung: unknown;
    // biome-ignore lint/suspicious/noExplicitAny: Die Module der App kommen über einen Pfad, den tsc hier nicht auflöst
    let anbieter: any;
    async function altbestandVor77<T>(buchen: () => Promise<T>): Promise<T> {
      anbieter = (await import(`${APP}/lib/steuersaetze.ts`)).steuersaetze;
      neuePruefung = anbieter.problem;
      anbieter.problem = core.customRateProblem;
      anbieter.bestaetigung = true;
      try {
        return await altbestand(buchen);
      } finally {
        anbieter.problem = neuePruefung;
        anbieter.bestaetigung = false;
      }
    }
    const alt = (extra: Record<string, unknown> = {}) => altbestandVor77(() => gebucht([satz(780, 10_000, 780)], { averageTaxRateApplies: true, ...extra }));
    const spaeter = { serviceFrom: "2026-09-15", serviceTo: "2026-09-15" };

    it("A1 Skonto auf eine Altbuchung 7,8 % wird gebucht", async () => {
      await firma("SKR03", "ist");
      const id = await alt();
      expect(await vorsteuer()).toEqual({ VStAndere: 780 });
      await skonto(id, "2026-08-03", -1078);
      expect(summe(await vorsteuer())).toBe(702);
    }, 60_000);

    it("A2 Zahlung vor der Leistung auf eine Altbuchung 7,8 % wird zugeordnet", async () => {
      await firma("SKR03", "ist");
      const id = await alt(spaeter);
      await zahlen(id, "2026-08-03", -10_780);
      expect([await kz66(8), await kz66(9)]).toEqual([780, 0]);
    }, 60_000);

    // Ist (haben-at#44): Die Ausführung gibt bei Istbesteuerung nichts frei, die Vorsteuer wartet auf die Zahlung
    const LAEUFE = [
      ["soll", 1],
      ["ist", 0],
    ] as const;

    it("A3 Freigabelauf für eine Altbuchung 7,8 % mit Leistung im Folgejahr", async () => {
      for (const [versteuerung, freigaben] of LAEUFE) {
        await firma("SKR03", versteuerung);
        const id = await alt({ serviceFrom: "2027-01-15", serviceTo: "2027-01-15" });
        const umsatzsteuer = await import(`${APP}/server/modules/umsatzsteuer/index.ts`);
        vi.setSystemTime(new Date("2027-01-20T10:00:00Z"));
        const lauf = await umsatzsteuer.runDueFreigaben("2027-01-20").finally(() => vi.useRealTimers());
        expect(lauf, versteuerung).toEqual({ gebucht: freigaben, fehler: [] });
        expect(id).toBeTruthy();
      }
    }, 60_000);

    it("A4 Aufheben einer vor #43 gebuchten Vorauszahlung (7,8 %)", async () => {
      await firma("SKR03", "ist");
      let zuordnung = "";
      await altbestandVor77(async () => {
        const id = await gebucht([satz(780, 10_000, 780)], { averageTaxRateApplies: true, ...spaeter });
        zuordnung = await zahlen(id, "2026-08-03", -5390);
      });
      await bank.reverseAllocation(AKTEUR, zuordnung, "2026-08-20");
      expect(summe(await saldo(zwischenkonto))).toBe(0);
    }, 60_000);

    it("A5 Erstattung zu einer alten Gutschrift „erstattet bereits Bezahltes“ (7,8 %)", async () => {
      await firma("SKR03", "ist");
      const id = await altbestandVor77(async () => {
        const rechnung = await gebucht([satz(780, 10_000, 780)], { averageTaxRateApplies: true });
        await zahlen(rechnung, "2026-07-10", -10_780);
        return await gebucht([satz(780, -10_000, -780)], { documentDate: "2026-08-10", erstattetBezahltes: true, averageTaxRateApplies: true });
      });
      await zahlen(id, "2026-09-01", 10_780);
      expect(summe(await vorsteuer())).toBe(0);
    }, 60_000);

    it("A3k Kontrolle: derselbe Lauf mit 20 %", async () => {
      for (const [versteuerung, freigaben] of LAEUFE) {
        await firma("SKR03", versteuerung);
        await altbestand(() => gebucht([satz(2000, 10_000, 2000)], { serviceFrom: "2027-01-15", serviceTo: "2027-01-15" }));
        const umsatzsteuer = await import(`${APP}/server/modules/umsatzsteuer/index.ts`);
        vi.setSystemTime(new Date("2027-01-20T10:00:00Z"));
        expect(await umsatzsteuer.runDueFreigaben("2027-01-20").finally(() => vi.useRealTimers()), versteuerung).toEqual({ gebucht: freigaben, fehler: [] });
      }
    }, 60_000);

    it("A6 Storno einer Altbuchung 7,8 % geht", async () => {
      await firma("SKR03", "ist");
      const id = await alt();
      await cancellation.cancelDocument(AKTEUR, id, { reason: "" }, HEUTE);
      expect(summe(await vorsteuer())).toBe(0);
    }, 60_000);
  });

  describe("Auswertungen über alte und neue Schlüssel", () => {
    it("die Freigabe bucht nichts, wenn eine neue Zahlung die alte Vorsteuer schon umgebucht hat", async () => {
      await firma("SKR03", "ist");
      const id = await altbestand(() => gebucht([satz(2000, 10_000, 2000)], { serviceFrom: "2027-01-15", serviceTo: "2027-01-15" }));
      await zahlen(id, "2026-08-03", -12_000);
      // Auf dem Zwischenkonto stehen VStAndere und VSt:2000 gegeneinander: derselbe Satz, Saldo null
      expect(await saldo(zwischenkonto)).toEqual({ VStAndere: 2000, "VSt:2000": -2000 });
      const freigaben = await import(`${APP}/server/modules/umsatzsteuer/index.ts`);
      vi.setSystemTime(new Date("2027-01-20T10:00:00Z"));
      expect(await freigaben.runDueFreigaben("2027-01-20").finally(() => vi.useRealTimers())).toEqual({ gebucht: 0, fehler: [] });
    }, 60_000);

    it("eine importierte Ausgabe mit VSt:2000 zählt nicht zum Gesamtumsatz", async () => {
      await firma("SKR03", "ist");
      const zeile = (account: string, debit: number, credit: number, taxCode: string | null) => ({ account, debit, credit, taxCode });
      const paket = {
        version: 2,
        source: "test",
        kontenrahmen: "SKR03",
        entries: [
          {
            kind: "journal",
            externalId: `j-${++lauf}`,
            date: "2026-07-05",
            description: "Büromaterial",
            lines: [zeile("4930", 10_000, 0, "VSt:2000"), zeile("1570", 2000, 0, "VSt:2000"), zeile("1200", 0, 12_000, null)],
          },
        ],
      };
      await expect(datenimport.runExternalImport(AKTEUR, paket, async () => new Uint8Array())).resolves.toMatchObject({ created: 1 });
      const { journalTurnoverItems } = await import(`${APP}/server/modules/auswertungen/gesamtumsatz-journal.ts`);
      const { db } = await import(`${APP}/server/db/index.ts`);
      expect(await journalTurnoverItems(2026, db)).toEqual([]);
    }, 60_000);

    it.each(PROFILE)(
      "die Arbeitszimmer-Aufstellung ordnet beide Sätze ihren Positionen zu (%s, %s)",
      async (kontenrahmen, versteuerung) => {
        await firma(kontenrahmen, versteuerung);
        const id = await gebucht([satz(2000, 10_000, 2000), satz(1000, 5000, 500)], { category: "arbeitszimmer" });
        await zahlen(id, "2026-07-10", -17_500);
        const { arbeitszimmerAufstellungJahr } = await import(`${APP}/server/modules/jahreserklaerung/arbeitszimmer-aufstellung.ts`);
        const aufstellung = await arbeitszimmerAufstellungJahr(2026);
        expect(aufstellung).not.toBeNull();
        expect(aufstellung.hinweise.filter((h: string) => h.includes("Position"))).toEqual([]);
      },
      60_000,
    );
  });

  describe("Neue Zeilen mit VStAndere", () => {
    const buchen = (extra: Record<string, unknown>) =>
      actorModul.withActor(AKTEUR, async (tx: unknown) =>
        ledger.post(tx, await ledger.openBooks(tx), {
          date: "2026-07-05",
          description: "Test",
          sourceType: "manuell",
          sourceId: crypto.randomUUID(),
          lines: [
            { account: "1570", debit: 100, credit: 0, taxCode: "VStAndere" },
            { account: "1200", debit: 0, credit: 100, taxCode: null },
          ],
          ...extra,
        }),
      ) as Promise<string>;

    it("lehnt das Hauptbuch bei neuen Belegbuchungen ab, nicht bei Gegenbuchung, Import und Folgebuchung", async () => {
      await firma("SKR03", "ist");
      await expect(buchen({ sourceType: "document" })).rejects.toThrow(/VStAndere/);
      const id = await buchen({ sourceType: "import" });
      await expect(buchen({ sourceType: "document", reversesId: id })).resolves.toBeTruthy();
      await expect(buchen({ sourceType: "freigabe" })).resolves.toBeTruthy();
      await expect(buchen({ sourceType: "ausbuchung" })).resolves.toBeTruthy();
    });

    const paket = (taxCode: string) => ({
      version: 2,
      source: "test",
      kontenrahmen: "SKR03",
      entries: [
        {
          kind: "journal",
          externalId: `j-${++lauf}`,
          date: "2026-07-05",
          description: "Übernommen",
          lines: [
            { account: "1570", debit: 100, credit: 0, taxCode },
            { account: "1200", debit: 0, credit: 100 },
          ],
        },
      ],
    });

    it("der Datenimport nimmt Schlüssel der Satztabelle und VStAndere, andere nicht", async () => {
      await firma("SKR03", "ist");
      for (const code of ["VSt:2000", "VSt:490", "VStAndere"]) {
        await expect(datenimport.runExternalImport(AKTEUR, paket(code), async () => new Uint8Array())).resolves.toMatchObject({ created: 1 });
      }
      for (const code of ["VSt:1900", "VSt:9999", "VSt:02000", "VSt:abc"]) expect(datenimport.externalImportSchema.safeParse(paket(code)).success).toBe(false);
      expect(await vorsteuer()).toEqual({ "VSt:2000": 100, "VSt:490": 100, VStAndere: 100 });
    });
  });
});
