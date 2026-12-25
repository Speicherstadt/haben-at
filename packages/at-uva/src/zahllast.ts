import { type Cents, taxOf } from "@haben/core";
import { gesetzte, istU30Kennzahl, merkmale, type U30Betraege } from "./kennzahlen.ts";

/**
 * Zahllast (positiv) oder Überschuss (negativ), am Formular die Kennzahl 095. Übermittelt wird sie nicht, FinanzOnline
 * rechnet selbst. Die Steuer wird je Kennzahl auf ganze Cent gerundet; die Bemessungsgrundlagen bleiben centgenau.
 */
export function uvaZahllast(betraege: U30Betraege): Cents {
  const unbekannt = Object.keys(betraege).find((kennzahl) => !istU30Kennzahl(kennzahl));
  if (unbekannt !== undefined) throw new RangeError(`Die Kennzahl ${unbekannt} gibt es in der U30 nicht.`);
  return gesetzte(betraege).reduce((bisher, [kennzahl, betrag]) => {
    const { wirkung } = merkmale(kennzahl);
    if (wirkung.art === "bemessung") return bisher + taxOf(betrag, wirkung.satz);
    if (wirkung.art === "steuer") return bisher + betrag;
    return wirkung.art === "vorsteuer" ? bisher - betrag : bisher;
  }, 0);
}
