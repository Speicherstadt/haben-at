import { nachRc, rufe, type Verbindung } from "./aufruf.ts";
import { type FonErgebnis, RC_ZUGANG, technisch } from "./ergebnis.ts";
import { text } from "./soap.ts";
import { type FonZugang, zugangFehler } from "./zugang.ts";

/**
 * Session-Webservice (BMF, „Session-Webservice“, Stand 06.11.2019): `login(tid, benid, pin, herstellerid)` liefert
 * `id`, `rc` und `msg`, `logout(tid, benid, id)` liefert `rc` und `msg`. Returncodes: 0 ok, -1 Session ungültig oder
 * abgelaufen, -2 Wartung, -3 technischer Fehler, -4 Zugangsdaten ungültig.
 */

/** Form der Session-ID in den Requests der anderen Dienste (fileupload.xsd, databox.xsd, session.xsd beim Logout) */
const SESSION_ID = /^[0-9A-Za-z]{10,24}$/;

/** Meldet an und liefert die Session-ID. Genau ein Request, auch bei rc -4 kein zweiter. */
export async function login(verbindung: Verbindung, zugang: FonZugang): Promise<FonErgebnis<string>> {
  const fehler = zugangFehler(zugang);
  if (fehler) return technisch(`${fehler} Es wurde keine Anmeldung versucht.`);
  const antwort = await rufe(
    verbindung,
    "login",
    [
      ["tid", zugang.tid],
      ["benid", zugang.benid],
      ["pin", zugang.pin],
      ["herstellerid", zugang.herstellerid],
    ],
    { geheim: zugang.pin },
  );
  if (antwort.art === "antwort" && antwort.rc === RC_ZUGANG) return { art: "zugang", msg: antwort.msg };
  return nachRc(antwort, (inhalt) => {
    const id = text(inhalt.id).trim();
    return SESSION_ID.test(id) ? id : null;
  });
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
    { geheim: zugang.pin },
  );
  return nachRc(antwort, () => undefined);
}
