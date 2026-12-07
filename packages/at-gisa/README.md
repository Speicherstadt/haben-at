# @haben/at-gisa

Prüfung österreichischer Geschäftspartner über die öffentliche GISA-Schnittstelle V2 des BMWET (Gewerbeinformationssystem Austria), ohne Datenbank und ohne Bezug auf die App ([haben-at#2](https://github.com/Speicherstadt/haben-at/issues/2)).

- `gisaClient({ apikey })`: Suche nach Firma (Name, Firmenbuchnummer) oder Person und die Details zu einer GISA-Zahl, per SOAP an `GISA_URL`.
- `pruefeGisaZahl(client, kontakt)`: gefunden, abweichend (Name, Standort, Wortlaut, Gewerbe ruhend oder beendet), nicht gefunden oder nicht prüfbar, mit Zeitpunkt und Rohantwort als Nachweis. Abweichungen sind Vorschläge, das Paket ändert nichts. Verglichen wird als Text ohne Groß- und Kleinschreibung: Steht eine Tür- oder Stiegennummer oder ein Titel nur auf einer Seite, ist das eine Abweichung.
- `pruefeName(client, suche)`: Treffer als Kandidaten; mit der GISA-Zahl des gewählten Treffers prüft danach `pruefeGisaZahl`.

Die Schnittstelle braucht einen API-Key, den eine Person mit ID Austria unter <https://www.gisa.gv.at/sst-Neuausstellung> beantragt. Er ist kostenlos, gilt ein Jahr, und jede Person hat nur einen. Laut Nutzungsbedingungen dient die Schnittstelle nur der Validierung, nicht für Massenabfragen. Technische Dokumentation, XML-Struktur und Beispiele stehen auf der [Seite des BMWET](https://www.bmwet.gv.at/Themen/Unternehmen/GISA_Gewerbeinformationssystem/GISA_Schnittstelle.html).

Nicht enthalten: amtssignierte Auszüge als PDF, ausländische Versicherungs- und Kreditvermittler (VKR), Kataloge der Gewerbeschlüssel und Gewerbearten.
