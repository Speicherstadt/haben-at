# @haben/at-uva

Umsatzsteuervoranmeldung (UVA, Formular U30) aus fertigen Kennzahlen: prüfen, Zahllast und Fälligkeit rechnen, XML für FinanzOnline schreiben. Ohne Datenbank und ohne Bezug auf die App ([haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17)). Beträge sind ganze Cent und werden nie auf volle Euro gekürzt.

- `pruefeU30(u30, heute)`: die Prüfregeln des BMF mit dessen Meldungen und die Wertebereiche der XSD; eine leere Liste heißt, dass nichts gefunden wurde. Nicht prüfbar sind das Umsatzsteuersignal und ob für den Zeitraum schon eine Voranmeldung, eine Festsetzung oder ein Jahresbescheid besteht; das meldet erst das Protokoll von FinanzOnline.
- `u30Xml(u30, paket)`: das XML für den File Upload (`art` U30), eine Erklärung je Paket. Verletzt die Voranmeldung eine Regel, kommen die Fehler statt eines XML zurück. Kennzahlen mit 0 entfallen, außer 000 und 070. Zeichen außerhalb von ASCII stehen als Zeichenreferenz darin, damit der Inhalt in UTF-8 und iso-8859-1 gleich ist.
- `uvaZahllast(betraege)`: positiv ist Zahllast, negativ Überschuss. Übermittelt wird der Betrag nicht, FinanzOnline rechnet selbst.
- `uvaFaelligkeit(zeitraum)`: der 15. des zweitfolgenden Monats, sonst der nächste Tag, der kein Samstag, Sonntag, gesetzlicher Feiertag, Karfreitag oder 24. Dezember ist.
- `uvaRhythmus(jahr, vorjahresumsatz)`: Monat oder Vierteljahr, Grenze 100.000 €.
  - Ohne Vorjahr zählt der voraussichtliche, auf das Jahr hochgerechnete Umsatz (UStR 2000 Rz 2777). Die Funktion erkennt eine Gründung nicht, die Zahl kommt von außen.
  - Weicht der Veranlagungszeitraum vom Kalenderjahr ab, gilt immer der Monat (Rz 2778). Auch das erkennt die Funktion nicht; dann nicht aufrufen.
- `uvaEinreichung(angaben)`: einreichen, interne Voranmeldung oder nichts, Grenze 55.000 €.
  - Umsätze, die nach § 6 Abs. 1 Z 7 bis 28 UStG 1994 steuerfrei sind, bleiben bei dieser Grenze außer Ansatz, bei den 100.000 € nicht.
  - Wer im Zeitraum nur solche Umsätze hat und weder Zahllast noch Überschuss, reicht auch über 55.000 € nichts ein (Rz 2751).
- Vor 2025 antworten beide mit `nicht-unterstuetzt`.

FinanzOnline hat das XML dieses Pakets angenommen: [Test-Übermittlung vom 25.12.2026](https://github.com/Speicherstadt/haben-at/issues/17#issuecomment-8078261236). Das Protokoll in der DataBox lässt sich über die `PAKET_NR` zuordnen, sie sollte deshalb je Übermittlung eindeutig sein.

Nicht enthalten: die Zuordnung von Buchungen zu Kennzahlen (folgt, sobald die Steuerschlüssel für Österreich stehen), die Übermittlung (folgt mit [`@haben/at-finanzonline`](https://github.com/Speicherstadt/haben-at/pull/71)), Zeiträume vor 2022.

## Bei einer Änderung des BMF

Neue Kennzahl oder XSD: `src/kennzahlen.ts` (Wirkung, `ab`), Reihenfolge in `src/xml.ts`, Summen und die Meldung zu neuen Kennzahlen in `src/pruefung.ts`, dazu Adresse und SHA-256 von XSD und Beispiel in `src/xml.test.ts`. Der Rundlauf in `src/xml.test.ts` wird rot, wenn im Beispiel eine Kennzahl steht, die das Paket nicht kennt. Neue Grenzen: `UVA_GRENZEN` in `src/pflicht.ts`.

## Quellen

Geprüft am 25.12.2026. XSD und Beispiel liegen nicht im Repository: Das [Impressum des BMF](https://www.bmf.gv.at/public/impressum.html) erlaubt den Nachdruck nur außer zu kommerziellen Zwecken und keine Bereitstellung auf anderen Websites. `src/xml.test.ts` lädt sie und prüft den SHA-256. Weicht er ab, schlägt der Test fehl; lässt sich eine Datei nicht laden, werden die Prüfungen damit lokal übersprungen, in der CI schlagen sie fehl.

| Was | Quelle |
| --- | --- |
| Aufbau ab 07/2026 | [XSD](https://www.bmf.gv.at/dam/jcr:2e90eb5d-ef76-48a8-922b-dbf62cc2f230/BMF_ERKLAERUNGS_UEBERMITTLUNG_U30_07_2026.xsd), [Beispiel](https://www.bmf.gv.at/dam/jcr:3f623d28-613a-4bdd-90b7-9a62d452ff23/BMF_ERKLAERUNGS_UEBERMITTLUNG_U30_07_2026.xml) und [Allgemeines](https://www.bmf.gv.at/dam/jcr:52749d8a-c16f-4a4f-9fb2-2a8d6441fdb4/BMF_Allgemeines_UVA_07_2026.pdf), Stand 24.04.2026 |
| Aufbau ab 01/2022 | [XSD](https://www.bmf.gv.at/dam/jcr:5deafd50-12d6-4ac3-a9f7-0e234c690db2/BMF_ERKLAERUNGS_UEBERMITTLUNG_U30_01_2022.xsd), Stand 28.09.2021 |
| Prüfregeln | [ab 07/2026](https://www.bmf.gv.at/dam/jcr:4180aed7-d33e-4949-b0ca-5999aaa185c6/BMF_Pruefungen_UVA_ab_07_2026.pdf), Stand 24.04.2026; [ab 01/2022](https://www.bmf.gv.at/dam/jcr:61659322-96da-4788-863f-35ebf0213024/BMF_Pruefungen_UVA_ab_01_2022.pdf), Stand 28.09.2021 |
| Bedeutung der Kennzahlen | Ausfüllhilfen [U 30a 2026](https://formulare.bmf.gv.at/service/formulare/inter-Steuern/pdfd/2026/U30a.pdf) und [U 1a 2026](https://formulare.bmf.gv.at/service/formulare/inter-Steuern/pdfd/2026/U1a.pdf) |
| Vorzeichen von 067 und 090 | BMF, [Entgeltsänderungen in der Umsatzsteuervoranmeldung](https://www.bmf.gv.at/dam/jcr:ca70136e-2995-41e6-8936-ca23e7582b01/Entgeltsaenderungen_in_der_Umsatzsteuervoranmeldung.pdf) |
| Zeitraum und Fälligkeit | [§ 21 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=21), [§ 108](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10003940&Paragraf=108) und [§ 210 BAO](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10003940&Paragraf=210), [§ 7 Arbeitsruhegesetz](https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008541) |
| Randzahlen 2751 und 2776 bis 2778 | [UStR 2000](https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf), Fassung vom 10.12.2025 |
| Grenze von 55.000 € | [Verordnung über die Abstandnahme von Voranmeldungen](https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10005119) |

## Offen

- **065 bei 070 = 0:** Die Bedingung des BMF verlangt nur, dass 070 vorhanden ist, die Meldung steuerbare Erwerbe. Das Paket folgt der Bedingung.
- **Grenze von 55.000 €:** Nach Rz 2751 bleiben die befreiten Umsätze nur außer Ansatz, „sofern sich für den Voranmeldungszeitraum weder eine Vorauszahlung noch ein Überschuss ergibt“. Die Verordnung kennt diese Einschränkung nicht; das Paket folgt der Verordnung.
- **Vorzeichen von 063:** wie 067 angenommen. Das BMF nennt für beide ein frei wählbares Vorzeichen, ein Rechenbeispiel gibt es nur für 067.
- **Centdifferenzen:** `uvaZahllast` rechnet die Steuer aus der Summe je Kennzahl. Die gebuchte Steuer ist je Beleg gerundet und kann um Cent abweichen; wie das behandelt wird, ist in [haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17) offen.
- **Laufender Zeitraum:** In der Liste des BMF steht als Bedingung „ZRBIS > lfd. Monat“, die Meldung dazu verlangt einen Zeitraum vor dem laufenden. Das Paket folgt der Meldung.
- **Umlaute in der Kundeninfo und Berichtigung:** ob FinanzOnline die Zeichenreferenzen richtig zurückgibt, zeigt eine Test-Übermittlung nicht, weil die Kundeninfo in ihrem Protokoll fehlt. Wie eine Berichtigung übermittelt wird, ist nicht geprüft.
