import { type Cents, kalenderjahr } from "@haben/core";
import { istKalenderdatum } from "./kilometergeld.ts";

export interface LineareAfaAnlage {
  afaBasis: Cents;
  nutzungsdauer: number;
  /** Tatsächlicher Nutzungsbeginn (JJJJ-MM-TT) oder null bei ausstehender Inbetriebnahme. */
  inbetriebnahme: string | null;
}

export interface LineareJahresAfa {
  afa: Cents;
  restbuchwert: Cents;
}

function kumulierteAfa(basis: bigint, halbjahre: bigint, nutzungsdauerHalbjahre: bigint): bigint {
  if (halbjahre <= 0n) return 0n;
  if (halbjahre >= nutzungsdauerHalbjahre) return basis;
  // Technische Festlegung #32: kumulierte AfA kaufmännisch auf Cent runden.
  // https://github.com/Speicherstadt/haben-at/issues/32
  // Für nicht negative Beträge: einen halben Nenner addieren, dann ganzzahlig teilen.
  return (basis * halbjahre + nutzungsdauerHalbjahre / 2n) / nutzungsdauerHalbjahre;
}

/**
 * Lineare AfA zum Jahresende für ein bewegliches, vollständig und durchgehend betrieblich genutztes Anlagegut
 * im vollen Kalenderwirtschaftsjahr. Das Wirtschaftsgut muss bereits für die reguläre lineare AfA qualifiziert sein.
 * § 7 Abs. 1 EStG 1988 setzt eine erfahrungsgemäße Nutzung durch den Steuerpflichtigen über mehr als ein Jahr voraus.
 * Ein Jahr ist als mathematische Eingabe zulässig und begründet keine steuerliche Anerkennung. Die fachliche
 * Ermittlung und Prüfung der Nutzungsdauer erfolgen vor dem Aufruf.
 * https://ris.bka.gv.at/eli/bgbl/1988/400/P7/NOR40225593 (§ 7 Abs. 1 und 2)
 *
 * `restbuchwert` ist der rechnerisch noch nicht abgeschriebene Teil der übergebenen AfA-Basis.
 * Aufrufer fragen erst ab dem Anschaffungs- oder Herstellungsjahr ab. Der Funktion fehlen das Anschaffungsdatum
 * und der tatsächliche Buchungsstand. Das Ergebnis belegt weder den Anlagenbestand noch vorgenommene Buchungen.
 * Bei ungültigen Eingaben liefert die Funktion `null`.
 */
export function lineareJahresAfa({ afaBasis, nutzungsdauer, inbetriebnahme }: LineareAfaAnlage, jahr: number): LineareJahresAfa | null {
  if (!Number.isSafeInteger(afaBasis) || afaBasis < 0) return null;
  if (!Number.isSafeInteger(nutzungsdauer) || nutzungsdauer < 1) return null;
  if (!Number.isSafeInteger(jahr) || jahr < 1) return null;
  if (inbetriebnahme === null) return { afa: 0, restbuchwert: afaBasis };
  if (!istKalenderdatum(inbetriebnahme) || inbetriebnahme.startsWith("0000-")) return null;

  const startjahr = kalenderjahr(inbetriebnahme);
  if (jahr < startjahr) return { afa: 0, restbuchwert: afaBasis };

  // Bei durchgehender Nutzung bis Jahresende gilt ab Inbetriebnahme im zweiten Halbjahr die halbe Jahres-AfA.
  // § 7 Abs. 2 EStG 1988: https://ris.bka.gv.at/eli/bgbl/1988/400/P7/NOR40225593
  // EStR 2000, Abschnitt 7.1.10, Rz 3126–3129: https://findok.bmf.gv.at/findok/volltext?segmentId=17e85118-430e-4f21-9d3a-b76b494392de
  const halbjahreImErstenJahr = inbetriebnahme.slice(5) < "07-01" ? 2n : 1n;
  const halbjahreBisJahresende = 2n * BigInt(jahr - startjahr) + halbjahreImErstenJahr;
  const nutzungsdauerHalbjahre = 2n * BigInt(nutzungsdauer);
  const basis = BigInt(afaBasis);
  const bisJahresende = kumulierteAfa(basis, halbjahreBisJahresende, nutzungsdauerHalbjahre);
  const bisVorjahresende = kumulierteAfa(basis, halbjahreBisJahresende - 2n, nutzungsdauerHalbjahre);

  return { afa: Number(bisJahresende - bisVorjahresende), restbuchwert: Number(basis - bisJahresende) };
}
