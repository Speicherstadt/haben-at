import { describe, expect, it } from "vitest";
import { type Kontaktdaten, pruefeGisaZahl, pruefeName } from "./abgleich.ts";
import { gisaClient } from "./client.ts";
import { fakeFetch, fixture } from "./test-gisa.ts";

const jetzt = () => new Date("2026-12-07T10:00:00Z");
const clientMit = (...antworten: Parameters<typeof fakeFetch>) => gisaClient({ apikey: "key", fetch: fakeFetch(...antworten).fetch });

const firma: Kontaktdaten = {
  gisaZahl: "0012345678",
  name: "Beispiel Handels GmbH",
  plz: "1010",
  ort: "Wien",
  strasse: "Musterstraße 5",
  wortlaut: "Handelsgewerbe mit Ausnahme der reglementierten Handelsgewerbe",
};

describe("Prüfung eines Partners gegen GISA (haben-at#2)", () => {
  it("gefunden: Name, Standort und Wortlaut stimmen, das Gewerbe ist aufrecht; mit Zeitpunkt und Rohantwort", async () => {
    const ergebnis = await pruefeGisaZahl(clientMit({ body: fixture("gewerbe-firma.xml") }), firma, jetzt);
    expect(ergebnis).toMatchObject({ ergebnis: "gefunden", abweichungen: [], zeitpunkt: "2026-12-07T10:00:00.000Z" });
    expect(ergebnis.roh).toContain("<GISAZahl>0012345678</GISAZahl>");
  });

  it("Schreibweise: Groß- und Kleinschreibung und Leerzeichen zählen nicht", async () => {
    const kontakt = { ...firma, name: "beispiel  handels gmbh ", strasse: "MUSTERSTRASSE 5".replace("SS", "ß") };
    expect((await pruefeGisaZahl(clientMit({ body: fixture("gewerbe-firma.xml") }), kontakt, jetzt)).ergebnis).toBe("gefunden");
  });

  it("abweichend: Name, Standort und Wortlaut als Vorschlag, nichts wird überschrieben", async () => {
    const kontakt = { ...firma, name: "Beispiel Handel GmbH", plz: "8010", ort: "Graz", strasse: "Altgasse 1", wortlaut: "Alter Wortlaut" };
    const ergebnis = await pruefeGisaZahl(clientMit({ body: fixture("gewerbe-firma.xml") }), kontakt, jetzt);
    expect(ergebnis.ergebnis).toBe("abweichend");
    expect(ergebnis.ergebnis === "abweichend" && ergebnis.abweichungen).toEqual([
      { feld: "name", kontakt: "Beispiel Handel GmbH", gisa: "Beispiel Handels GmbH" },
      // der frühere Standort aus der Historie zählt nicht
      { feld: "standort", kontakt: "Altgasse 1, 8010 Graz", gisa: "Musterstraße 5, 1010 Wien" },
      // der frühere Wortlaut aus der Historie zählt nicht
      { feld: "wortlaut", kontakt: "Alter Wortlaut", gisa: "Handelsgewerbe mit Ausnahme der reglementierten Handelsgewerbe" },
    ]);
  });

  it("verglichen wird nur, was am Kontakt steht", async () => {
    const kontakt = { gisaZahl: "0012345678", name: "Beispiel Handels GmbH" };
    expect((await pruefeGisaZahl(clientMit({ body: fixture("gewerbe-firma.xml") }), kontakt, jetzt)).ergebnis).toBe("gefunden");
  });

  it("ruhendes Gewerbe: abweichend bei der Gültigkeit; Name einer Person in beiden Reihenfolgen", async () => {
    for (const name of ["Erika Musterfrau", "Musterfrau Erika"]) {
      const ergebnis = await pruefeGisaZahl(clientMit({ body: fixture("gewerbe-ruhend.xml") }), { gisaZahl: "87654321", name }, jetzt);
      expect(ergebnis.ergebnis === "abweichend" && ergebnis.abweichungen).toEqual([{ feld: "gueltigkeit", kontakt: "aufrecht", gisa: "ruhend" }]);
    }
  });

  it("beendetes Gewerbe: abweichend bei der Gültigkeit, auch wenn Name und Wortlaut stimmen", async () => {
    const kontakt = { gisaZahl: "76543210", name: "Erika Musterfrau", wortlaut: "Fotografie" };
    const ergebnis = await pruefeGisaZahl(clientMit({ body: fixture("gewerbe-beendet.xml") }), kontakt, jetzt);
    expect(ergebnis.ergebnis === "abweichend" && ergebnis.abweichungen).toEqual([{ feld: "gueltigkeit", kontakt: "aufrecht", gisa: "beendet" }]);
    expect(ergebnis.ergebnis === "abweichend" && ergebnis.gewerbe[0]?.berechtigung?.endigung).toBe("2025-09-30");
  });

  it("nicht gefunden: GISA meldet 1000", async () => {
    const ergebnis = await pruefeGisaZahl(clientMit({ body: fixture("meldung-1000.xml") }), firma, jetzt);
    expect(ergebnis).toMatchObject({ ergebnis: "nicht_gefunden", zeitpunkt: "2026-12-07T10:00:00.000Z" });
  });

  it("nicht prüfbar, kein Fehler: abgelaufener API-Key, GISA nicht erreichbar oder unlesbar", async () => {
    expect(await pruefeGisaZahl(clientMit({ body: fixture("meldung-300.xml") }), firma, jetzt)).toMatchObject({
      ergebnis: "nicht_pruefbar",
      grund: "GISA meldet 300: API-Key nicht gefunden oder abgelaufen",
    });
    expect(await pruefeGisaZahl(clientMit(new Error("offline")), firma, jetzt)).toMatchObject({
      ergebnis: "nicht_pruefbar",
      grund: "GISA ist nicht erreichbar.",
      roh: null,
    });
    expect(await pruefeGisaZahl(clientMit({ status: 500, body: "Fehler" }), firma, jetzt)).toMatchObject({ ergebnis: "nicht_pruefbar" });
  });

  it("über den Namen: Treffer als Kandidaten, leere Liste ist nicht gefunden", async () => {
    const treffer = await pruefeName(clientMit({ body: fixture("treffer.xml") }), { art: "firma", name: "Beispiel*" }, jetzt);
    expect(treffer.ergebnis).toBe("gefunden");
    expect(treffer.ergebnis === "gefunden" && treffer.gewerbe.map((g) => g.inhaber[0])).toEqual([
      { art: "juristisch", firmenname: "Beispiel Handels GmbH", firmenbuchnummer: "123456a" },
      { art: "juristisch", firmenname: "Beispiel Beratung OG", firmenbuchnummer: null },
    ]);

    const leer = await pruefeName(clientMit({ body: fixture("treffer-leer.xml") }), { art: "person", familienname: "Niemand" }, jetzt);
    expect(leer.ergebnis).toBe("nicht_gefunden");

    const offline = await pruefeName(clientMit(new Error("offline")), { art: "person", familienname: "Niemand" }, jetzt);
    expect(offline.ergebnis).toBe("nicht_pruefbar");
  });
});
