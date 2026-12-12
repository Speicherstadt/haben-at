import { istKalenderdatum } from "./kilometergeld.ts";
import { steuersaetzeAmAT } from "./steuersaetze.ts";

/*
 * Wann bei Sollbesteuerung die Umsatzsteuer einer gewöhnlichen inländischen Leistung entsteht (#38), nach § 19 Abs. 2 Z 1
 * lit. a UStG 1994 idF BGBl. I Nr. 97/2025,
 * https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=19
 *
 * Nur das weicht von Haben ab: Die Steuer entsteht mit Ablauf des Leistungsmonats und verschiebt sich um einen Monat,
 * wenn die Rechnung erst nach dessen Ende ausgestellt ist. Anzahlungen (im Zeitraum der Vereinnahmung) und Ist (nach
 * Zahlung) rechnet Haben wie bisher (haben#2809). Den Satz bestimmt der Tag der Leistung, nicht dieser Monat (#36).
 */

const monatVon = (datum: string) => datum.slice(0, 7);

function folgemonat(monat: string): string {
  const [jahr, m] = monat.split("-").map(Number) as [number, number];
  return m === 12 ? `${jahr + 1}-01` : `${jahr}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Monat (JJJJ-MM), in dem bei Sollbesteuerung die Steuer entsteht: der Leistungsmonat, oder der Folgemonat, wenn die
 * Rechnung erst nach dessen Ende ausgestellt ist. Mehr als einen Monat verschiebt sich nichts, auch wenn die Rechnung noch
 * später oder gar nicht kommt; ohne Rechnung (null) ist es deshalb der Folgemonat, solange im Leistungsmonat keine mehr
 * kommt. Ein solches Ergebnis ist vorläufig und darf nicht festgeschrieben werden, solange der Leistungsmonat läuft.
 * Bei einer Leistung über einen Zeitraum ist `leistungsdatum` deren Ende, der Tag der Ausführung.
 * Null bei ungültigem Datum und vor 2025, wie bei den Steuersätzen (#36).
 */
export function sollMonatAT(leistungsdatum: string, rechnungsdatum: string | null): string | null {
  if (!steuersaetzeAmAT(leistungsdatum) || (rechnungsdatum !== null && !istKalenderdatum(rechnungsdatum))) return null;
  const leistungsmonat = monatVon(leistungsdatum);
  const spaet = rechnungsdatum === null || monatVon(rechnungsdatum) > leistungsmonat;
  return spaet ? folgemonat(leistungsmonat) : leistungsmonat;
}
