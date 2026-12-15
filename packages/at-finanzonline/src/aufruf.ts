import { type FonErgebnis, type FonFehler, RC_OK, RC_TECHNISCH, RC_WARTUNG, technisch } from "./ergebnis.ts";
import { FON_AKTIONEN, FON_DIENSTE, type FonAktion, type Feldwert, type Knoten, leseAntwort, umschlag, xmlText } from "./soap.ts";

export interface Verbindung {
  fetch: typeof globalThis.fetch;
  timeoutMs: number;
}

export type Antwort = { art: "antwort"; rc: number; msg: string; inhalt: Knoten };

export const NICHT_ERREICHBAR = "FinanzOnline ist nicht erreichbar.";
const UNLESBAR = "Die Antwort von FinanzOnline lässt sich nicht lesen.";

/** Ersetzt ein Geheimnis (die PIN), falls FinanzOnline den Request in einer Meldung wiedergibt */
export function schwaerze(wert: string, geheim: string | undefined): string {
  if (!geheim) return wert;
  return wert.replaceAll(geheim, "***").replaceAll(xmlText(geheim), "***");
}

// FinanzOnline antwortet in UTF-8 (File-Upload-Webservice, Abschnitt 2); den Zeichensatz aus `Content-Type` liest der
// Client bewusst nicht aus. Ein Dekodierfehler heißt: anders kodiert. Dann gilt die Antwort als unlesbar statt sie
// halb richtig weiterzugeben, denn eine so zurückgegebene PIN mit Umlaut fände das Schwärzen nicht.
function utf8(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

async function sende(verbindung: Verbindung, aktion: FonAktion, body: string): Promise<{ status: number; text: string | null } | null> {
  try {
    const antwort = await verbindung.fetch(FON_DIENSTE[FON_AKTIONEN[aktion].dienst].url, {
      method: "POST",
      // SOAP 1.1: SOAPAction aus der WSDL (soap:operation), in Anführungszeichen wie im Beispiel des File-Upload-Webservice
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${aktion}"` },
      body,
      // Eine Umleitung schickte den POST samt PIN an eine andere Adresse; die Endpunkte stehen fest in der WSDL
      redirect: "error",
      signal: AbortSignal.timeout(verbindung.timeoutMs),
    });
    // Auch das Lesen kann an der Zeitgrenze oder einem Abbruch der Verbindung scheitern
    return { status: antwort.status, text: utf8(await antwort.arrayBuffer()) };
  } catch {
    // Die Meldung von fetch wird nicht weitergegeben: Sie könnte Teile des Requests enthalten, beim Login die PIN
    return null;
  }
}

/**
 * Ein Aufruf ohne Wiederholung. Nur eine Antwort mit HTTP 2xx gilt; ein SOAP-Fault kommt auch mit HTTP 500. Was die
 * Returncodes bedeuten, entscheidet der Dienst. `geheim` (die PIN) wird aus Fault und Meldung entfernt, bei jedem
 * Dienst, nicht nur beim Login. `unklar` ersetzt den Text, wenn keine verlässliche Antwort kommt: kein Response, ein
 * HTTP-Fehler ohne Fault oder eine unlesbare Antwort. `faultText` ersetzt den Text eines Faults ganz,
 * `auchBeiHttpFehler` lässt einen Returncode auch mit HTTP-Fehler gelten.
 */
export async function rufe(
  verbindung: Verbindung,
  aktion: FonAktion,
  felder: [string, Feldwert][],
  { geheim, unklar, faultText, auchBeiHttpFehler }: { geheim?: string; unklar?: string; faultText?: string; auchBeiHttpFehler?: number } = {},
): Promise<Antwort | FonFehler> {
  const empfangen = await sende(verbindung, aktion, umschlag(aktion, felder));
  if (!empfangen) return technisch(unklar ?? NICHT_ERREICHBAR);
  if (empfangen.text === null) return technisch(unklar ?? UNLESBAR);
  const gelesen = leseAntwort(empfangen.text, aktion);
  if (gelesen.art === "fault") return technisch(faultText ?? `FinanzOnline meldet einen technischen Fehler: ${schwaerze(gelesen.text, geheim) || "ohne Text"}`);
  const ok = empfangen.status >= 200 && empfangen.status < 300;
  const trotzdem = gelesen.art === "antwort" && gelesen.rc === auchBeiHttpFehler;
  if (!ok && !trotzdem) return technisch(unklar ?? `FinanzOnline antwortet mit HTTP ${empfangen.status}.`);
  if (gelesen.art === "unlesbar") return technisch(unklar ?? UNLESBAR);
  return { ...gelesen, msg: schwaerze(gelesen.msg, geheim) };
}

/** Returncodes, die bei allen Diensten gleich gelten (-2 Wartung, -3 technisch); `daten` liest das Ergebnis bei rc 0 */
export function nachRc<T>(antwort: Antwort | FonFehler, daten: (inhalt: Knoten, msg: string) => T | null): FonErgebnis<T> {
  if (antwort.art !== "antwort") return antwort;
  const { rc, msg, inhalt } = antwort;
  if (rc === RC_WARTUNG) return { art: "wartung", msg };
  if (rc === RC_TECHNISCH) return technisch(`FinanzOnline meldet einen technischen Fehler (rc ${rc}): ${msg || "ohne Text"}`);
  if (rc !== RC_OK) return { art: "fachlich", rc, msg };
  const gelesen = daten(inhalt, msg);
  return gelesen === null ? technisch(UNLESBAR) : { art: "ok", daten: gelesen };
}
