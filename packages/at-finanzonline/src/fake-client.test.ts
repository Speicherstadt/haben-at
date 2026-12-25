import { describe, expect, it } from "vitest";
import type { FonSession } from "./client.ts";
import { fakeFinanzOnline, fakeFinanzOnlineServer, fakeSessionId } from "./fake-client.ts";
import { FON_DIENSTE, umschlag } from "./soap.ts";
import { JETZT, zugang } from "./test-fon.ts";
import { fonZugang } from "./zugang.ts";

const UVA = `<?xml version="1.0" encoding="UTF-8"?><ERKLAERUNGS_UEBERMITTLUNG><KUNDENINFO>UVA-2026-11</KUNDENINFO></ERKLAERUNGS_UEBERMITTLUNG>`;
const TAG = 86_400_000;

describe("Fake-FinanzOnline (NICHT ECHT)", () => {
  it("Upload, Protokoll in der DataBox abholen, danach ist es gelesen", async () => {
    const client = fakeFinanzOnline({ jetzt: () => JETZT });
    expect(client.isFake).toBe(true);

    const ergebnis = await client.mitSession(zugang(), async (s) => {
      const hochgeladen = await s.upload("U30", "T", UVA);
      if (hochgeladen.art !== "ok") return hochgeladen;
      const ungelesen = await s.databox({ erltyp: "P" });
      if (ungelesen.art !== "ok") return ungelesen;
      const [protokoll] = ungelesen.daten;
      const dokument = await s.databoxEintrag(protokoll?.applkey ?? "");
      return {
        art: "ok" as const,
        daten: {
          protokoll,
          dokument,
          danach: await s.databox({ erltyp: "P" }),
          zeitraum: await s.databox({ von: new Date(JETZT.getTime() - TAG), bis: JETZT }),
        },
      };
    });

    expect(ergebnis.art).toBe("ok");
    if (ergebnis.art !== "ok") return;
    const { protokoll, dokument, danach, zeitraum } = ergebnis.daten;
    expect(protokoll).toMatchObject({ anbringen: "", erltyp: "P", fileart: "XML", status: "", ts_zust: "2026-12-14T12:00:00.000+01:00" });
    expect(dokument.art === "ok" && new TextDecoder().decode(dokument.daten)).toContain("NICHT ECHT");
    // ohne Zeitraum nur ungelesene, mit Zeitraum auch gelesene
    expect(danach).toEqual({ art: "ok", daten: [] });
    expect(zeitraum.art === "ok" && zeitraum.daten.map((e) => e.status)).toEqual(["1"]);
  });

  it("nennt das Anbringen im Protokoll nur bei Arten mit eigenem Eintrag, den Zeitpunkt mit Zone", async () => {
    const client = fakeFinanzOnline({ jetzt: () => new Date("2026-07-01T10:00:00.250Z") });
    const liste = await client.mitSession(zugang(), async (s) => {
      await s.upload("U30", "T", UVA);
      await s.upload("VAT", "T", UVA);
      return s.databox({ erltyp: "P" });
    });
    // BMF, DataBox-Download-Webservice, Abschnitt 6: U30 steht unter P nicht, VAT schon
    expect(liste.art === "ok" && liste.daten.map((e) => [e.anbringen, e.ts_zust])).toEqual([
      ["", "2026-07-01T12:00:00.250+02:00"],
      ["VAT", "2026-07-01T12:00:00.250+02:00"],
    ]);
  });

  it("nennt die PAKET_NR in filebez, KUNDENINFO nur in der Produktion", async () => {
    const client = fakeFinanzOnline({ jetzt: () => JETZT });
    const uva = (paketNr: number) => UVA.replace("<KUNDENINFO>", `<PAKET_NR>${paketNr}</PAKET_NR><KUNDENINFO>`);
    const ergebnis = await client.mitSession(zugang(), async (s) => {
      await s.upload("U30", "T", uva(7));
      await s.upload("U30", "P", uva(8));
      const liste = await s.databox({ erltyp: "P" });
      const eintraege = liste.art === "ok" ? liste.daten : [];
      const dokumente = await Promise.all(eintraege.map((e) => s.databoxEintrag(e.applkey)));
      const texte = dokumente.map((d) => (d.art === "ok" ? new TextDecoder().decode(d.daten) : ""));
      return { art: "ok", daten: { filebez: eintraege.map((e) => e.filebez), texte } };
    });
    expect(ergebnis.art).toBe("ok");
    if (ergebnis.art !== "ok") return;
    const { filebez, texte } = ergebnis.daten;
    expect(filebez).toEqual(["Webservice_U30_2026-12-14-12.00.00.000000_7", "Webservice_U30_2026-12-14-12.00.00.000000_8"]);
    expect(texte[0]).toContain("TEST-Übermittlung wurde am 14.12.2026 um 12:00:00 zur Gänze übernommen.");
    expect(texte[0]).not.toContain("KUNDENINFO");
    expect(texte[1]).toContain("PRODUKTIONS-Übermittlung wurde am 14.12.2026 um 12:00:00 zur Gänze eingebracht.");
    expect(texte[1]).toContain("<KUNDENINFO>UVA-2026-11</KUNDENINFO>");
  });

  it("lehnt Daten ohne ERKLAERUNGS_UEBERMITTLUNG mit rc -4 ab", async () => {
    const client = fakeFinanzOnline({ jetzt: () => JETZT });
    expect(await client.mitSession(zugang(), (s) => s.upload("U30", "T", "kein XML"))).toMatchObject({ art: "fachlich", rc: -4 });
  });

  it("nach dem Logout ist die Session ungültig", async () => {
    const client = fakeFinanzOnline({ jetzt: () => JETZT });
    const gemerkt: FonSession[] = [];
    await client.mitSession(zugang(), async (s) => {
      gemerkt.push(s);
      return { art: "ok", daten: null };
    });
    expect(await gemerkt[0]?.databox()).toMatchObject({ art: "fachlich", rc: -1 });
  });

  it("prüft die Zeitfenster wie FinanzOnline; die Abschnitte des Clients bestehen auch über die Sommerzeit", async () => {
    const jetzt = new Date("2026-04-10T10:00:00Z");
    const client = fakeFinanzOnline({ jetzt: () => jetzt });
    // 29.3.2026: Umstellung auf Sommerzeit
    const ergebnis = await client.mitSession(zugang(), (s) => s.databox({ von: new Date("2026-03-26T11:00:00Z"), bis: jetzt }));
    expect(ergebnis).toEqual({ art: "ok", daten: [] });

    const server = fakeFinanzOnlineServer({ jetzt: () => jetzt });
    const anmelden = await server.fetch(FON_DIENSTE.session.url, {
      method: "POST",
      headers: { SOAPAction: '"login"' },
      body: umschlag("login", [["tid", "T00000000001"]]),
    });
    const id = /<ns2:id>(\w+)<\/ns2:id>/.exec(await anmelden.text())?.[1] ?? "";
    const liste = async (von?: string, bis?: string) => {
      const felder: [string, string][] = [
        ["id", id],
        ["erltyp", ""],
      ];
      const antwort = await server.fetch(FON_DIENSTE.databox.url, {
        method: "POST",
        headers: { SOAPAction: '"getDatabox"' },
        body: umschlag("getDatabox", [
          ...felder,
          ...(von ? [["ts_zust_von", von] as [string, string]] : []),
          ...(bis ? [["ts_zust_bis", bis] as [string, string]] : []),
        ]),
      });
      return /<ns2:rc>(-?\d+)<\/ns2:rc>/.exec(await antwort.text())?.[1];
    };
    expect(await liste("2026-04-01T00:00:00")).toBe("-4");
    expect(await liste("2026-03-01T00:00:00", "2026-03-05T00:00:00")).toBe("-5");
    // am echten Server gemessen: erst nach 32 vollen Tagen -5
    expect(await liste("2026-03-09T10:50:00", "2026-03-10T00:00:00")).toBe("-5");
    expect(await liste("2026-03-09T12:10:00", "2026-03-10T00:00:00")).toBe("0");
    expect(await liste("2026-03-26T12:00:00", "2026-04-02T13:00:00")).toBe("-6");
    expect(await liste("2026-03-26T12:00:00", "2026-04-02T12:00:00")).toBe("0");
  });

  it("antwortet auf eine falsche SOAPAction oder Adresse mit einem Fault", async () => {
    const server = fakeFinanzOnlineServer();
    const body = umschlag("login", [["tid", "T00000000001"]]);
    const falscheAktion = await server.fetch(FON_DIENSTE.session.url, { method: "POST", headers: { SOAPAction: '"upload"' }, body });
    const falscheAdresse = await server.fetch(FON_DIENSTE.fileupload.url, { method: "POST", headers: { SOAPAction: '"login"' }, body });
    expect(falscheAktion.status).toBe(500);
    expect(await falscheAktion.text()).toContain("SOAPAction");
    expect(falscheAdresse.status).toBe(500);
  });

  it("Vorgaben gelten der Reihe nach, die letzte bleibt", async () => {
    const client = fakeFinanzOnline({ jetzt: () => JETZT, antworten: { getDatabox: [{ rc: -2 }, { rc: -1, msg: "abgelaufen" }] } });
    const ergebnisse = await client.mitSession(zugang(), async (s) => ({
      art: "ok" as const,
      daten: [await s.databox(), await s.databox(), await s.databox()].map((e) => e.art + (e.art === "fachlich" ? e.rc : "")),
    }));
    expect(ergebnisse).toEqual({ art: "ok", daten: ["wartung", "fachlich-1", "fachlich-1"] });
  });

  it("vergibt keine Session-ID, in der die PIN steckt", async () => {
    const client = fakeFinanzOnline({ jetzt: () => JETZT });
    const z = fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin: "00000", herstellerid: "ATU00000000" });
    expect(await client.mitSession(z, (s) => s.upload("U30", "T", UVA))).toMatchObject({ art: "ok" });
  });

  it("findet eine Session-ID ohne PIN, auch wenn die Ziffernformen sie alle enthalten", () => {
    // PIN 12345 bei der 12345. Session: FAKE000000012345, FAKESESSION12345 und MUSTERSITZUNG12345 enthalten sie
    const id = fakeSessionId(12345, "12345");
    expect(id).not.toContain("12345");
    expect(id).toMatch(/^[0-9A-Za-z]{10,24}$/);
    expect(fakeSessionId(1, "")).toBe("FAKE000000000001");
  });
});
