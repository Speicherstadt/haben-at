import { nachRc, rufe, type Verbindung } from "./aufruf.ts";
import { type FonErgebnis, nichtGesendet, RC_ZUGANG, technisch } from "./ergebnis.ts";
import { text } from "./soap.ts";
import { type FonZugang, pinVon, zugangFehler } from "./zugang.ts";

/**
 * Session-Webservice (BMF, „Session-Webservice“, Stand 06.11.2019): `login(tid, benid, pin, herstellerid)` liefert
 * `id`, `rc` und `msg`, `logout(tid, benid, id)` liefert `rc` und `msg`. Returncodes: 0 ok, -1 Session ungültig oder
 * abgelaufen, -2 Wartung, -3 technischer Fehler, -4 Zugangsdaten ungültig.
 */

/** Form der Session-ID in den Requests der anderen Dienste (fileupload.xsd, databox.xsd, session.xsd beim Logout) */
const SESSION_ID = /^[0-9A-Za-z]{10,24}$/;

/**
 * Meldet an und liefert die Session-ID. Ein Request; nur wenn FinanzOnline rc 0 mit einer Session-ID außerhalb der XSD
 * liefert, folgt ein Logout-Versuch mit dieser ID. Nach rc -4 kommt kein weiterer, auch nicht mit HTTP-Fehler.
 */
export async function login(verbindung: Verbindung, zugang: FonZugang): Promise<FonErgebnis<string>> {
  const fehler = zugangFehler(zugang);
  if (fehler) return nichtGesendet(`${fehler} Es wurde keine Anmeldung versucht.`);
  const pin = pinVon(zugang) ?? "";
  const antwort = await rufe(
    verbindung,
    "login",
    [
      ["tid", zugang.tid],
      ["benid", zugang.benid],
      ["pin", pin],
      ["herstellerid", zugang.herstellerid],
    ],
    // Ein Fault beim Login könnte den Request samt PIN in beliebiger Kodierung zurückgeben: nur fester Text
    { geheim: pin, faultText: "FinanzOnline meldet beim Login einen technischen Fehler (SOAP-Fault).", auchBeiHttpFehler: RC_ZUGANG },
  );
  if (antwort.art === "antwort" && antwort.rc === RC_ZUGANG) return { art: "zugang", msg: antwort.msg };
  const id = antwort.art === "antwort" ? text(antwort.inhalt.id).trim() : "";
  // Eine ID mit der PIN darin geht nirgends hin, auch nicht in einen Logout
  if (id.includes(pin)) return technisch("FinanzOnline hat eine unbrauchbare Session-ID geliefert.");
  const ergebnis = nachRc(antwort, () => (SESSION_ID.test(id) ? id : null));
  // rc 0 mit einer ID außerhalb der XSD: Die Session ist womöglich offen, also ein Logout-Versuch mit dieser ID
  if (ergebnis.art === "technisch" && antwort.art === "antwort" && antwort.rc === 0 && id) await logout(verbindung, zugang, id);
  return ergebnis;
}

export async function logout(verbindung: Verbindung, zugang: FonZugang, id: string): Promise<FonErgebnis<undefined>> {
  const antwort = await rufe(
    verbindung,
    "logout",
    [
      ["tid", zugang.tid],
      ["benid", zugang.benid],
      ["id", id],
    ],
    { geheim: pinVon(zugang) },
  );
  return nachRc(antwort, () => undefined);
}
