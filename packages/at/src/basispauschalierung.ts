import type { Cents } from "@haben/core";
import { BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT } from "./basispauschalierung-saetze.ts";

/**
 * Umsatz des vorangegangenen Wirtschaftsjahres für den einzelnen Betrieb ohne Umsatzsteuer, abgegrenzt nach § 125 BAO. Ein
 * Vorjahr, in dem die Tätigkeit nicht das ganze Jahr ausgeübt wurde, wird nicht hochgerechnet (EStR 2000 Rz 4102 und 4103).
 * https://findok.bmf.gv.at/findok/iwg/84/84275/84275.1.pdf#page=31
 */
export type BasispauschalierungVorjahrAT =
  | { art: "bestaetigt"; umsatz: Cents }
  /** Im Veranlagungsjahr neu eröffnet, daher kein Vorjahresumsatz. */
  | { art: "neugruendung" }
  /** Im Veranlagungsjahr etwa durch Kauf übernommen, daher kein eigener Vorjahresumsatz. */
  | { art: "einzelrechtsnachfolge" }
  /** Im Veranlagungsjahr etwa durch Erbschaft übernommen: Umsatz des letzten vollen Wirtschaftsjahres des Rechtsvorgängers. */
  | { art: "gesamtrechtsnachfolge"; umsatz: Cents }
  /** Auch bei Gesamtrechtsnachfolge schon im Vorjahr: Rz 4103 sagt nicht, wessen Umsatz dann zählt. */
  | { art: "unbekannt" };

export type BasispauschalierungUmsatzgrenzePruefungAT =
  | { status: "eingehalten" | "ueberschritten"; rechtsstand: number; umsatzgrenze: Cents }
  | { status: "grenze-gilt-nicht"; rechtsstand: number; grund: "neugruendung" | "einzelrechtsnachfolge" }
  | { status: "klaerungsbedarf"; grund: "vorjahr" }
  | { status: "rechtsstand-nicht-unterstuetzt" }
  | { status: "ungueltige-eingabe"; feld: "jahr" | "vorjahr.art" | "vorjahr.umsatz" };

/**
 * Prüft für ein Veranlagungsjahr nur die Umsatzgrenze der Basispauschalierung (§ 17 Abs. 2 Z 2 EStG 1988). „Eingehalten“
 * heißt nicht, dass die Pauschalierung zulässig ist: Buchführung und Sperrfrist (Abs. 2 Z 1 und Abs. 3) prüft die Funktion nicht.
 */
export function pruefeBasispauschalierungUmsatzgrenzeAT({
  jahr,
  vorjahr,
}: {
  jahr: number;
  vorjahr: BasispauschalierungVorjahrAT;
}): BasispauschalierungUmsatzgrenzePruefungAT {
  if (!Number.isSafeInteger(jahr)) return { status: "ungueltige-eingabe", feld: "jahr" };
  const stand = BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.find((rechtsstand) => rechtsstand.jahr === jahr);
  if (!stand) return { status: "rechtsstand-nicht-unterstuetzt" };

  switch (vorjahr.art) {
    case "bestaetigt":
    case "gesamtrechtsnachfolge":
      if (!Number.isSafeInteger(vorjahr.umsatz) || vorjahr.umsatz < 0) return { status: "ungueltige-eingabe", feld: "vorjahr.umsatz" };
      return {
        status: vorjahr.umsatz <= stand.umsatzgrenze ? "eingehalten" : "ueberschritten",
        rechtsstand: jahr,
        umsatzgrenze: stand.umsatzgrenze,
      };
    case "neugruendung":
    case "einzelrechtsnachfolge":
      return { status: "grenze-gilt-nicht", rechtsstand: jahr, grund: vorjahr.art };
    case "unbekannt":
      return { status: "klaerungsbedarf", grund: "vorjahr" };
    default:
      return { status: "ungueltige-eingabe", feld: "vorjahr.art" };
  }
}
