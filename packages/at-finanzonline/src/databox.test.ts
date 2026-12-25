import { describe, expect, it } from "vitest";
import { databox, databoxEintrag, zeitfenster, zeitpunkt } from "./databox.ts";
import { fakeFinanzOnline } from "./fake-client.ts";
import { feldnamen, JETZT, requestFelder, verbindung, zugang } from "./test-fon.ts";

const ID = "FAKE000000000001";
const TAG = 86_400_000;
const tageZurueck = (tage: number) => new Date(JETZT.getTime() - tage * TAG);

const eintragXml = (applkey: string, mitBetreff = true) =>
  `<ns2:result><ns2:stnr>000000000</ns2:stnr><ns2:name>Muster</ns2:name><ns2:anbringen>${mitBetreff ? "VAT" : ""}</ns2:anbringen><ns2:zrvon>2026-11</ns2:zrvon><ns2:zrbis>2026-11</ns2:zrbis><ns2:datbesch>2026-12-10</ns2:datbesch><ns2:erltyp>P</ns2:erltyp><ns2:fileart>XML</ns2:fileart><ns2:ts_zust>2026-12-10T08:00:00.066+01:00</ns2:ts_zust><ns2:applkey>${applkey}</ns2:applkey><ns2:filebez>Protokoll</ns2:filebez><ns2:status/>${mitBetreff ? "<ns2:betreff>Übermittlungsprotokoll</ns2:betreff>" : ""}</ns2:result>`;
const listeXml = (...eintraege: string[]) =>
  `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:getDataboxResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/databox"><ns2:rc>0</ns2:rc>${eintraege.join("")}</ns2:getDataboxResponse></S:Body></S:Envelope>`;
const eintragAntwort = (result: string) =>
  `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:getDataboxEntryResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/databox"><ns2:rc>0</ns2:rc><ns2:result>${result}</ns2:result></ns2:getDataboxEntryResponse></S:Body></S:Envelope>`;

describe("Zeitfenster der DataBox (haben-at#17)", () => {
  it("ohne Zeitraum nur ungelesene Inhalte, in einem Aufruf", () => {
    expect(zeitfenster({}, JETZT)).toEqual({ art: "ungelesen" });
  });

  it("lehnt einen halben, umgedrehten oder ungültigen Zeitraum ab", () => {
    expect(zeitfenster({ von: tageZurueck(3) }, JETZT)).toMatchObject({ art: "fehler" });
    expect(zeitfenster({ bis: JETZT }, JETZT)).toMatchObject({ art: "fehler" });
    expect(zeitfenster({ von: JETZT, bis: tageZurueck(1) }, JETZT)).toMatchObject({ art: "fehler" });
    expect(zeitfenster({ von: new Date("x"), bis: JETZT }, JETZT)).toMatchObject({ art: "fehler" });
  });

  it("höchstens 31 Tage zurück, sonst Fehler statt still gekürzt", () => {
    const PUFFER = 65 * 60_000;
    expect(zeitfenster({ von: new Date(tageZurueck(31).getTime() + PUFFER), bis: tageZurueck(30) }, JETZT)).toMatchObject({ art: "abschnitte" });
    expect(zeitfenster({ von: new Date(tageZurueck(31).getTime() - 1000), bis: JETZT }, JETZT)).toMatchObject({ art: "fehler" });
  });

  it("lässt an der 31-Tage-Grenze 1 Stunde und 5 Minuten Puffer: Uhr von FinanzOnline, 31 Tage auf der Uhr über die Zeitumstellung", () => {
    // Gesendet wird ohne Millisekunden, und bis der Request ankommt, ist die Uhr des Servers weiter
    expect(zeitfenster({ von: tageZurueck(31), bis: tageZurueck(30) }, JETZT)).toMatchObject({ art: "fehler" });
    expect(zeitfenster({ von: new Date(tageZurueck(31).getTime() + 4 * 60_000), bis: tageZurueck(30) }, JETZT)).toMatchObject({ art: "fehler" });
    expect(zeitfenster({ von: new Date(tageZurueck(31).getTime() + 30 * 60_000), bis: tageZurueck(30) }, JETZT)).toMatchObject({ art: "fehler" });
  });

  it("teilt 31 Tage in lückenlose Abschnitte unter 7 Tagen", () => {
    const von = new Date(tageZurueck(31).getTime() + 65 * 60_000);
    const fenster = zeitfenster({ von, bis: JETZT }, JETZT);
    const abschnitte = fenster.art === "abschnitte" ? fenster.abschnitte : [];
    expect(abschnitte).toHaveLength(5);
    expect(abschnitte[0]?.von).toEqual(von);
    expect(abschnitte.at(-1)?.bis).toEqual(JETZT);
    abschnitte.forEach((a, i) => {
      expect(a.bis.getTime() - a.von.getTime()).toBeLessThanOrEqual(7 * TAG);
      if (i > 0) expect(a.von).toEqual(abschnitte[i - 1]?.bis);
    });
    expect(zeitfenster({ von: tageZurueck(5), bis: tageZurueck(5) }, JETZT)).toMatchObject({ art: "abschnitte", abschnitte: [{}] });
  });

  it("schreibt Zeitpunkte als österreichische Uhrzeit ohne Zone, im Winter und im Sommer", () => {
    expect(zeitpunkt(new Date("2026-12-01T10:00:00Z"))).toBe("2026-12-01T11:00:00");
    expect(zeitpunkt(new Date("2026-07-01T10:00:00Z"))).toBe("2026-07-01T12:00:00");
    expect(zeitpunkt(new Date("2026-12-31T23:30:05Z"))).toBe("2027-01-01T00:30:05");
  });
});

describe("DataBox-Download-Webservice (haben-at#17)", () => {
  it("fragt ungelesene Inhalte ohne Zeitraum ab, erltyp als leeres Pflichtfeld der XSD", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { getDatabox: { http: 200, body: listeXml() } } });
    expect(await databox(v, zugang(), ID, {}, JETZT)).toEqual({ art: "ok", daten: [] });
    const body = server.aufrufe[0]?.body ?? "";
    expect(server.aufrufe[0]?.soapAction).toBe('"getDatabox"');
    expect(feldnamen(body)).toEqual(["tid", "benid", "id", "erltyp"]);
    expect(body).toContain("<fon:erltyp></fon:erltyp>");
    expect(body).not.toContain("ts_zust");
  });

  it("liest einen einzelnen Eintrag als Liste, betreff fehlt bei einem Eintrag ohne Anbringen", async () => {
    const { verbindung: v } = verbindung({
      antworten: {
        getDatabox: [
          { http: 200, body: listeXml(eintragXml("K1")) },
          { http: 200, body: listeXml(eintragXml("K2", false)) },
        ],
      },
    });
    expect(await databox(v, zugang(), ID, { erltyp: "P" }, JETZT)).toEqual({
      art: "ok",
      daten: [
        {
          stnr: "000000000",
          name: "Muster",
          anbringen: "VAT",
          zrvon: "2026-11",
          zrbis: "2026-11",
          datbesch: "2026-12-10",
          erltyp: "P",
          fileart: "XML",
          ts_zust: "2026-12-10T08:00:00.066+01:00",
          applkey: "K1",
          filebez: "Protokoll",
          status: "",
          betreff: "Übermittlungsprotokoll",
        },
      ],
    });
    const ohne = await databox(v, zugang(), ID, {}, JETZT);
    expect(ohne.art === "ok" && ohne.daten[0]).toMatchObject({ anbringen: "", betreff: null });
  });

  it("fragt einen langen Zeitraum in Abschnitten ab und liefert doppelte Einträge einmal", async () => {
    const { verbindung: v, server } = verbindung({
      antworten: {
        getDatabox: [
          { http: 200, body: listeXml(eintragXml("K1")) },
          { http: 200, body: listeXml(eintragXml("K1"), eintragXml("K2")) },
        ],
      },
    });
    const ergebnis = await databox(v, zugang(), ID, { erltyp: "P", von: tageZurueck(10), bis: JETZT }, JETZT);

    expect(ergebnis.art === "ok" && ergebnis.daten.map((e) => e.applkey)).toEqual(["K1", "K2"]);
    expect(server.aufrufe).toHaveLength(2);
    const [erster, zweiter] = server.aufrufe.map((a) => requestFelder(a.body));
    expect(erster).toMatchObject({ erltyp: "P", ts_zust_von: "2026-12-04T12:00:00", ts_zust_bis: "2026-12-11T11:00:00" });
    expect(zweiter).toMatchObject({ ts_zust_von: "2026-12-11T11:00:00", ts_zust_bis: "2026-12-14T12:00:00" });
    expect(feldnamen(server.aufrufe[0]?.body ?? "")).toEqual(["tid", "benid", "id", "erltyp", "ts_zust_von", "ts_zust_bis"]);
  });

  it("bricht bei einem Fehler im ersten Abschnitt ab", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { getDatabox: { rc: -2, msg: "Wartung" } } });
    expect(await databox(v, zugang(), ID, { von: tageZurueck(20), bis: JETZT }, JETZT)).toEqual({ art: "wartung", msg: "Wartung" });
    expect(server.aufrufe).toHaveLength(1);
  });

  it("schickt nichts, wenn der Zeitraum schon vorher nicht passt", async () => {
    const { verbindung: v, server } = verbindung();
    expect(await databox(v, zugang(), ID, { von: tageZurueck(40), bis: tageZurueck(35) }, JETZT)).toMatchObject({
      art: "technisch",
      text: expect.stringContaining("31 Tage"),
    });
    expect(await databox(v, zugang(), ID, { von: tageZurueck(4) }, JETZT)).toMatchObject({
      art: "technisch",
      text: expect.stringContaining("nichts gesendet"),
    });
    expect(server.aufrufe).toHaveLength(0);
  });

  it.each([
    [-1, "fachlich"],
    [-2, "wartung"],
    [-3, "technisch"],
    [-4, "fachlich"],
    [-5, "fachlich"],
    [-6, "fachlich"],
  ])("Liste mit rc %i", async (rc, art) => {
    const { verbindung: v } = verbindung({ antworten: { getDatabox: { rc, msg: "m" } } });
    expect(await databox(v, zugang(), ID, {}, JETZT)).toMatchObject({ art });
  });

  it("holt ein Dokument mit applkey und dekodiert Base64", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { getDataboxEntry: { http: 200, body: eintragAntwort(btoa("<PROTOKOLL/>")) } } });
    const ergebnis = await databoxEintrag(v, zugang(), ID, "K1");
    expect(ergebnis.art === "ok" && new TextDecoder().decode(ergebnis.daten)).toBe("<PROTOKOLL/>");
    expect(server.aufrufe[0]?.soapAction).toBe('"getDataboxEntry"');
    expect(feldnamen(server.aufrufe[0]?.body ?? "")).toEqual(["tid", "benid", "id", "applkey"]);
  });

  it("ungültiges Base64, fehlendes, leeres, doppeltes oder verschachteltes Ergebnis ist technisch", async () => {
    const ohne = eintragAntwort("").replace("<ns2:result></ns2:result>", "");
    const { verbindung: v } = verbindung({
      antworten: {
        getDataboxEntry: [
          { http: 200, body: eintragAntwort("%%%") },
          { http: 200, body: ohne },
          { http: 200, body: eintragAntwort("") },
          { http: 200, body: eintragAntwort(`${btoa("a")}</ns2:result><ns2:result>${btoa("b")}`) },
          { http: 200, body: eintragAntwort(`<ns2:teil>${btoa("a")}</ns2:teil>`) },
        ],
      },
    });
    for (const _ of [1, 2, 3, 4, 5]) expect(await databoxEintrag(v, zugang(), ID, "K1")).toMatchObject({ art: "technisch" });
  });

  it.each([
    [-1, "fachlich"],
    [-2, "wartung"],
    [-3, "technisch"],
  ])("Dokument mit rc %i", async (rc, art) => {
    const { verbindung: v } = verbindung({ antworten: { getDataboxEntry: { rc, msg: "m" } } });
    expect(await databoxEintrag(v, zugang(), ID, "K1")).toMatchObject({ art });
  });

  it("Herbst: eine Stunde, die es zweimal gibt, wird als ganze Stunde abgefragt statt umgedreht", async () => {
    // 25.10.2026: 03:00 Sommerzeit wird 02:00 Winterzeit; 00:50Z ist 02:50 (erstes Mal), 01:10Z ist 02:10 (zweites Mal)
    const jetzt = new Date("2026-10-26T12:00:00Z");
    const { verbindung: v, server } = verbindung({ jetzt: () => jetzt, antworten: { getDatabox: { http: 200, body: listeXml() } } });
    await databox(v, zugang(), ID, { von: new Date("2026-10-25T00:50:00Z"), bis: new Date("2026-10-25T01:10:00Z") }, jetzt);
    expect(requestFelder(server.aufrufe[0]?.body ?? "")).toMatchObject({ ts_zust_von: "2026-10-25T02:00:00", ts_zust_bis: "2026-10-25T02:59:59" });
  });

  it("ein Ende in der Zukunft gilt als jetzt, statt tausende Abschnitte abzufragen", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { getDatabox: { http: 200, body: listeXml() } } });
    await databox(v, zugang(), ID, { von: tageZurueck(2), bis: new Date(JETZT.getTime() + 10_000 * TAG) }, JETZT);
    expect(server.aufrufe).toHaveLength(1);
    expect(requestFelder(server.aufrufe[0]?.body ?? "").ts_zust_bis).toBe("2026-12-14T12:00:00");
  });

  it("Herbst: findet eine Zustellung im zweiten Durchlauf der doppelten Stunde, auch wenn der Zeitraum davor beginnt", async () => {
    // 00:05Z ist 02:05 im ersten, 01:05Z 02:05 im zweiten Durchlauf; gesucht wird 00:10Z bis 01:50Z (02:10 bis 02:50)
    let uhr = new Date("2026-10-25T00:05:00Z");
    const client = fakeFinanzOnline({ jetzt: () => uhr });
    const uva = "<ERKLAERUNGS_UEBERMITTLUNG/>";
    await client.mitSession(zugang(), (s) => s.upload("U30", "T", uva));
    uhr = new Date("2026-10-25T01:05:00Z");
    await client.mitSession(zugang(), (s) => s.upload("U30", "T", uva));
    uhr = new Date("2026-10-26T12:00:00Z");
    const ergebnis = await client.mitSession(zugang(), (s) => s.databox({ von: new Date("2026-10-25T00:10:00Z"), bis: new Date("2026-10-25T01:50:00Z") }));
    expect(ergebnis.art === "ok" && ergebnis.daten.map((e) => e.applkey)).toContain("fake00000002");
  });

  it("eine ungültige Uhr ist ein technischer Fehler statt einer leeren Liste", async () => {
    const { verbindung: v, server } = verbindung();
    expect(await databox(v, zugang(), ID, { von: tageZurueck(2), bis: tageZurueck(1) }, new Date("x"))).toMatchObject({ art: "technisch" });
    expect(server.aufrufe).toHaveLength(0);
  });

  it("Grenze des Puffers: 64 Minuten nach der 31-Tage-Grenze nicht gesendet, 66 Minuten abgefragt", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { getDatabox: { http: 200, body: listeXml() } } });
    const minuten = (m: number) => new Date(tageZurueck(31).getTime() + m * 60_000);
    expect(await databox(v, zugang(), ID, { von: minuten(64), bis: tageZurueck(30) }, JETZT)).toMatchObject({ art: "technisch", zustellung: "nicht_gesendet" });
    expect(server.aufrufe).toHaveLength(0);
    expect(await databox(v, zugang(), ID, { von: minuten(66), bis: tageZurueck(30) }, JETZT)).toEqual({ art: "ok", daten: [] });
    expect(server.aufrufe).toHaveLength(1);
  });
});
