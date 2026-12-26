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
  abgewiesene UID. Der SOAP-Fehler `INVALID_INPUT` bedeutet einen ungültigen
  Ländercode oder eine leere Nummer und ist kein Nachweis für eine
  Nichtregistrierung. Er wird als `nicht_pruefbar` mit `faultCode` ausgegeben.
- `nicht_pruefbar` enthält den Grund und `erneutVersuchen`. Bei
  vorübergehenden Dienstausfällen, Parallelitätsgrenzen oder unterbrochener
  Übertragung kann der Aufrufer später erneut abfragen. Bei HTTP-Erfolg ist
  vollständig empfangenes, fehlerhaftes XML ein Antwortfehler ohne
  Wiederholungshinweis. Der Client wiederholt keine Anfrage,
  beendet sie standardmäßig nach zehn Sekunden und akzeptiert ein
  `AbortSignal`. Beim erweiterten Aufruf kann `INVALID_INPUT` auch die
  Abgleichdaten oder die eigene UID betreffen und bleibt daher
  `nicht_pruefbar`.

Die SOAP-Fehler `GLOBAL_MAX_CONCURRENT_REQ_TIME` und
`MS_MAX_CONCURRENT_REQ_TIME` sind vorübergehend und setzen
`erneutVersuchen: true`. `IP_BLOCKED`, `VAT_BLOCKED` und
`INVALID_REQUESTER_INFO` setzen `erneutVersuchen: false`. Alle fünf liefern
`grund: "soap_fault"` und ihren exakten `faultCode`. Unbekannte Rechtsformcodes
aus `checkVatApprox` und der zugehörige Abgleichwert werden ausgelassen,
ohne ein ansonsten gültiges Registerergebnis zu verwerfen.

Der erweiterte Aufruf akzeptiert Name, Rechtsformcode, Straße, PLZ, Ort und
optional `eigeneUid`. Die eigene UID dient zur Zuordnung der Abfrage. Eine
von VIES gelieferte Abfragekennung wird als `kennung` zurückgegeben.
Abgleichwerte sind `VALID`, `INVALID` oder `NOT_PROCESSED`. Fehlende
Abgleichwerte bleiben ausgelassen.
Bei getesteten österreichischen `checkVatApprox`-Antworten fehlten teilweise
die `...Match`-Felder; die entsprechenden Einträge entfallen. Fehlen alle,
entfällt auch `abgleich`. Die Beobachtung gilt nur für die getesteten Antworten.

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
Live-Service-Tests decken nur die konkret getesteten Antworten ab; sie
bestätigen nicht das Verhalten aller nationalen VIES-Dienste.
