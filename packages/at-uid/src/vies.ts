import { pruefeUidFormat, type ViesUid } from "./normalisieren.ts";
import { feld, kind, LESEN_UNTERBROCHEN, leseBody, leseXml, SOAP_NS, VIES_NS, xmlText } from "./soap.ts";

const ENDPUNKT = "https://ec.europa.eu/taxation_customs/vies/services/checkVatService";
const TEMPORAERE_FEHLER = ["SERVICE_UNAVAILABLE", "MS_UNAVAILABLE", "TIMEOUT", "GLOBAL_MAX_CONCURRENT_REQ", "MS_MAX_CONCURRENT_REQ"] as const;
const TEMPORAERE_SOAP_FEHLER = ["GLOBAL_MAX_CONCURRENT_REQ_TIME", "MS_MAX_CONCURRENT_REQ_TIME"] as const;
const SOAP_FEHLER = ["IP_BLOCKED", "VAT_BLOCKED", "INVALID_REQUESTER_INFO"] as const;

export type ViesMatch = "VALID" | "INVALID" | "NOT_PROCESSED";

interface Haendler {
  name?: string;
  rechtsform?: string;
  strasse?: string;
  plz?: string;
  ort?: string;
}

export interface ViesAbgleich extends Haendler {
  eigeneUid?: string;
}

export interface ViesOptionen {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

type NichtPruefbar = {
  status: "nicht_pruefbar";
  grund:
    | (typeof TEMPORAERE_FEHLER)[number]
    | "abgleich_eingabe"
    | "konfiguration"
    | "abgebrochen"
    | "timeout"
    | "netzwerk"
    | "http"
    | "antwort"
    | "soap_fault"
    | "INVALID_INPUT";
  faultCode?: string;
  erneutVersuchen: boolean;
  httpStatus?: number;
};

type Registerantwort = {
  status: "gueltig" | "ungueltig";
  uid: ViesUid;
  abfragedatum: string;
  name?: string;
  anschrift?: string;
  rechtsform?: string;
  strasse?: string;
  plz?: string;
  ort?: string;
  abgleich?: Partial<Record<keyof Haendler, ViesMatch>>;
  kennung?: string;
};

export type ViesErgebnis = Registerantwort | { status: "ungueltig"; grund: "lokales_format" } | NichtPruefbar;

const haendlerFelder = {
  name: "traderName",
  rechtsform: "traderCompanyType",
  strasse: "traderStreet",
  plz: "traderPostcode",
  ort: "traderCity",
} as const;
const feldnamen = Object.keys(haendlerFelder) as (keyof Haendler)[];
const rechtsformMuster = /^[A-Z]{2}-[1-9]\d?$/;
type Operation = "checkVat" | "checkVatApprox";

function nichtPruefbar(grund: NichtPruefbar["grund"], erneutVersuchen = false): NichtPruefbar {
  return { status: "nicht_pruefbar", grund, erneutVersuchen };
}

function fault(code: string | undefined): NichtPruefbar {
  const temporaer = TEMPORAERE_FEHLER.find((wert) => wert === code);
  if (temporaer) return nichtPruefbar(temporaer, true);
  if (TEMPORAERE_SOAP_FEHLER.some((wert) => wert === code)) return { ...nichtPruefbar("soap_fault", true), faultCode: code };
  if (SOAP_FEHLER.some((wert) => wert === code)) return { ...nichtPruefbar("soap_fault"), faultCode: code };
  if (code === "INVALID_INPUT") {
    return { ...nichtPruefbar("INVALID_INPUT"), faultCode: code };
  }
  return nichtPruefbar("soap_fault");
}

function element(name: string, text: string) {
  return `<${name}>${xmlText(text)}</${name}>`;
}

function anfrage(operation: Operation, uid: ViesUid, zusatz: string) {
  const felder = element("countryCode", uid.land) + element("vatNumber", uid.nummer) + zusatz;
  return `<s:Envelope xmlns:s="${SOAP_NS}"><s:Body><${operation} xmlns="${VIES_NS}">${felder}</${operation}></s:Body></s:Envelope>`;
}

function abfragedatum(text?: string): string {
  const datum = text?.match(/^(\d{4}-\d{2}-\d{2})(?:Z|[+-](?:(?:0[0-9]|1[0-3]):[0-5]\d|14:00))?$/)?.[1];
  if (!datum || datum.startsWith("0000") || new Date(datum).toISOString().slice(0, 10) !== datum) {
    throw new Error("Ungültiges VIES-Datum");
  }
  return datum;
}

function geschaeftsdaten(text?: string): string | undefined {
  return text && text !== "---" ? text : undefined;
}

function matchStatus(code: string): ViesMatch {
  switch (code) {
    case "1":
      return "VALID";
    case "2":
      return "INVALID";
    case "3":
      return "NOT_PROCESSED";
    default:
      throw new Error("Unbekannter VIES-Match-Code");
  }
}

function ergaenzeAbgleich(antwort: NonNullable<ReturnType<typeof kind>>, ergebnis: Registerantwort) {
  const abgleich: Partial<Record<keyof Haendler, ViesMatch>> = {};
  for (const name of feldnamen) {
    const xmlName = haendlerFelder[name];
    const wert = geschaeftsdaten(feld(antwort, xmlName));
    if (name === "rechtsform" && wert && !rechtsformMuster.test(wert)) continue;
    if (wert) ergebnis[name] = wert;
    const match = feld(antwort, `${xmlName}Match`);
    if (match !== undefined) abgleich[name] = matchStatus(match);
  }
  if (Object.keys(abgleich).length) ergebnis.abgleich = abgleich;
  const kennung = feld(antwort, "requestIdentifier");
  if (kennung === undefined) throw new Error("Fehlende VIES-Abfragekennung");
  if (kennung && kennung !== "---") ergebnis.kennung = kennung;
}

function registerantwort(body: ReturnType<typeof leseBody>, operation: Operation, uid: ViesUid): Registerantwort {
  const antwort = kind(body, `${operation}Response`, VIES_NS);
  if (!antwort || feld(antwort, "countryCode") !== uid.land || feld(antwort, "vatNumber") !== uid.nummer) {
    throw new Error("VIES-Antwort passt nicht zur Anfrage");
  }
  const valid = feld(antwort, "valid");
  if (valid !== "true" && valid !== "false" && valid !== "0" && valid !== "1") {
    throw new Error("Ungültiges VIES-Ergebnis");
  }
  const ergebnis: Registerantwort = {
    status: valid === "true" || valid === "1" ? "gueltig" : "ungueltig",
    uid,
    abfragedatum: abfragedatum(feld(antwort, "requestDate")),
  };
  const erweitert = operation === "checkVatApprox";
  const anschrift = geschaeftsdaten(feld(antwort, erweitert ? "traderAddress" : "address"));
  if (anschrift) ergebnis.anschrift = anschrift;
  if (erweitert) {
    ergaenzeAbgleich(antwort, ergebnis);
  } else {
    const name = geschaeftsdaten(feld(antwort, "name"));
    if (name) ergebnis.name = name;
  }
  return ergebnis;
}

async function auswerten(antwort: Response, operation: Operation, uid: ViesUid, signal: AbortSignal): Promise<ViesErgebnis> {
  const httpFehler: NichtPruefbar = {
    ...nichtPruefbar("http", antwort.status === 408 || antwort.status === 429 || antwort.status >= 500),
    httpStatus: antwort.status,
  };
  try {
    const body = leseBody(await leseXml(antwort, signal));
    const fehler = kind(body, "Fault", SOAP_NS);
    if (fehler) return fault(feld(fehler, "faultstring", ""));
    return antwort.ok ? registerantwort(body, operation, uid) : httpFehler;
  } catch (error) {
    if (error === LESEN_UNTERBROCHEN) return nichtPruefbar("netzwerk", true);
    return antwort.ok ? nichtPruefbar("antwort") : httpFehler;
  }
}

async function sende(operation: Operation, uid: ViesUid, zusatz: string, optionen: ViesOptionen): Promise<ViesErgebnis> {
  const timeoutMs = optionen.timeoutMs ?? 10_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) return nichtPruefbar("konfiguration");

  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = optionen.signal ? AbortSignal.any([optionen.signal, timeout]) : timeout;
  const abbruchErgebnis = () => (optionen.signal?.aborted ? nichtPruefbar("abgebrochen") : nichtPruefbar("timeout", true));
  if (signal.aborted) return abbruchErgebnis();

  const fetch = optionen.fetch ?? globalThis.fetch;
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' },
    credentials: "omit",
    redirect: "error",
    body: anfrage(operation, uid, zusatz),
    signal,
  };
  return new Promise<ViesErgebnis>((resolve, reject) => {
    const abbrechen = () => resolve(abbruchErgebnis());
    signal.addEventListener("abort", abbrechen, { once: true });
    void Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        // Nur eine Ablehnung des Fetch-Promises gilt hier als Transportfehler.
        return fetch(ENDPUNKT, init).then(
          (antwort) => auswerten(antwort, operation, uid, signal),
          () => nichtPruefbar("netzwerk", true),
        );
      })
      .then(
        (ergebnis) => resolve(signal.aborted ? abbruchErgebnis() : ergebnis),
        (fehler: unknown) => (signal.aborted ? resolve(abbruchErgebnis()) : reject(fehler)),
      )
      .finally(() => signal.removeEventListener("abort", abbrechen));
  });
}

export async function pruefeUidVies(eingabe: string, optionen: ViesOptionen = {}): Promise<ViesErgebnis> {
  const uid = pruefeUidFormat(eingabe);
  return uid ? sende("checkVat", uid, "", optionen) : { status: "ungueltig", grund: "lokales_format" };
}

export async function pruefeUidViesMitAbgleich(eingabe: string, abgleich: ViesAbgleich, optionen: ViesOptionen = {}): Promise<ViesErgebnis> {
  const uid = pruefeUidFormat(eingabe);
  if (!uid) return { status: "ungueltig", grund: "lokales_format" };
  const eigeneUid = abgleich.eigeneUid === undefined ? undefined : pruefeUidFormat(abgleich.eigeneUid);
  if (eigeneUid === null || (abgleich.rechtsform !== undefined && !rechtsformMuster.test(abgleich.rechtsform))) {
    return nichtPruefbar("abgleich_eingabe");
  }
  const felder = [];
  for (const name of feldnamen) {
    const wert = abgleich[name];
    if (wert === undefined) continue;
    // XML 1.0: zulässige Steuerzeichen und Unicode-Skalarwerte.
    if (!/^[\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]{0,1024}$/u.test(wert)) {
      return nichtPruefbar("abgleich_eingabe");
    }
    felder.push(element(haendlerFelder[name], wert));
  }
  if (eigeneUid) {
    felder.push(element("requesterCountryCode", eigeneUid.land), element("requesterVatNumber", eigeneUid.nummer));
  }
  return sende("checkVatApprox", uid, felder.join(""), optionen);
}
