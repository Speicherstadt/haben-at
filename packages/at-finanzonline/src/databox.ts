import { nachRc, rufe, type Verbindung } from "./aufruf.ts";
import { type FonErgebnis, nichtGesendet } from "./ergebnis.ts";
import { type Feldwert, type Knoten, knoten, text } from "./soap.ts";
import { type FonZugang, pinVon } from "./zugang.ts";

/**
 * DataBox-Download-Webservice (BMF, „DataBox-Download-Webservice“, Stand 29.10.2026, und databox.xsd).
 *
 * - `getDatabox(tid, benid, id, erltyp, ts_zust_von?, ts_zust_bis?)`: ohne Zeitraum alle ungelesenen Inhalte; mit
 *   Zeitraum gelesene und ungelesene, höchstens 31 Tage zurück und höchstens 7 Tage je Aufruf. `erltyp` ist in der XSD
 *   Pflicht, darf aber leer sein (minLength 0): dann alle Arten.
 * - `getDataboxEntry(tid, benid, id, applkey)`: das Dokument Base64-codiert. „Ab diesem Zeitpunkt gilt der
 *   DataBoxEintrag als gelesen“, auch für andere Programme und das Portal.
 *
 * Returncodes: 0 ok, -1 Session ungültig oder abgelaufen, -2 Wartung, -3 technischer Fehler, -4 ts_zust_von und
 * ts_zust_bis müssen angegeben werden, -5 ts_zust_von liegt mehr als 31 Tage zurück, -6 ts_zust_bis liegt mehr als
 * 7 Tage nach ts_zust_von. Was davon schon vorher feststeht, prüft das Paket selbst, schickt keinen Request und
 * meldet es als technischen Fehler wie jeden Wert, den es vorher ablehnt.
 */

/** Arten des DataBox-Inhalts (PDF, Abschnitt 3.2 und 6), etwa `P` Protokolle, `B` Bescheide, `M` Mitteilungen */
export type Erltyp = "AE" | "AF" | "AK" | "AZ" | "B" | "DL" | "E" | "EU" | "FB" | "GM" | "I" | "KG" | "M" | "P" | "QL" | "SS";

/** Ein Eintrag der Liste; die Namen wie im Typ databoxListEntry der XSD */
export interface DataboxEintrag {
  stnr: string;
  name: string;
  /** Leer beim Protokoll vieler Arten, auch der UVA (`U30`): nach `erltyp` `P` suchen, nicht nach der Art */
  anbringen: string;
  zrvon: string;
  zrbis: string;
  datbesch: string;
  erltyp: string;
  fileart: string;
  /** Zeitpunkt der Zustellung, unverändert von FinanzOnline: mit Zone, etwa `2026-12-07T05:42:48.066+01:00` */
  ts_zust: string;
  /** Dokumentschlüssel für `getDataboxEntry` */
  applkey: string;
  filebez: string;
  /** leer = ungelesen, `1` = gelesen */
  status: string;
  /** Langtext, wenn `anbringen` gefüllt ist */
  betreff: string | null;
}

export interface DataboxFilter {
  erltyp?: Erltyp;
  /** Beginn des Zeitraums der Zustellung; ohne `von` und `bis` kommen nur ungelesene Inhalte */
  von?: Date;
  bis?: Date;
}

const TAG_MS = 86_400_000;
export const DATABOX_TAGE_ZURUECK = 31;
/**
 * Puffer an der 31-Tage-Grenze: 5 Minuten, weil FinanzOnline mit seiner eigenen Uhr prüft, wenn der Request ankommt,
 * und ohne Millisekunden gesendet wird; dazu 1 Stunde, falls es 31 Tage auf der Uhr statt in Stunden rechnet und eine
 * Zeitumstellung dazwischen liegt.
 */
const PUFFER_MS = 65 * 60_000;
export const DATABOX_TAGE_JE_AUFRUF = 7;

export type Zeitfenster = { art: "ungelesen" } | { art: "abschnitte"; abschnitte: { von: Date; bis: Date }[] } | { art: "fehler"; text: string };

const VORHER_GEPRUEFT = "(vor dem Aufruf geprüft, nichts gesendet)";

/**
 * Zerlegt einen Zeitraum in Abschnitte von knapp 7 Tagen. Ein Zeitraum, der weiter als 31 Tage (weniger 1 Stunde
 * und 5 Minuten Puffer) zurückreicht, wird abgelehnt statt still gekürzt: Wer das Protokoll einer älteren Übermittlung
 * sucht, soll es merken. Ein Ende in der Zukunft gilt als jetzt, später zugestellt ist noch nichts.
 */
export function zeitfenster({ von, bis }: Pick<DataboxFilter, "von" | "bis">, jetzt: Date): Zeitfenster {
  if (!von && !bis) return { art: "ungelesen" };
  if (Number.isNaN(jetzt.getTime())) return { art: "fehler", text: `Die Uhr liefert keinen gültigen Zeitpunkt ${VORHER_GEPRUEFT}.` };
  if (!von || !bis) return { art: "fehler", text: `Für einen Zeitraum braucht es Beginn und Ende ${VORHER_GEPRUEFT}.` };
  // Bewusst gekürzt statt abgelehnt: Ein Ende in der Zukunft gilt als jetzt. Zustellungen aus der Zukunft gibt es nicht,
  // die Abfrage liefert also dasselbe Ergebnis; ohne Kürzung entstünden aber für jeden Tag bis zum Ende unnötige
  // Abschnitte (ein Ende im Jahr 2100 wären Tausende Aufrufe). Ein Fehler würde nur Aufrufer bestrafen, die „bis heute“
  // großzügig angeben.
  const ende = new Date(Math.min(bis.getTime(), jetzt.getTime()));
  if (Number.isNaN(von.getTime()) || Number.isNaN(bis.getTime()) || von > ende) {
    return { art: "fehler", text: `Der Beginn des Zeitraums muss ein Zeitpunkt vor dem Ende und nicht in der Zukunft sein ${VORHER_GEPRUEFT}.` };
  }
  if (von.getTime() < jetzt.getTime() - DATABOX_TAGE_ZURUECK * TAG_MS + PUFFER_MS) {
    return { art: "fehler", text: `Der Zeitraum darf höchstens ${DATABOX_TAGE_ZURUECK} Tage zurückreichen ${VORHER_GEPRUEFT}.` };
  }
  // Die Zeitpunkte gehen ohne Zone als österreichische Zeit hinaus. Über die Umstellung auf Sommerzeit wären 7 Tage
  // gemessen 7 Tage und 1 Stunde auf der Uhr; mit einer Stunde weniger bleibt jeder Abschnitt in beiden Lesarten bei höchstens 7 Tagen
  const schritt = DATABOX_TAGE_JE_AUFRUF * TAG_MS - 3_600_000;
  const anzahl = Math.max(1, Math.ceil((ende.getTime() - von.getTime()) / schritt));
  const abschnitte = Array.from({ length: anzahl }, (_, i) => ({
    von: new Date(von.getTime() + i * schritt),
    bis: new Date(Math.min(von.getTime() + (i + 1) * schritt, ende.getTime())),
  }));
  return { art: "abschnitte", abschnitte };
}

const WIEN = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Vienna",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** „Zeitpunkt in der Form YYYY-MM-DDThh:mm:ss“ (PDF, Abschnitt 3.2), ohne Zone; angenommen wird österreichische Zeit */
export function zeitpunkt(datum: Date): string {
  const teil = Object.fromEntries(WIEN.formatToParts(datum).map((t) => [t.type, t.value]));
  return `${teil.year}-${teil.month}-${teil.day}T${teil.hour}:${teil.minute}:${teil.second}`;
}

const STUNDE_MS = 3_600_000;
/** Abstand der österreichischen Uhr zu UTC in Millisekunden */
const versatz = (d: Date) => Date.parse(`${zeitpunkt(d)}Z`) - (d.getTime() - (d.getTime() % 1000));

/**
 * Ein Abschnitt als Uhrzeit. Bei der Umstellung auf Winterzeit gibt es eine Stunde zweimal (in Österreich 02:00 bis
 * 02:59). Liegt sie im Abschnitt, wird sie ganz abgefragt: Sonst fehlte eine Zustellung im zweiten Durchlauf vor der
 * Uhrzeit des Beginns, oder das Ende läge vor dem Beginn. Es kommen dann auch Zustellungen aus dem anderen Durchlauf
 * derselben Stunde, keine fehlt.
 */
export function aufDerUhr({ von, bis }: { von: Date; bis: Date }): { von: string; bis: string } {
  const beginn = zeitpunkt(von);
  const ende = zeitpunkt(bis);
  if (versatz(von) <= versatz(bis)) return { von: beginn, bis: ende };
  // Die Umstellung liegt auf einer vollen Stunde UTC; der Abschnitt hat höchstens 7 Tage, also höchstens 169 Stunden
  const ersteStunde = Math.ceil(von.getTime() / STUNDE_MS) * STUNDE_MS;
  const stunden = Array.from({ length: Math.ceil((bis.getTime() - ersteStunde) / STUNDE_MS) + 1 }, (_, i) => new Date(ersteStunde + i * STUNDE_MS));
  const umstellung = stunden.find((s) => versatz(s) !== versatz(von)) ?? bis;
  const doppelt = zeitpunkt(umstellung).slice(0, 13);
  return { von: beginn < `${doppelt}:00:00` ? beginn : `${doppelt}:00:00`, bis: ende > `${doppelt}:59:59` ? ende : `${doppelt}:59:59` };
}

function eintrag(k: Knoten): DataboxEintrag | null {
  const applkey = text(k.applkey).trim();
  if (!applkey) return null;
  return {
    stnr: text(k.stnr),
    name: text(k.name),
    anbringen: text(k.anbringen),
    zrvon: text(k.zrvon),
    zrbis: text(k.zrbis),
    datbesch: text(k.datbesch),
    erltyp: text(k.erltyp),
    fileart: text(k.fileart),
    ts_zust: text(k.ts_zust),
    applkey,
    filebez: text(k.filebez),
    status: text(k.status),
    betreff: "betreff" in k ? text(k.betreff) : null,
  };
}

// Bewusst nicht nach der PIN durchsucht: Bei rc 0 sind Liste und Dokumente Nutzdaten des BMF (Bescheide, Protokolle).
// Eine Suche nach der PIN schlüge bei einer Ziffern-PIN auf echte Felder wie `stnr` oder `applkey` an und würde richtige
// Daten verwerfen oder verfälschen; Dokumente als Base64 ließen sich gar nicht sinnvoll schwärzen. Empfänger der PIN ist
// FinanzOnline selbst. Geschwärzt werden nur Meldungen und Faults (aufruf.ts, `schwaerze`).
function liste(inhalt: Knoten): DataboxEintrag[] | null {
  const roh = Array.isArray(inhalt.result) ? inhalt.result : [];
  const eintraege = roh.map((r) => {
    const k = knoten(r);
    return k ? eintrag(k) : null;
  });
  return eintraege.every((e) => e !== null) ? eintraege : null;
}

async function holeListe(
  verbindung: Verbindung,
  zugang: FonZugang,
  id: string,
  erltyp: Erltyp | undefined,
  abschnitt: { von: Date; bis: Date } | undefined,
): Promise<FonErgebnis<DataboxEintrag[]>> {
  const felder: [string, Feldwert][] = [
    ["tid", zugang.tid],
    ["benid", zugang.benid],
    ["id", id],
    ["erltyp", erltyp ?? ""],
    ...(abschnitt
      ? ([
          ["ts_zust_von", aufDerUhr(abschnitt).von],
          ["ts_zust_bis", aufDerUhr(abschnitt).bis],
        ] as [string, Feldwert][])
      : []),
  ];
  return nachRc(await rufe(verbindung, "getDatabox", felder, { geheim: pinVon(zugang) }), liste);
}

/** Liste der DataBox; ein langer Zeitraum geht in Abschnitten, ein Eintrag an der Grenze zweier Abschnitte kommt einmal */
export async function databox(
  verbindung: Verbindung,
  zugang: FonZugang,
  id: string,
  filter: DataboxFilter,
  jetzt: Date,
): Promise<FonErgebnis<DataboxEintrag[]>> {
  const fenster = zeitfenster(filter, jetzt);
  if (fenster.art === "fehler") return nichtGesendet(fenster.text);
  const abschnitte = fenster.art === "ungelesen" ? [undefined] : fenster.abschnitte;
  const gesammelt: DataboxEintrag[] = [];
  for (const abschnitt of abschnitte) {
    const ergebnis = await holeListe(verbindung, zugang, id, filter.erltyp, abschnitt);
    if (ergebnis.art !== "ok") return ergebnis;
    gesammelt.push(...ergebnis.daten);
  }
  return { art: "ok", daten: [...new Map(gesammelt.map((e) => [e.applkey, e])).values()] };
}

function base64(wert: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(wert), (zeichen) => zeichen.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Holt ein Dokument; FinanzOnline markiert es damit als gelesen */
export async function databoxEintrag(verbindung: Verbindung, zugang: FonZugang, id: string, applkey: string): Promise<FonErgebnis<Uint8Array>> {
  const antwort = await rufe(
    verbindung,
    "getDataboxEntry",
    [
      ["tid", zugang.tid],
      ["benid", zugang.benid],
      ["id", id],
      ["applkey", applkey],
    ],
    { geheim: pinVon(zugang) },
  );
  // Genau ein Ergebnis mit Text; leer, doppelt oder verschachtelt ist keine lesbare Antwort
  return nachRc(antwort, (inhalt) => (typeof inhalt.result === "string" && inhalt.result.trim() ? base64(inhalt.result) : null));
}
