import { type Cents, kalenderjahrZeitraum } from "@haben/core";
import { pruefeKleinunternehmerAT } from "./kleinunternehmer.ts";
import { KLEINUNTERNEHMER_RECHTSSTAENDE_AT } from "./kleinunternehmer-saetze.ts";

/**
 * Grenzen und Warnungen für den Stand der Kleinunternehmerregelung in Haben AT (haben-at#87), in der Form von
 * `kleinunternehmerStand` in Haben. Haben übergibt den vereinnahmten Umsatz bis heute und den des Vorjahres; er geht
 * als ein grenzrelevanter Umsatz in `pruefeKleinunternehmerAT`. Eine Neugründung im laufenden Jahr hat kein Vorjahr.
 * Für ein Jahr ohne geprüften Rechtsstand bricht die Funktion ab, statt Grenzen zu raten.
 */
export function kleinunternehmerGrenzenAT(eingabe: { jahr: number; gruendungsjahr: boolean; aktuell: Cents; vorjahr: Cents }) {
  const { jahr, gruendungsjahr } = eingabe;
  // ponytail: ein Umsatz je Jahr statt je Leistung; der Einzelstatus je Rechnung braucht Leistungsdaten aus den Rechnungen
  const aktuell = Math.max(0, eingabe.aktuell);
  const ergebnis = pruefeKleinunternehmerAT({
    jahr,
    vorjahr: gruendungsjahr ? { art: "neugruendung" } : { art: "bestaetigt", umsatz: Math.max(0, eingabe.vorjahr) },
    voraussetzungen: "bestaetigt",
    umsaetzeVollstaendig: true,
    umsaetze: aktuell > 0 ? [{ id: "vereinnahmt", leistungsdatum: kalenderjahrZeitraum(jahr).bis, art: "grenzrelevant", grenzbetrag: aktuell }] : [],
  });
  const stand = KLEINUNTERNEHMER_RECHTSSTAENDE_AT.find((rechtsstand) => rechtsstand.jahr === jahr);
  if (ergebnis.status !== "ausgewertet" || !stand) {
    throw new Error(`Haben AT kennt die Kleinunternehmergrenze für ${jahr} nicht (${ergebnis.status}), siehe packages/at/src/kleinunternehmer-saetze.ts.`);
  }
  return {
    naheAktuell: ergebnis.vorwarnschwelleErreicht,
    vorjahresgrenzeUeberschritten: ergebnis.vorjahresgrenzeUeberschritten,
    jahresgrenze: stand.grenze,
    vorjahresgrenze: stand.grenze,
    toleranzgrenze: stand.toleranzgrenze,
  };
}
