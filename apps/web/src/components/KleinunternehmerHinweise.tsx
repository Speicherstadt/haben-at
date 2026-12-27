import { formatEuro, umsatzgrenzeNahe } from "@haben/core";
import { Link } from "@tanstack/react-router";
import type { kleinunternehmerStand } from "../server/modules/auswertungen/index.ts";
import { land } from "../lib/land.ts";

export function KleinunternehmerHinweise({ stand }: { stand: Awaited<ReturnType<typeof kleinunternehmerStand>> }) {
  const { aktuell, vorjahr, jahr, gruendungsjahr, naheAktuell, vorjahresgrenzeUeberschritten, jahresgrenze, vorjahresgrenze } = stand;
  const naheFolgejahr = umsatzgrenzeNahe(aktuell.netto, vorjahresgrenze);
  if (!naheAktuell && !naheFolgejahr && !vorjahresgrenzeUeberschritten) return null;
  const ungeklaert = aktuell.ungeklaert || vorjahr.ungeklaert;
  // Haben AT (haben-at#87): Grenze 55.000 € auch im Gründungsjahr, die Befreiung entfällt erst über der Toleranz
  const toleranzgrenze = "toleranzgrenze" in stand ? stand.toleranzgrenze : null;
  return (
    <section className="banner banner-warn" aria-label="Umsatzgrenzen für Kleinunternehmer">
      <div>
        <strong>Umsatzgrenzen nach {land.inland === "AT" ? "§ 6 Abs. 1 Z 27 UStG" : "§ 19 UStG"}</strong>
        <ul className="banner-list">
          {vorjahresgrenzeUeberschritten && (
            <li>
              {jahr - 1} laut Buchungen vereinnahmt: {formatEuro(vorjahr.netto)}. Lag dein Gesamtumsatz im Vorjahr über {formatEuro(vorjahresgrenze)}, entfällt
              die Kleinunternehmerregelung ab dem 1. Januar {jahr}. Dann nimm in den{" "}
              <Link to="/einstellungen" search={{ bereich: "firma" }} hash="company-tax">
                Firmendaten
              </Link>{" "}
              den Haken „Kleinunternehmer nach § 19 UStG“ heraus und trage bei „Regelbesteuerung ab“ den 1. Januar {jahr} ein. Liegen Buchung und Gegenbuchung
              oder Rechnung und Storno samt Leistung ab dem 1. Januar {jahr}, sperren sie den Tag nicht. Gesendete Voranmeldungen sperren ihn weiterhin.
            </li>
          )}
          {(naheAktuell || naheFolgejahr) && (
            <li>
              {jahr} laut Buchungen vereinnahmt: {formatEuro(aktuell.netto)}.
            </li>
          )}
          {naheAktuell && (
            <li>
              {toleranzgrenze !== null
                ? aktuell.netto > toleranzgrenze
                  ? `Der gebuchte Betrag liegt über der Toleranzgrenze von ${formatEuro(toleranzgrenze)}. Prüfe, ab welchem Umsatz die Befreiung entfällt.`
                  : aktuell.netto > jahresgrenze
                    ? `Der gebuchte Betrag liegt über der Grenze von ${formatEuro(jahresgrenze)}, aber innerhalb der Toleranz bis ${formatEuro(toleranzgrenze)}. Die Befreiung gilt in diesem Jahr weiter und entfällt ab dem Umsatz, der die Toleranzgrenze überschreitet.`
                    : `Die Grenze liegt bei ${formatEuro(jahresgrenze)}, in diesem Jahr mit Toleranz bis ${formatEuro(toleranzgrenze)}. Die Befreiung entfällt ab dem Umsatz, der die Toleranzgrenze überschreitet.`
                : aktuell.netto > jahresgrenze
                  ? `Der gebuchte Betrag liegt über der Grenze ${gruendungsjahr ? "im Gründungsjahr" : "für das laufende Jahr"} von ${formatEuro(jahresgrenze)}. Prüfe, ab welchem Umsatz die Befreiung entfällt.`
                  : `Die Grenze ${gruendungsjahr ? "im Gründungsjahr" : "für das laufende Jahr"} liegt bei ${formatEuro(jahresgrenze)}. Die Befreiung entfällt ab dem Umsatz, der sie überschreitet.`}
            </li>
          )}
          {naheFolgejahr && (
            <li>
              Für die Kleinunternehmerregelung im Jahr {jahr + 1} darf dein Gesamtumsatz im Jahr {jahr} höchstens {formatEuro(vorjahresgrenze)} betragen.
              {aktuell.netto > vorjahresgrenze && " Laut Buchungen liegst du bereits darüber."}
            </li>
          )}
          {ungeklaert && <li>Prüfe steuerfreie Erlöse und uneindeutige Importzahlungen separat, soweit sie auf deine Buchungen zutreffen.</li>}
          <li>Wenn du Anlagen verkauft hast, prüfe den Betrag. Als normale Rechnung erfasste Anlagenverkäufe können enthalten sein.</li>
        </ul>
      </div>
    </section>
  );
}
