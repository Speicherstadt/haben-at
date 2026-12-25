import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateXML } from "xmllint-wasm";
import { U30_KENNZAHLEN, type U30Betraege, type U30Kennzahl } from "./kennzahlen.ts";
import type { U30 } from "./u30.ts";
import { schreibeU30, type U30Paket, u30Xml } from "./xml.ts";

const datei = (name: string) => readFileSync(new URL(`../test-fixtures/BMF_ERKLAERUNGS_UEBERMITTLUNG_${name}`, import.meta.url), "latin1");
const XSD_2022 = datei("U30_01_2022.xsd");
const XSD_2026 = datei("U30_07_2026.xsd");

async function schemaFehler(xml: string, xsd: string): Promise<string[]> {
  const ergebnis = await validateXML({ xml: { fileName: "u30.xml", contents: xml }, schema: { fileName: "u30.xsd", contents: xsd } });
  return ergebnis.errors.map(({ message }) => message);
}

const paket: U30Paket = { identifikationsbegriff: "123456789", paketNr: 1, satzNr: 1, erstellt: { datum: "2026-12-25", uhrzeit: "10:15:00" } };
const u30: U30 = {
  zeitraum: { jahr: 2026, art: "monat", monat: 7 },
  fastnr: "123456789",
  betraege: { "000": 1_000_000, "022": 800_000, "124": 200_000, "060": 50_000 },
  kundeninfo: "UVA-2026-07",
};

function xmlVon(voranmeldung: U30): string {
  const ergebnis = u30Xml(voranmeldung, paket);
  if (ergebnis.art !== "ok") throw new Error(JSON.stringify(ergebnis.fehler));
  return ergebnis.xml;
}

describe("XML der U30", () => {
  it("schreibt Umsätze und Vorsteuer in Euro mit zwei Stellen", async () => {
    const xml = xmlVon(u30);
    expect(xml).toContain(
      '<LIEFERUNGEN_LEISTUNGEN_EIGENVERBRAUCH><KZ000 type="kz">10000.00</KZ000><VERSTEUERT><KZ022 type="kz">8000.00</KZ022><KZ124 type="kz">2000.00</KZ124></VERSTEUERT></LIEFERUNGEN_LEISTUNGEN_EIGENVERBRAUCH><VORSTEUER><KZ060 type="kz">500.00</KZ060></VORSTEUER>',
    );
    expect(await schemaFehler(xml, XSD_2026)).toEqual([]);
  });

  it("nennt beim Quartal den ersten und letzten Monat", async () => {
    const xml = xmlVon({ ...u30, zeitraum: { jahr: 2026, art: "quartal", quartal: 3 } });
    expect(xml).toContain('<ZRVON type="jahrmonat">2026-07</ZRVON><ZRBIS type="jahrmonat">2026-09</ZRBIS>');
    expect(await schemaFehler(xml, XSD_2026)).toEqual([]);
  });

  it("passt für ältere Zeiträume zur XSD ab 01/2022", async () => {
    const xml = xmlVon({ ...u30, zeitraum: { jahr: 2026, art: "monat", monat: 6 }, betraege: { "000": 100, "022": 100 } });
    expect(await schemaFehler(xml, XSD_2022)).toEqual([]);
    expect(await schemaFehler(xmlVon(u30), XSD_2022)).not.toEqual([]);
  });

  it("lässt Kennzahlen mit 0 weg, außer KZ 000 und 070, und leere Blöcke ganz", async () => {
    const nullen = Object.fromEntries(Object.keys(U30_KENNZAHLEN).map((kennzahl) => [kennzahl, 0])) as U30Betraege;
    const xml = xmlVon({ ...u30, betraege: nullen });
    expect(xml.match(/<KZ\d+/g)).toEqual(["<KZ000", "<KZ070"]);
    expect(xml).not.toMatch(/STEUERFREI|VERSTEUERT|VORSTEUER/);
    expect(await schemaFehler(xml, XSD_2026)).toEqual([]);
  });

  it("schreibt Cent, Vorzeichen und den größten Betrag genau", async () => {
    const xml = xmlVon({ ...u30, betraege: { "000": 0, "060": 999_999_999_999_999, "063": -5, "067": -12_345, "090": 7 } });
    expect(xml).toContain(
      '<KZ060 type="kz">9999999999999.99</KZ060><KZ063 type="kz">-0.05</KZ063><KZ067 type="kz">-123.45</KZ067><KZ090 type="kz">0.07</KZ090>',
    );
    expect(await schemaFehler(xml, XSD_2026)).toEqual([]);
  });

  it("schreibt Umlaute und Sonderzeichen als Zeichenreferenz, unabhängig vom Zeichensatz", async () => {
    const xml = xmlVon({ ...u30, kundeninfo: "Büro & <Söhne> €😀" });
    expect(xml).toContain("<KUNDENINFO>B&#252;ro &#38; &#60;S&#246;hne&#62; &#8364;&#128512;</KUNDENINFO>");
    expect(xml).toMatch(/^[\x20-\x7E]+$/);
    expect(await schemaFehler(xml, XSD_2026)).toEqual([]);
  });

  it("trennt Übermittler und Pflichtigen, Paket- und Satznummer", () => {
    const ergebnis = u30Xml(u30, { ...paket, identifikationsbegriff: "234567890", paketNr: 17, satzNr: 42 });
    const xml = ergebnis.art === "ok" ? ergebnis.xml : "";
    expect(xml).toContain("<IDENTIFIKATIONSBEGRIFF>234567890</IDENTIFIKATIONSBEGRIFF><PAKET_NR>17</PAKET_NR>");
    expect(xml).toContain("<SATZNR>42</SATZNR>");
    expect(xml).toContain("<FASTNR>123456789</FASTNR>");
  });

  it("schreibt ARE und REPO je für sich", () => {
    const betraege = { "000": 0 };
    expect(xmlVon({ ...u30, betraege, are: true })).toContain("<VORSTEUER><ARE>J</ARE></VORSTEUER>");
    expect(xmlVon({ ...u30, betraege, repo: true })).toContain("<VORSTEUER><REPO>J</REPO></VORSTEUER>");
  });

  it("gibt bei verletzten Regeln kein XML heraus", () => {
    expect(u30Xml({ ...u30, betraege: {} }, paket)).toMatchObject({ art: "fehler", fehler: [{ regel: "umsatz-fehlt" }] });
    const amLetztenTag = { ...paket, erstellt: { datum: "2026-07-31", uhrzeit: "23:59:59" } };
    expect(u30Xml(u30, amLetztenTag)).toMatchObject({ art: "fehler", fehler: [{ regel: "zeitraum-laufend" }] });
  });

  it.each<[string, Partial<U30Paket>]>([
    ["Steuernummer des Übermittlers", { identifikationsbegriff: "12345678" }],
    ["Paketnummer 0", { paketNr: 0 }],
    ["Satznummer mit 10 Stellen", { satzNr: 1_000_000_000 }],
    ["Datum, das es nicht gibt", { erstellt: { datum: "2026-11-31", uhrzeit: "10:15:00" } }],
    ["Uhrzeit, die es nicht gibt", { erstellt: { datum: "2026-12-25", uhrzeit: "24:00:00" } }],
  ])("lehnt ab: %s", (_, anders) => {
    expect(u30Xml(u30, { ...paket, ...anders })).toMatchObject({ art: "fehler", fehler: [{ regel: "paket" }] });
  });
});

describe("Beispiel des BMF", () => {
  // Das Beispiel trägt Platzhalter statt Datum und Anzahl; seine Beträge verletzen die Prüfregeln, deshalb schreibeU30
  const beispiel = datei("U30_07_2026.xml")
    .replace(/<!--.*?-->/gs, "")
    .replace(/\r?\n\t*/g, "")
    .replace("JJJJ-MM-TT", "2026-08-10")
    .replace("HH:MM:SS", "10:15:00")
    .replaceAll("JJJJ-MM", "2026-07")
    .replace("<ANZAHL_ERKLAERUNGEN>9999<", "<ANZAHL_ERKLAERUNGEN>1<");
  const feld = (name: string) => beispiel.match(new RegExp(`<${name}[^>]*>([^<]*)<`))![1]!;
  const betraege: U30Betraege = Object.fromEntries(
    Array.from(beispiel.matchAll(/<KZ(\d{3}) type="kz">([^<]*)</g), ([, kennzahl, betrag]) => [kennzahl, Number(betrag!.replace(".", ""))]),
  );

  it("enthält genau die Kennzahlen des Pakets", () => {
    expect(Object.keys(betraege).sort()).toEqual((Object.keys(U30_KENNZAHLEN) as U30Kennzahl[]).sort());
  });

  it("wird gelesen und gleich wieder geschrieben", async () => {
    const gelesen: U30 = {
      zeitraum: { jahr: 2026, art: "monat", monat: 7 },
      fastnr: feld("FASTNR"),
      betraege,
      vst: feld("VST"),
      are: feld("ARE") === "J",
      repo: feld("REPO") === "J",
      kundeninfo: feld("KUNDENINFO"),
    };
    const geschrieben = schreibeU30(gelesen, {
      identifikationsbegriff: feld("IDENTIFIKATIONSBEGRIFF"),
      paketNr: Number(feld("PAKET_NR")),
      satzNr: Number(feld("SATZNR")),
      erstellt: { datum: feld("DATUM_ERSTELLUNG"), uhrzeit: feld("UHRZEIT_ERSTELLUNG") },
    });
    expect(geschrieben).toBe(beispiel);
    expect(await schemaFehler(geschrieben, XSD_2026)).toEqual([]);
  });
});
