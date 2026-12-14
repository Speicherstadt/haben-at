import { nachRc, rufe, type Verbindung } from "./aufruf.ts";
import { type FonErgebnis, technisch } from "./ergebnis.ts";
import { type FonZugang, pinVon } from "./zugang.ts";

/**
 * File-Upload-Webservice (BMF, „File-Upload-Webservice“, Stand 04.03.2026): `upload(tid, benid, id, art,
 * uebermittlung, data)` liefert `rc` und `msg`. Returncodes: 0 ok, -1 Session ungültig oder abgelaufen, -2 Wartung,
 * -3 technischer Fehler, -4 Fehlermeldungen vom Parser, -5 keine Berechtigung für diese Art.
 *
 * rc 0 heißt nur, dass FinanzOnline die Daten formal angenommen hat; ob sie eingebracht sind, sagt erst das
 * Übermittlungsprotokoll in der DataBox („Protokoll in Databox“, ebenda Abschnitt 3.2).
 */

/** Arten des Anbringens nach der Aufzählung in fileupload.xsd; die Liste im PDF weicht davon ab (BIL, IVF, JAB) */
export const FON_ARTEN = [
  "U30",
  "JAHR_ERKL",
  "L1",
  "KOM",
  "SB",
  "108",
  "108AB",
  "U13",
  "GIR",
  "RZ",
  "DUE",
  "UEB",
  "FVAN",
  "ZEAN",
  "SBS",
  "KOMU",
  "EUST",
  "TVW",
  "SBZ",
  "VAT",
  "VATAB",
  "BET",
  "LFH",
  "FPH",
  "NOVA",
  "STAB",
  "KA1",
  "KDUEB",
  "UEB_SA",
  "VPDGD",
  "107",
  "107AB",
  "107HW",
  "107HWAB",
  "NOVASB",
  "NOVASBAB",
  "SOER",
  "DIGI",
  "KDX",
  "QUOTE",
] as const;

export type FonArt = (typeof FON_ARTEN)[number];

/** `T` Test, `P` Produktion; Test-Übermittlungen gelten nicht als eingebracht */
export type Uebermittlung = "T" | "P";

export const UPLOAD_ABGEBROCHEN =
  "Keine verlässliche Antwort von FinanzOnline. Ob die Daten angekommen sind, ist unklar: vor einem neuen Versand das Postausgangsbuch oder das Protokoll in der DataBox prüfen.";

/** Zeichen, die XML 1.0 nicht erlaubt (W3C XML 1.0, Abschnitt 2.2, Char); auch in CDATA nicht */
const KEIN_XML_ZEICHEN = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;

/**
 * Ein Upload, ohne Wiederholung: Ohne verlässliche Antwort (Abbruch, HTTP-Fehler, unlesbar) kann die Übermittlung
 * trotzdem angekommen sein. Zeilenenden CR und CRLF im CDATA liest FinanzOnline wie jeder XML-Parser als LF.
 */
export async function upload(
  verbindung: Verbindung,
  zugang: FonZugang,
  id: string,
  art: FonArt,
  uebermittlung: Uebermittlung,
  data: string,
): Promise<FonErgebnis<{ msg: string }>> {
  if (KEIN_XML_ZEICHEN.test(data)) return technisch("Die Daten enthalten ein Zeichen, das XML 1.0 nicht erlaubt (vor dem Aufruf geprüft, nichts gesendet).");
  const antwort = await rufe(
    verbindung,
    "upload",
    [
      ["tid", zugang.tid],
      ["benid", zugang.benid],
      ["id", id],
      ["art", art],
      ["uebermittlung", uebermittlung],
      // „Zu übermittelnde Daten (XML-File lt. BMF-Homepage), eingebettet in einem CDATA-Abschnitt“
      ["data", { cdata: data }],
    ],
    { geheim: pinVon(zugang), unklar: UPLOAD_ABGEBROCHEN },
  );
  return nachRc(antwort, (_inhalt, msg) => ({ msg }));
}
