# UID-Vorprüfung über VIES

`@haben/at-uid` prüft Umsatzsteuer-Identifikationsnummern aus der EU und
Nordirland über den öffentlichen VIES-Dienst der EU-Kommission. Der Client
verwendet `checkVat` und `checkVatApprox` über SOAP 1.1 und HTTPS. Beide
Aufrufe kommen ohne Zugangsdaten aus.

```ts
import { pruefeUidFormat, pruefeUidVies, pruefeUidViesMitAbgleich } from "@haben/at-uid";

// Synthetisches Beispiel mit lokalem Transport.
const fetchDemo = async () => new Response("", { status: 503 });
const eingabe = "ATU 0000 0000";
const format = pruefeUidFormat(eingabe); // { uid: "ATU00000000", land: "AT", nummer: "U00000000" }
const ergebnis = await pruefeUidVies(eingabe, { fetch: fetchDemo });
const erweitert = await pruefeUidViesMitAbgleich(eingabe, { name: "Testfirma" }, { fetch: fetchDemo });
```

`normalisiereUid` entfernt Leerraum und innere Trennpunkte, vereinheitlicht
Großschreibung und setzt `GR` zu `EL` um. `pruefeUidFormat` prüft zusätzlich
Länderpräfix und Form ohne Prüfziffern. `XI` steht für Nordirland, `GB` wird
zurückgewiesen. Irische Pluszeichen und Sterne bleiben an der vorgesehenen
Stelle erhalten. Erst der VIES-Aufruf prüft die Registrierung.

- `gueltig` oder `ungueltig` mit `abfragedatum` gibt die Registerantwort
  wieder. Das Datum entspricht dem Kalendertag in der WSDL-Antwort.
  Name, Anschrift und weitere Geschäftsdaten erscheinen, wenn VIES
  sie liefert.
- `ungueltig` mit `grund: "lokales_format"` bezeichnet eine lokal
  abgewiesene UID. `INVALID_INPUT` beim Basisaufruf bezeichnet eine vom
  Dienst abgewiesene Eingabe. Beide Fälle liefern kein Registerergebnis.
- `nicht_pruefbar` enthält den Grund und `erneutVersuchen`. Bei
  vorübergehenden Dienstausfällen oder Parallelitätsgrenzen kann der
  Aufrufer später erneut abfragen. Der Client wiederholt keine Anfrage,
  beendet sie standardmäßig nach zehn Sekunden und akzeptiert ein
  `AbortSignal`. Beim erweiterten Aufruf kann `INVALID_INPUT` auch die
  Abgleichdaten oder die eigene UID betreffen und bleibt daher
  `nicht_pruefbar`.

Der erweiterte Aufruf akzeptiert Name, Rechtsformcode, Straße, PLZ, Ort und
optional `eigeneUid`. Die eigene UID dient zur Zuordnung der Abfrage. Eine
von VIES gelieferte Abfragekennung wird als `kennung` zurückgegeben.
Abgleichwerte sind `VALID`, `INVALID` oder `NOT_PROCESSED`. Fehlende
Abgleichwerte bleiben ausgelassen.

VIES unterstützt einzelne Abfragen im Rahmen innergemeinschaftlicher
Geschäfte. Daten und Verfügbarkeit hängen von den nationalen Registern ab.
In Österreich dient VIES der Vorprüfung. Der erforderliche Nachweis aus
FinanzOnline bleibt davon unabhängig.
[EU-WSDL und Nutzungsbedingungen](https://ec.europa.eu/taxation_customs/vies/checkVatService.wsdl)
· [VIES](https://ec.europa.eu/taxation_customs/vies/)
· [UID-Formate](https://www.gov.uk/guidance/vat-on-movements-of-goods-between-northern-ireland-and-the-eu#para1618)
· [USP zum UID-Bestätigungsverfahren](https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/umsaetze-mit-auslandsbezug/umsatzsteuer-identifikationsnummer/uid-bestaetigungsverfahren.html)

Das Paket deckt den VIES-Teil von [#18](https://github.com/Speicherstadt/haben-at/issues/18) ab.
Die Empfänger-UID-Prüfung aus [#84](https://github.com/Speicherstadt/haben-at/pull/84)
in `packages/at` beurteilt die Angaben auf einer österreichischen Rechnung.
Für die Registerabfrage ist `@haben/at-uid` zuständig.

`bun run test packages/at-uid` führt die Tests mit synthetischen Antworten
und eingesetztem Transport aus. Dafür sind weder Internetzugang noch
Datenbank erforderlich.
