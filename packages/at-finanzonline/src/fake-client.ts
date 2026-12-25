/**
 * NICHT ECHT: nachgebautes FinanzOnline für Entwicklung und Tests. Es wird nichts übermittelt; Session-IDs, Protokolle
 * und DataBox-Einträge sind erfunden. Ersetzt ist nur `fetch`: Der echte Client läuft unverändert dagegen, mit
 * Endpunkten, SOAPAction und Feldern nach den WSDL und XSD des BMF. Die PIN steht nicht in den festgehaltenen Aufrufen.
 */
import { type FinanzOnline, finanzOnline } from "./client.ts";
import { zeitpunkt } from "./databox.ts";
import type { FonArt } from "./fileupload.ts";
import { FON_AKTIONEN, FON_DIENSTE, type FonAktion, knoten, leseXml, umschlag as requestXml, text, xmlText } from "./soap.ts";

export type FakeAntwort =
  /** Antwort mit Returncode; beim Login mit rc 0 kommt eine Session-ID dazu */
  | { rc: number; msg?: string }
  /** SOAP-Fault mit HTTP 500, wie bei einem technischen Fehler */
  | { fault: string }
  /** Beliebige Antwort: HTTP-Status und Body unverändert, etwa ein Proxy-Fehler oder eine abgeschnittene Antwort */
  | { http: number; body?: string }
  /** Verbindung bricht ab, fetch wirft */
  | { abbruch: true };

export interface FakeSzenario {
  /** Antworten je Operation der Reihe nach, die letzte gilt weiter; ohne Eintrag antwortet der Fake wie FinanzOnline */
  antworten?: Partial<Record<FonAktion, FakeAntwort | FakeAntwort[]>>;
  jetzt?: () => Date;
}

export interface FakeAufruf {
  aktion: FonAktion;
  soapAction: string;
  /** Request; beim Login aus den gelesenen Feldern neu aufgebaut, mit `***` statt der PIN */
  body: string;
}

interface Zustellung {
  eintrag: Record<string, string>;
  inhalt: string;
  gelesen: boolean;
}

const TAG_MS = 86_400_000;
/** Arten mit eigenem Eintrag unter `P` in der Liste der Anbringen (DataBox-PDF, Abschnitt 6); bei allen anderen bleibt `anbringen` leer */
const PROTOKOLL_MIT_ANBRINGEN: readonly FonArt[] = ["107", "107AB", "107HW", "GIR", "QUOTE", "SOER", "UEB_SA", "VAT", "VATAB", "VPDGD"];

/** Zeitpunkt der Zustellung wie von FinanzOnline: österreichische Zeit mit Millisekunden und Zone */
function mitZone(datum: Date): string {
  const uhr = zeitpunkt(datum);
  const millis = datum.toISOString().slice(19, 23);
  const stunden = Math.round((Date.parse(`${uhr}${millis}Z`) - datum.getTime()) / 3_600_000);
  return `${uhr}${millis}+0${stunden}:00`;
}

/** Nie den rohen Login festhalten: die Felder der XSD in ihrer Reihenfolge, die PIN als `***` */
const loginOhnePin = (f: Record<string, string>) =>
  requestXml("login", [
    ["tid", f.tid ?? ""],
    ["benid", f.benid ?? ""],
    ["pin", "***"],
    ["herstellerid", f.herstellerid ?? ""],
  ]);

function umschlag(aktion: FonAktion, inhalt: string): string {
  const { dienst, response } = FON_AKTIONEN[aktion];
  return (
    `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
    `<ns2:${response} xmlns:ns2="${FON_DIENSTE[dienst].namensraum}">${inhalt}</ns2:${response}></soap:Body></soap:Envelope>`
  );
}

const fault = (meldung: string) =>
  `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault><faultcode>soap:Server</faultcode><faultstring>${xmlText(meldung)}</faultstring></soap:Fault></soap:Body></soap:Envelope>`;

const felderXml = (felder: Record<string, string>) =>
  Object.entries(felder)
    .map(([name, wert]) => `<ns2:${name}>${xmlText(wert)}</ns2:${name}>`)
    .join("");

/** Erkennt die Operation am Element im Body und prüft URL und SOAPAction gegen die WSDL */
function leseRequest(url: string, soapAction: string, body: string): { aktion: FonAktion; felder: Record<string, string> } | string {
  const inhalt = knoten(knoten(leseXml(body)?.Envelope)?.Body);
  const [element, werte] = Object.entries(inhalt ?? {})[0] ?? [];
  const aktion = (Object.keys(FON_AKTIONEN) as FonAktion[]).find((a) => FON_AKTIONEN[a].request === element);
  if (!aktion) return `Fake: unbekannter Request ${element ?? ""}`;
  if (url !== FON_DIENSTE[FON_AKTIONEN[aktion].dienst].url) return `Fake: ${aktion} an falsche Adresse ${url}`;
  if (soapAction !== `"${aktion}"`) return `Fake: SOAPAction ${soapAction} passt nicht zu ${aktion}`;
  const felder = Object.fromEntries(Object.entries(knoten(werte) ?? {}).map(([name, wert]) => [name, text(wert)]));
  return { aktion, felder };
}

interface Zustand {
  sessions: Set<string>;
  databox: Zustellung[];
  zaehler: { session: number; paket: number };
  jetzt: () => Date;
}

type Antwortdaten = { rc: number; msg?: string; mehr?: string };

/**
 * Session-ID der n-ten Session; eine Form, in der die PIN steckt, wird übersprungen, sonst verwürfe der Client die ID.
 * Die letzte Form schreibt die Nummer in Buchstaben: Mit der ersten (Ziffern) hat sie kein gemeinsames Stück aus fünf
 * Zeichen, und kürzer ist keine PIN (session.xsd). Eine der beiden enthält die PIN also nie.
 */
export function fakeSessionId(n: number, pin: string): string {
  const buchstaben = [...String(n)].map((z) => "ABCDEFGHIJ"[Number(z)]).join("");
  const formen = [`FAKE${String(n).padStart(12, "0")}`, `FAKESESSION${n}`, `MUSTERSITZUNG${n}`, `FAKESITZUNG${buchstaben}`];
  const id = formen.find((f) => !pin || !f.includes(pin));
  if (!id) throw new Error("Fake: keine Session-ID ohne die PIN");
  return id;
}

function anmelden(zustand: Zustand, pin: string): string {
  zustand.zaehler.session += 1;
  const id = fakeSessionId(zustand.zaehler.session, pin);
  zustand.sessions.add(id);
  return id;
}

/** Verhalten wie in den PDF des BMF beschrieben, soweit es sich ohne echte Daten nachbauen lässt */
function nachBmf(zustand: Zustand, aktion: FonAktion, f: Record<string, string>): Antwortdaten {
  if (aktion === "login") return { rc: 0, mehr: anmelden(zustand, f.pin ?? "") };
  if (!zustand.sessions.has(f.id ?? "")) return { rc: -1, msg: "Die Session ID ist ungültig oder abgelaufen." };
  if (aktion === "logout") {
    zustand.sessions.delete(f.id ?? "");
    return { rc: 0 };
  }
  if (aktion === "upload") return hochladen(zustand, f);
  if (aktion === "getDatabox") return liste(zustand, f);
  const zustellung = zustand.databox.find((z) => z.eintrag.applkey === f.applkey);
  if (!zustellung) return { rc: -3, msg: "Fake: unbekannter applkey" };
  zustellung.gelesen = true;
  return { rc: 0, mehr: `<ns2:result>${Buffer.from(zustellung.inhalt, "utf8").toString("base64")}</ns2:result>` };
}

/**
 * Legt für jeden angenommenen Upload ein erfundenes Protokoll in die DataBox. `filebez` und der Text bei `T` wie am echten
 * Server gesehen (https://github.com/Speicherstadt/haben-at/issues/17#issuecomment-8078261236),
 * der Text bei `P` nach BMF, Allgemeines – Protokolle. Ein `T`-Protokoll ohne Fehler nennt weder Satz noch KUNDENINFO.
 */
function hochladen(zustand: Zustand, f: Record<string, string>): Antwortdaten {
  if (!(f.data ?? "").includes("<ERKLAERUNGS_UEBERMITTLUNG")) return { rc: -4, msg: "Fake: ERKLAERUNGS_UEBERMITTLUNG fehlt." };
  zustand.zaehler.paket += 1;
  const art = f.art ?? "";
  const jetzt = mitZone(zustand.jetzt());
  const [datum = "", uhrzeit = ""] = jetzt.slice(0, 19).split("T");
  const paketNr = /<PAKET_NR>(\d+)<\/PAKET_NR>/.exec(f.data ?? "")?.[1] ?? "";
  const test = f.uebermittlung === "T";
  const kundeninfo = test ? [] : ((f.data ?? "").match(/<KUNDENINFO>[^<]*<\/KUNDENINFO>/g) ?? []);
  const wann = `am ${datum.split("-").reverse().join(".")} um ${uhrzeit}`;
  const meldung = `Die oben angeführte ${test ? "TEST" : "PRODUKTIONS"}-Übermittlung wurde ${wann} zur Gänze ${test ? "übernommen" : "eingebracht"}.`;
  zustand.databox.push({
    eintrag: {
      stnr: "",
      name: "NICHT ECHT",
      anbringen: PROTOKOLL_MIT_ANBRINGEN.some((a) => a === art) ? art : "",
      zrvon: "",
      zrbis: "",
      datbesch: jetzt.slice(0, 10),
      erltyp: "P",
      fileart: "XML",
      ts_zust: jetzt,
      applkey: `fake${String(zustand.zaehler.paket).padStart(8, "0")}`,
      filebez: `Webservice_${art}_${datum}-${uhrzeit.replaceAll(":", ".")}.${jetzt.slice(20, 23)}000_${paketNr}`,
    },
    inhalt:
      `<?xml version="1.0" encoding="UTF-8"?><FAKE_PROTOKOLL><HINWEIS>NICHT ECHT: nichts wurde an FinanzOnline übermittelt.</HINWEIS>` +
      `<ART>${xmlText(art)}</ART><UEBERMITTLUNG>${xmlText(f.uebermittlung ?? "")}</UEBERMITTLUNG><TEXT>${meldung}</TEXT>${kundeninfo.join("")}</FAKE_PROTOKOLL>`,
    gelesen: false,
  });
  return { rc: 0, msg: "Daten angenommen (Fake, nichts wurde an FinanzOnline gesendet)." };
}

/** Zeitfenster wie im PDF, Abschnitt 4; die Zeitpunkte ohne Millisekunden und Zone als Uhrzeit verglichen. FinanzOnline zählt volle Tage: rc -5 erst nach 32 Tagen */
function liste(zustand: Zustand, f: Record<string, string>): Antwortdaten {
  const { ts_zust_von: von, ts_zust_bis: bis, erltyp } = f;
  if (!von !== !bis) return { rc: -4, msg: "ts_zust_von und ts_zust_bis müssen angegeben werden." };
  if (von && von < zeitpunkt(new Date(zustand.jetzt().getTime() - 32 * TAG_MS))) {
    return { rc: -5, msg: "ts_zust_von darf nicht kleiner als das aktuelle Datum - 31 Tage sein." };
  }
  if (von && bis && Date.parse(`${bis}Z`) - Date.parse(`${von}Z`) > 7 * TAG_MS) {
    return { rc: -6, msg: "ts_zust_bis darf nicht größer als ts_zust_von + 7 Tage sein." };
  }
  const uhr = (z: Zustellung) => (z.eintrag.ts_zust ?? "").slice(0, 19);
  const imZeitraum = (z: Zustellung) => (von && bis ? uhr(z) >= von && uhr(z) <= bis : !z.gelesen);
  const treffer = zustand.databox.filter((z) => (!erltyp || z.eintrag.erltyp === erltyp) && imZeitraum(z));
  const mehr = treffer.map((z) => `<ns2:result>${felderXml({ ...z.eintrag, status: z.gelesen ? "1" : "" })}</ns2:result>`).join("");
  return { rc: 0, mehr };
}

/** Antwort mit den Feldern in der Reihenfolge der XSD: beim Login id, rc, msg, sonst rc, msg, result */
function antwortXml(aktion: FonAktion, { rc, msg, mehr = "" }: Antwortdaten): Response {
  const meldung = msg ? `<ns2:msg>${xmlText(msg)}</ns2:msg>` : "";
  const inhalt = aktion === "login" ? `<ns2:id>${mehr}</ns2:id><ns2:rc>${rc}</ns2:rc>${meldung}` : `<ns2:rc>${rc}</ns2:rc>${meldung}${mehr}`;
  return new Response(umschlag(aktion, inhalt), { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8" } });
}

/** Nachgebauter Server als fetch */
export function fakeFinanzOnlineServer({ antworten = {}, jetzt = () => new Date() }: FakeSzenario = {}) {
  const aufrufe: FakeAufruf[] = [];
  const zustand: Zustand = { sessions: new Set(), databox: [], zaehler: { session: 0, paket: 0 }, jetzt };

  function vorgegeben(aktion: FonAktion): FakeAntwort | undefined {
    const liste = antworten[aktion];
    if (!Array.isArray(liste)) return liste;
    const bisher = aufrufe.filter((a) => a.aktion === aktion).length;
    return liste[bisher - 1] ?? liste.at(-1);
  }

  function antwortAuf(aktion: FonAktion, felder: Record<string, string>): Response {
    const vorgabe = vorgegeben(aktion);
    if (!vorgabe) return antwortXml(aktion, nachBmf(zustand, aktion, felder));
    if ("abbruch" in vorgabe) throw new TypeError("fetch failed");
    if ("fault" in vorgabe) return new Response(fault(vorgabe.fault), { status: 500 });
    if ("http" in vorgabe) return new Response(vorgabe.body ?? null, { status: vorgabe.http });
    // Ein vorgegebener erfolgreicher Login bekommt eine echte Session des Fakes
    return antwortXml(aktion, aktion === "login" && vorgabe.rc === 0 ? { ...vorgabe, mehr: anmelden(zustand, felder.pin ?? "") } : vorgabe);
  }

  const fetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const body = String(init?.body ?? "");
    const soapAction = new Headers(init?.headers).get("SOAPAction") ?? "";
    const request = leseRequest(String(url), soapAction, body);
    if (typeof request === "string") return new Response(fault(request), { status: 500 });
    aufrufe.push({ aktion: request.aktion, soapAction, body: request.aktion === "login" ? loginOhnePin(request.felder) : body });
    return antwortAuf(request.aktion, request.felder);
  };

  return { fetch: fetch as typeof globalThis.fetch, aufrufe };
}

/** Client gegen den nachgebauten Server; `aufrufe` zeigt, was er geschickt hätte */
export function fakeFinanzOnline(szenario: FakeSzenario = {}): FinanzOnline & { isFake: true; aufrufe: FakeAufruf[] } {
  const server = fakeFinanzOnlineServer(szenario);
  return { ...finanzOnline({ fetch: server.fetch, jetzt: szenario.jetzt }), isFake: true, aufrufe: server.aufrufe };
}
