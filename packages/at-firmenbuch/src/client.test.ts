import { describe, expect, it } from "vitest";
import { firmenbuchClient, heuteInWien } from "./client.ts";
import { normalisiereFirmenbuchnummer } from "./firmenbuchnummer.ts";
import { FIRMENBUCH_URL } from "./soap.ts";
import { fakeFetch, fixture } from "./test-firmenbuch.ts";

const APIKEY = "00000000-0000-0000-0000-000000000000";
const heute = () => "2026-12-18";

describe("Firmenbuch-Client (haben-at#78)", () => {
  it("sucht per SOAP 1.2 mit dem Token im Header X-API-KEY und allen Feldern der XSD in ihrer Reihenfolge", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("treffer.xml") });
    await firmenbuchClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "Beispiel*" });

    const [aufruf] = aufrufe;
    expect(aufruf?.url).toBe(FIRMENBUCH_URL);
    expect(aufruf?.init.method).toBe("POST");
    expect(aufruf?.init.headers).toEqual({ "Content-Type": "application/soap+xml;charset=UTF-8", "X-API-KEY": APIKEY });
    const body = String(aufruf?.init.body);
    expect(body).toContain('xmlns:soap="http://www.w3.org/2003/05/soap-envelope"');
    expect(body).toContain(
      "<suc:SUCHEFIRMAREQUEST><suc:FIRMENWORTLAUT>Beispiel*</suc:FIRMENWORTLAUT><suc:EXAKTESUCHE>true</suc:EXAKTESUCHE><suc:SUCHBEREICH>1</suc:SUCHBEREICH>" +
        "<suc:GERICHT></suc:GERICHT><suc:RECHTSFORM></suc:RECHTSFORM><suc:RECHTSEIGENSCHAFT></suc:RECHTSEIGENSCHAFT><suc:ORTNR></suc:ORTNR></suc:SUCHEFIRMAREQUEST>",
    );
    // Der Token steht nur im Header, nie in der Nachricht
    expect(body).not.toContain(APIKEY);
    // Einer Weiterleitung folgt fetch sonst mit X-API-KEY, auch zu einem anderen Host
    expect(aufruf?.init.redirect).toBe("error");
  });

  it("sucht auf Wunsch phonetisch und maskiert Sonderzeichen im Firmenwortlaut", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("treffer-leer.xml") });
    await firmenbuchClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "Müller & Söhne <OG>", exakt: false });
    const body = String(aufrufe[0]?.init.body);
    expect(body).toContain("<suc:FIRMENWORTLAUT>Müller &amp; Söhne &lt;OG&gt;</suc:FIRMENWORTLAUT><suc:EXAKTESUCHE>false</suc:EXAKTESUCHE>");
  });

  it("liest die Trefferliste: mehrzeiliger Name, Firmenbuchnummer ohne Leerzeichen, Status, Sitz, Rechtsform und Gericht", async () => {
    const { fetch } = fakeFetch({ body: fixture("treffer.xml") });
    const antwort = await firmenbuchClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "Beispiel*" });

    expect(antwort.art === "ok" && antwort.daten).toEqual([
      {
        fnr: "123456a",
        status: "",
        name: "Beispiel Ziviltechniker Gesellschaft m.b.H.",
        sitz: "Graz",
        rechtsform: { code: "GES", text: "Gesellschaft mit beschränkter Haftung" },
        gericht: { code: "068", text: "Landesgericht für ZRS Graz" },
      },
      {
        fnr: "98765z",
        status: "gelöscht",
        name: "Beispiel Holding AG",
        sitz: "Wien",
        rechtsform: { code: "AG", text: "Aktiengesellschaft" },
        gericht: { code: "007", text: "Handelsgericht Wien" },
      },
    ]);
    expect(antwort.art === "ok" && antwort.roh).toContain("<ns13:FNR>123456a</ns13:FNR>");
  });

  it("ohne Treffer ist die Liste leer", async () => {
    const { fetch } = fakeFetch({ body: fixture("treffer-leer.xml") });
    expect(await firmenbuchClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "Niemand" })).toMatchObject({ art: "ok", daten: [] });
  });

  it("fragt die Kurzinformation zur Firmenbuchnummer mit dem heutigen Tag als Stichtag an", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("kurzinformation.xml") });
    await firmenbuchClient({ apikey: APIKEY, fetch, heute }).kurzinformation("FN 123456 a");
    expect(String(aufrufe[0]?.init.body)).toContain(
      "<aus:AUSZUG_V2_REQUEST><aus:FNR>123456a</aus:FNR><aus:STICHTAG>2026-12-18</aus:STICHTAG><aus:UMFANG>Kurzinformation</aus:UMFANG></aus:AUSZUG_V2_REQUEST>",
    );
  });

  it("liest aus der Kurzinformation nur die aufrechten Angaben, ohne Organe und Personen", async () => {
    const { fetch } = fakeFetch({ body: fixture("kurzinformation.xml") });
    const antwort = await firmenbuchClient({ apikey: APIKEY, fetch, heute }).kurzinformation("123456a");

    expect(antwort.art === "ok" && antwort.daten).toEqual({
      fnr: "123456a",
      // die überschriebene Bezeichnung „Beispiel Planung GmbH“ und die alte Anschrift zählen nicht
      name: "Beispiel Ziviltechniker Gesellschaft m.b.H.",
      rechtsform: { code: "GES", text: "Gesellschaft mit beschränkter Haftung" },
      sitz: "politische Gemeinde Graz",
      anschrift: { strasse: "Musterstraße", hausnummer: "12", stiege: "2", tuer: "7", plz: "8020", ort: "Graz", staat: "AUT" },
      geloescht: false,
      euid: "ATBRA.123456a",
      stichtag: "2026-12-18",
      abfragezeitpunkt: "2026-12-18T11:00:00.000+01:00",
    });
    const gelesen = JSON.stringify(antwort.art === "ok" && antwort.daten);
    expect(gelesen).not.toContain("Musterfrau");
    expect(gelesen).not.toContain("1980-01-01");
    expect(gelesen).not.toContain("Planung");
  });

  it("erkennt eine gelöschte Firma; eine Anschrift aus freien Zeilen steht in strasse", async () => {
    const { fetch } = fakeFetch({ body: fixture("kurzinformation-geloescht.xml") });
    const antwort = await firmenbuchClient({ apikey: APIKEY, fetch, heute }).kurzinformation("98765z");
    expect(antwort.art === "ok" && antwort.daten).toMatchObject({
      fnr: "98765z",
      name: "Beispiel Holding AG",
      geloescht: true,
      anschrift: { strasse: "Beispielplatz 3, Top 4", hausnummer: "", stiege: "", tuer: "", plz: "1010", ort: "Wien", staat: "AUT" },
      euid: null,
    });
  });

  it("ohne AUFRECHT gilt eine Datengruppe als aufrecht, mit „0“ nicht; eine EUID ohne ZNR gehört zur Hauptniederlassung", async () => {
    // XSD: AUFRECHT ist optional und xs:boolean, ZNR der EUID optional (ATTRIBUT_Group, EUID_Typ)
    const { fetch } = fakeFetch({ body: fixture("kurzinformation-ohne-aufrecht.xml") });
    const antwort = await firmenbuchClient({ apikey: APIKEY, fetch, heute }).kurzinformation("4711k");
    expect(antwort.art === "ok" && antwort.daten).toEqual({
      fnr: "4711k",
      name: "Beispiel Holding KG",
      rechtsform: { code: "KG", text: "Kommanditgesellschaft" },
      sitz: "politische Gemeinde Innsbruck",
      anschrift: { strasse: "Beispielweg", hausnummer: "4", stiege: "", tuer: "", plz: "6020", ort: "Innsbruck", staat: "AUT" },
      // die Löschung steht nur an einer überschriebenen Datengruppe
      geloescht: false,
      euid: "ATBRA.4711k",
      stichtag: "2026-12-18",
      abfragezeitpunkt: null,
    });
  });

  it("sendet den Firmenwortlaut ohne Leerzeichen am Rand", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("treffer-leer.xml") });
    await firmenbuchClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "  Beispiel*  " });
    expect(String(aufrufe[0]?.init.body)).toContain("<suc:FIRMENWORTLAUT>Beispiel*</suc:FIRMENWORTLAUT>");
  });

  it("nimmt bei mehreren Texten im SOAP-Fault den ersten", async () => {
    // SOAP 1.2 erlaubt je Sprache einen Text unter Reason
    const zweiTexte = fixture("fault.xml").replace(
      '<env:Text xml:lang="en">Der Suchbereich ist ungültig!</env:Text>',
      '<env:Text xml:lang="de">Der Suchbereich ist ungültig!</env:Text><env:Text xml:lang="en">Invalid search area</env:Text>',
    );
    const { fetch } = fakeFetch({ status: 500, body: zweiTexte });
    expect(await firmenbuchClient({ apikey: APIKEY, fetch }).sucheFirma({ name: "Beispiel" })).toMatchObject({
      art: "meldung",
      text: "Der Suchbereich ist ungültig!",
    });
  });

  it("fragt eine ungültige Firmenbuchnummer oder einen leeren Firmenwortlaut gar nicht erst an", async () => {
    const { fetch, aufrufe } = fakeFetch({ body: fixture("kurzinformation.xml") });
    const client = firmenbuchClient({ apikey: APIKEY, fetch, heute });
    for (const fnr of ["", "1234567a", "123456", "a123456", "12 34x5a"]) {
      expect(await client.kurzinformation(fnr)).toMatchObject({ art: "meldung", text: "Die Firmenbuchnummer ist ungültig." });
    }
    expect(await client.sucheFirma({ name: "  " })).toMatchObject({ art: "meldung", text: "Der Firmenwortlaut fehlt." });
    expect(aufrufe).toHaveLength(0);
  });

  it("gibt den SOAP-Fault der Justiz als Meldung zurück, auch mit HTTP 500", async () => {
    const { fetch } = fakeFetch({ status: 500, body: fixture("fault.xml") }, { body: fixture("fault.xml") });
    const client = firmenbuchClient({ apikey: APIKEY, fetch });
    for (let i = 0; i < 2; i++) {
      const antwort = await client.sucheFirma({ name: "Beispiel" });
      expect(antwort).toMatchObject({ art: "meldung", text: "Der Suchbereich ist ungültig!" });
      expect(antwort.roh).toContain("<env:Fault>");
    }
  });

  it("meldet Lastbegrenzung, HTTP-Fehler, nicht erreichbar und unlesbare Antworten als Fehler, ohne den Token", async () => {
    const last = fakeFetch({ status: 429, body: "Too Many Requests" });
    expect(await firmenbuchClient({ apikey: APIKEY, fetch: last.fetch }).sucheFirma({ name: "Beispiel" })).toEqual({
      art: "fehler",
      grund: "Das Firmenbuch nimmt gerade keine weiteren Anfragen an (Lastbegrenzung). Bitte später erneut versuchen.",
      roh: "Too Many Requests",
    });

    // Ohne Token antwortet der Endpunkt mit 401 (Probe am 18.12.2026: {"message":"Unauthorized","http_status_code":401})
    const token = fakeFetch({ status: 401, body: '{"message":"Unauthorized","http_status_code":401}' });
    expect(await firmenbuchClient({ apikey: APIKEY, fetch: token.fetch }).sucheFirma({ name: "Beispiel" })).toEqual({
      art: "fehler",
      grund: "Das Firmenbuch lehnt den Token ab (HTTP 401): Er fehlt oder ist ungültig.",
      roh: '{"message":"Unauthorized","http_status_code":401}',
    });

    const http = fakeFetch({ status: 503, body: "Service Unavailable" });
    expect(await firmenbuchClient({ apikey: APIKEY, fetch: http.fetch }).sucheFirma({ name: "Beispiel" })).toEqual({
      art: "fehler",
      grund: "Das Firmenbuch antwortet mit HTTP 503.",
      roh: "Service Unavailable",
    });

    const netz = fakeFetch(new Error(`fetch failed: ${APIKEY}`));
    expect(await firmenbuchClient({ apikey: APIKEY, fetch: netz.fetch }).sucheFirma({ name: "Beispiel" })).toEqual({
      art: "fehler",
      grund: "Das Firmenbuch ist nicht erreichbar.",
      roh: null,
    });

    // Bricht die Verbindung beim Lesen der Antwort ab, ist das „nicht erreichbar“, keine Ausnahme
    const abbruch = (async () => ({
      ok: true,
      status: 200,
      text: () => Promise.reject(new Error(`abgebrochen ${APIKEY}`)),
    })) as unknown as typeof globalThis.fetch;
    expect(await firmenbuchClient({ apikey: APIKEY, fetch: abbruch }).sucheFirma({ name: "Beispiel" })).toEqual({
      art: "fehler",
      grund: "Das Firmenbuch ist nicht erreichbar.",
      roh: null,
    });

    const unlesbar = fakeFetch({ body: "<html>Wartung</html>" });
    expect(await firmenbuchClient({ apikey: APIKEY, fetch: unlesbar.fetch }).sucheFirma({ name: "Beispiel" })).toMatchObject({
      art: "fehler",
      grund: "Die Antwort des Firmenbuchs lässt sich nicht lesen.",
    });

    // Eine Trefferliste ist keine Antwort auf die Kurzinformation und umgekehrt
    const falsch = fakeFetch({ body: fixture("treffer.xml") }, { body: fixture("kurzinformation.xml") });
    const client = firmenbuchClient({ apikey: APIKEY, fetch: falsch.fetch, heute });
    expect(await client.kurzinformation("123456a")).toMatchObject({ art: "fehler" });
    expect(await client.sucheFirma({ name: "Beispiel" })).toMatchObject({ art: "fehler" });
  });
});

describe("Firmenbuchnummer", () => {
  it.each([
    ["123456a", "123456a"],
    ["FN 123456 a", "123456a"],
    ["fn123456A", "123456a"],
    [" 5h ", "5h"],
    ["000187a", "000187a"],
  ])("%s wird zu %s", (eingabe, erwartet) => {
    expect(normalisiereFirmenbuchnummer(eingabe)).toBe(erwartet);
  });

  it.each(["", "123456", "1234567a", "abc", "123456ab", "12-3456a"])("%s ist keine Firmenbuchnummer", (eingabe) => {
    expect(normalisiereFirmenbuchnummer(eingabe)).toBeNull();
  });
});

describe("Stichtag", () => {
  it("nimmt den Tag in Wien, damit der Stichtag nie in der Zukunft liegt", () => {
    expect(heuteInWien(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(heuteInWien(new Date("2026-06-30T21:59:00Z"))).toBe("2026-06-30");
  });
});
