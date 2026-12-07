import { describe, expect, it } from "vitest";
import { leseAntwort } from "./antwort.ts";
import { gisaClient, istGisaZahl } from "./client.ts";
import { GISA_URL } from "./soap.ts";
import { fakeFetch, fixture } from "./test-gisa.ts";

const APIKEY = "00000000-0000-0000-0000-000000000000";

describe("GISA-Client (haben-at#2)", () => {
  it("fragt die Details per SOAP an: Apikey zuerst, GISA-Zahl, SOAPAction aus der WSDL", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("gewerbe-firma.xml") });
    const antwort = await gisaClient({ apikey: APIKEY, fetch }).gewerbe("0012345678");

    expect(antwort.art).toBe("ok");
    const [aufruf] = aufrufe;
    expect(aufruf?.url).toBe(GISA_URL);
    expect(aufruf?.init.method).toBe("POST");
    expect(aufruf?.init.headers).toMatchObject({ SOAPAction: '"http://gisa.wien.gv.at/public_svc/V2/IGisaPublic/GetGewerbeV2"' });
    expect(String(aufruf?.init.body)).toContain(`<v2:GetGewerbeV2><v2:input><Apikey>${APIKEY}</Apikey><GISAZahl>0012345678</GISAZahl></v2:input>`);
  });

  it("liest den aktuellen Stand eines Gewerbes, ohne Historie und ohne Geburtsdatum", async () => {
    const { fetch } = fakeFetch({ body: fixture("gewerbe-firma.xml") });
    const antwort = await gisaClient({ apikey: APIKEY, fetch }).gewerbe("0012345678");

    expect(antwort.art === "ok" && antwort.daten).toEqual({
      gisaZahl: "0012345678",
      // die Berechtigung aus der Historie zählt nicht
      berechtigung: { gewerbeschluessel: "500001", wortlaut: "Handelsgewerbe mit Ausnahme der reglementierten Handelsgewerbe", ruhend: false, endigung: null },
      inhaber: [{ art: "juristisch", firmenname: "Beispiel Handels GmbH", firmenbuchnummer: "123456a" }],
      standort: { plz: "1010", ort: "Wien", strasse: "Musterstraße", hausnummer: "5" },
    });
    const ruhend = leseAntwort(fixture("gewerbe-ruhend.xml"));
    expect(ruhend.art === "gewerbe" && ruhend.gewerbe.inhaber).toEqual([{ art: "natuerlich", familienname: "Musterfrau", vorname: "Erika" }]);
    expect(JSON.stringify(ruhend)).not.toContain("1980-01-01");
  });

  it("sucht Firmen und Personen mit den Feldern in der Reihenfolge der WSDL, ohne Phonetik und beendete Gewerbe", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("treffer.xml") }, { body: fixture("treffer-leer.xml") });
    const client = gisaClient({ apikey: APIKEY, fetch });

    const firma = await client.sucheFirma({ name: "Beispiel*" });
    expect(firma.art === "ok" && firma.daten.map((g) => g.gisaZahl)).toEqual(["0012345678", "23456789"]);
    expect(String(aufrufe[0]?.init.body)).toContain(
      `<Apikey>${APIKEY}</Apikey><Name>Beispiel*</Name><SearchAuslVermittler>false</SearchAuslVermittler><SearchHistorisch>false</SearchHistorisch><SearchPhonetisch>false</SearchPhonetisch></v2:input>`,
    );

    const person = await client.suchePerson({ familienname: "Musterfrau", vorname: "Erika" });
    expect(person.art === "ok" && person.daten).toEqual([]);
    expect(String(aufrufe[1]?.init.body)).toContain(
      `<Apikey>${APIKEY}</Apikey><Familienname>Musterfrau</Familienname><SearchAuslVermittler>false</SearchAuslVermittler><SearchHistorisch>false</SearchHistorisch><SearchPhonetisch>false</SearchPhonetisch><Vorname>Erika</Vorname>`,
    );
  });

  it("ohne Treffer fehlt die GewerbeListe ganz: leere Trefferliste, auch neben einer Warnung", async () => {
    // WSDL: Returncode und GewerbeListe mit EmitDefaultValue="false", bei OK und ohne Liste bleibt das Ergebnis leer
    const umschlag = (inhalt: string) =>
      `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><SearchPersonNatResponse xmlns="http://gisa.wien.gv.at/public_svc/V2">${inhalt}</SearchPersonNatResponse></s:Body></s:Envelope>`;
    const leer = umschlag('<SearchPersonNatResult xmlns:i="http://www.w3.org/2001/XMLSchema-instance"/>');
    const nurWarnung = umschlag(
      '<SearchPersonNatResult xmlns:i="http://www.w3.org/2001/XMLSchema-instance"><MeldungListe xmlns=""><Meldung><Code>900</Code><Beschreibung>Hinweis</Beschreibung><Meldungsart>Warning</Meldungsart></Meldung></MeldungListe></SearchPersonNatResult>',
    );
    const { fetch } = fakeFetch({ body: leer }, { body: nurWarnung });
    const client = gisaClient({ apikey: APIKEY, fetch });
    expect(await client.suchePerson({ familienname: "Niemand" })).toMatchObject({ art: "ok", daten: [] });
    expect(await client.suchePerson({ familienname: "Niemand" })).toMatchObject({ art: "ok", daten: [] });
  });

  it("ein nil-Ergebnis ist keine leere Trefferliste, sondern eine unlesbare Antwort", async () => {
    // WSDL: SearchPersonNatResult nillable="true"; nur ein vorhandenes, leeres Ergebnis heißt „keine Treffer“
    const nil = (wert: string) =>
      `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><SearchPersonNatResponse xmlns="http://gisa.wien.gv.at/public_svc/V2"><SearchPersonNatResult i:nil="${wert}" xmlns:i="http://www.w3.org/2001/XMLSchema-instance"/></SearchPersonNatResponse></s:Body></s:Envelope>`;
    const { fetch } = fakeFetch({ body: nil("true") }, { body: nil("1") });
    const client = gisaClient({ apikey: APIKEY, fetch });
    expect(await client.suchePerson({ familienname: "Niemand" })).toMatchObject({ art: "fehler" });
    expect(await client.suchePerson({ familienname: "Niemand" })).toMatchObject({ art: "fehler" });
  });

  it("maskiert Sonderzeichen im Namen", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("treffer-leer.xml") });
    await gisaClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "Müller & Söhne <OG>" });
    expect(String(aufrufe[0]?.init.body)).toContain("<Name>Müller &amp; Söhne &lt;OG&gt;</Name>");
  });

  it("gibt Meldungen von GISA mit Code und Rohantwort zurück", async () => {
    const { fetch } = fakeFetch({ body: fixture("meldung-300.xml") });
    const antwort = await gisaClient({ apikey: APIKEY, fetch }).gewerbe("12345678");
    expect(antwort).toMatchObject({ art: "meldung", meldung: { code: 300, text: "API-Key nicht gefunden oder abgelaufen" } });
    expect(antwort.art === "meldung" && antwort.roh).toContain("<Code>300</Code>");
  });

  it("eine Warnung neben den Daten ist kein Fehler (Meldungsart Fehler, Warning, Info laut WSDL)", async () => {
    const mitWarnung = fixture("gewerbe-firma.xml").replace(
      '<Gewerbe xmlns="">',
      '<MeldungListe xmlns=""><Meldung><Code>900</Code><Beschreibung>Hinweis</Beschreibung><Meldungsart>Warning</Meldungsart></Meldung></MeldungListe><Gewerbe xmlns="">',
    );
    const { fetch } = fakeFetch({ body: mitWarnung });
    const antwort = await gisaClient({ apikey: APIKEY, fetch }).gewerbe("0012345678");
    expect(antwort.art === "ok" && antwort.daten.gisaZahl).toBe("0012345678");
  });

  it("fragt eine ungültige GISA-Zahl gar nicht erst an", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("gewerbe-firma.xml") });
    const client = gisaClient({ apikey: APIKEY, fetch });
    for (const zahl of ["", "12a", "12345678901", "1 2"]) {
      expect(await client.gewerbe(zahl)).toMatchObject({ art: "meldung", meldung: { code: 1000 } });
    }
    expect(aufrufe).toHaveLength(0);
    expect(istGisaZahl("0012345678")).toBe(true);
  });

  it("meldet nicht erreichbar, HTTP-Fehler und unlesbare Antworten als Fehler, ohne den API-Key", async () => {
    const netz = fakeFetch(new Error(`fetch failed: ${APIKEY}`));
    const nichtErreichbar = await gisaClient({ apikey: APIKEY, fetch: netz.fetch }).gewerbe("12345678");
    expect(nichtErreichbar).toEqual({ art: "fehler", grund: "GISA ist nicht erreichbar.", roh: null });

    const http = fakeFetch({ status: 503, body: "Service Unavailable" });
    expect(await gisaClient({ apikey: APIKEY, fetch: http.fetch }).gewerbe("12345678")).toEqual({
      art: "fehler",
      grund: "GISA antwortet mit HTTP 503.",
      roh: "Service Unavailable",
    });

    const unlesbar = fakeFetch({ body: "<html>Wartung</html>" });
    expect(await gisaClient({ apikey: APIKEY, fetch: unlesbar.fetch }).gewerbe("12345678")).toMatchObject({
      art: "fehler",
      grund: "Die Antwort von GISA lässt sich nicht lesen.",
    });

    // Selbstprüfung PR #30: bricht die Verbindung beim Lesen der Antwort ab, ist das „nicht erreichbar“, keine Ausnahme
    const abbruch = (async () => ({
      ok: true,
      status: 200,
      text: () => Promise.reject(new Error(`abgebrochen ${APIKEY}`)),
    })) as unknown as typeof globalThis.fetch;
    expect(await gisaClient({ apikey: APIKEY, fetch: abbruch }).gewerbe("12345678")).toEqual({ art: "fehler", grund: "GISA ist nicht erreichbar.", roh: null });

    // Eine Trefferliste ist keine Antwort auf die Detailabfrage
    const falsch = fakeFetch({ body: fixture("treffer.xml") });
    expect(await gisaClient({ apikey: APIKEY, fetch: falsch.fetch }).gewerbe("12345678")).toMatchObject({ art: "fehler" });
  });
});
