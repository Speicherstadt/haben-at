# @haben/at

Österreichische Regeln für Haben AT, ohne Datenbank und ohne Bezug auf die App. Die App nutzt das Paket erst, wenn Haben dafür eine Nahtstelle hat oder die Stelle vorläufig im Fork geändert ist (`.claude/rules/haben-at.md`, „Erst im Fork“).

## Österreich einschalten

`LAND_AT` (`src/land.ts`) ist das Land Österreich für die Nahtstelle `Land` von Haben: Inland, PLZ und eigene UID aus den Ländervorgaben, das Kilometergeld aus `kilometergeldAT`, keine Entfernungspauschale für Wege zur Betriebsstätte, keine deutschen Pauschalen für Homeoffice und Arbeitszimmer und „Einnahmen-Ausgaben-Rechnung“ statt „Anlage EÜR“. `apps/web/src/lib/land.ts` wählt es bei `VITE_HABEN_LAND=AT`, sonst gilt `LAND_DE` ([haben-at#46](https://github.com/Speicherstadt/haben-at/issues/46)).

- **Build und Dev-Server:** `VITE_HABEN_LAND=AT bun run build` oder der Eintrag in `apps/web/.env`; Vite setzt den Wert in Server und Browser fest ein.
- **Bun-CLIs** (`db:umstellung`, `dev:daten`): lesen ihn zur Laufzeit aus der Umgebung oder aus `apps/web/.env`.
- **Vitest:** liest ihn aus der Umgebung oder der `.env` im Hauptordner, nicht aus `apps/web/.env`. Mit `AT` werden Tests von Haben rot, die deutsche Werte erwarten.
- **Container und CI:** Das `Containerfile` reicht die Variable noch nicht durch, die CI setzt sie nicht; beide bleiben deutsch.
- **Neue Felder:** Ein Feld, das Haben in `Land` neu einführt, übernimmt `LAND_AT` aus `LAND_DE`. `src/land.test.ts` schlägt fehl, bis es hier ersetzt oder in `BEWUSST_DEUTSCH` eingetragen ist.

Regelwerte stehen als Daten je Rechtsstand mit Quelle im RIS oder, für die Verwaltungspraxis, in der Findok. Für einen Zeitraum ohne Rechtsstand rechnet das Paket nicht, statt einen anderen Satz zu nehmen.

| Thema | Datei | Issue |
| --- | --- | --- |
| Inland, PLZ der Firmenanschriften und eigene UID | `src/laendervorgaben.ts` | [haben-at#21](https://github.com/Speicherstadt/haben-at/issues/21) |
| Amtliches Kilometergeld nach Fahrtdatum und Fahrzeugart (Pkw, Motorrad, Fahrrad) ab 2025; Strecke in Tausendsteln Kilometer | `src/kilometergeld.ts`, Sätze in `src/kilometergeld-saetze.ts` | [haben-at#14](https://github.com/Speicherstadt/haben-at/issues/14) |
| Anbieter für die Nahtstelle Kilometergeld in Haben (`KilometergeldAnbieter`, [Speicherstadt/haben#2359](https://github.com/Speicherstadt/haben/issues/2359)), über `LAND_AT` eingebunden | `src/kilometergeld-anbieter.ts` | [haben-at#46](https://github.com/Speicherstadt/haben-at/issues/46) |
| Reguläre Steuersätze inländischer Eingangsbelege nach Leistungsdatum: 20, 10 und 13 % ab 2025, 4,9 % ab 1.7.2026, 0 % für Belege ohne Umsatzsteuer | `src/steuersaetze.ts` | [haben-at#36](https://github.com/Speicherstadt/haben-at/issues/36) |
| Dieselben Sätze in der Belegerfassung von Haben, ohne Bestätigung nach dem deutschen § 24 UStG ([Umfang](#steuersätze-am-eingangsbeleg)) | `src/steuersatz-anbieter.ts` | [haben-at#77](https://github.com/Speicherstadt/haben-at/issues/77) |
| Kleinunternehmergrenze je Kalenderjahr mit Vorjahresprüfung und Toleranz | `src/kleinunternehmer.ts`, Werte in `src/kleinunternehmer-saetze.ts` | [haben-at#31](https://github.com/Speicherstadt/haben-at/issues/31) |
| Monat, in dem bei Sollbesteuerung die Umsatzsteuer gewöhnlicher inländischer Leistungen entsteht, mit Verschiebung bei später oder fehlender Rechnung (§ 19 Abs. 2 Z 1 lit. a UStG 1994) | `src/steuerentstehung.ts` | [haben-at#38](https://github.com/Speicherstadt/haben-at/issues/38) |
| Zahlungsabhängiger Vorsteuerabzug bei Istbesteuerung ([§ 12 Abs. 1 Z 1 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=12)): ob die Zahlung Voraussetzung ist, mit Umsatzgrenze und Ausnahmen, und die Vorsteuer je Zahlungsmonat; die Einbindung folgt mit [haben-at#44](https://github.com/Speicherstadt/haben-at/issues/44) | `src/vorsteuer-zahlung.ts` | [haben-at#37](https://github.com/Speicherstadt/haben-at/issues/37) |
| Lineare Jahres-AfA und Restbuchwert ab betrieblicher Inbetriebnahme | `src/afa.ts` | [haben-at#32](https://github.com/Speicherstadt/haben-at/issues/32) |
| Nutzungsdauer beweglicher Anlagegüter für die lineare AfA prüfen, Mindestnutzungsdauer bei Pkw und Kombi | `src/nutzungsdauer.ts` | [haben-at#34](https://github.com/Speicherstadt/haben-at/issues/34) |
| GWG-Sofortabschreibung bei Einnahmen-Ausgaben-Rechnung ab 2023 | `src/gwg.ts` | [haben-at#33](https://github.com/Speicherstadt/haben-at/issues/33) |
| Basispauschalierung: Pauschalsätze und Höchstbeträge je Veranlagungsjahr ab 2024, Prüfung der Umsatzgrenze am Vorjahr, Sperrfrist nach einem freiwilligen Wechsel, Berechnung der Betriebsausgabenpauschale, zusätzlich abziehbare Betriebsausgaben, Vergleich mit der Einnahmen-Ausgaben-Rechnung, Angaben dafür aus der EÜR | `src/basispauschalierung.ts`, `src/basispauschalierung-sperrfrist.ts`, `src/betriebsausgabenpauschale.ts`, `src/zusaetzliche-betriebsausgaben.ts`, `src/basispauschalierung-vergleich.ts`, `src/euer-zuordnung.ts`, Werte in `src/basispauschalierung-saetze.ts` | [haben-at#40](https://github.com/Speicherstadt/haben-at/issues/40) |
| Tagesgeld für eintägige betriebliche Inlandsreisen von Selbständigen nach Verwaltungspraxis ab 2025: Zwölftel, Kürzung für Geschäftsessen, Grund bei 0 € oder offener Prüfung | `src/tagesgeld.ts`, Sätze in `src/tagesgeld-saetze.ts` | [haben-at#35](https://github.com/Speicherstadt/haben-at/issues/35) |
| Zuordnung der Ausgabenkategorien und der Erlöse nach Steuersatz zum Kontenrahmen SAF-T des BMF (EKR), je Konto mit Seite im [Handbuch SAF-T AT](https://www.bmf.gv.at/dam/jcr:e72ff5be-25d5-432b-8102-e5a6775c9edd/Handbuch_SAF-T_AT.pdf); ohne eindeutiges Konto offen mit Grund, so auch Erlöse zu 13, 4,9 und 0 % | `src/ekr.ts` | [haben-at#95](https://github.com/Speicherstadt/haben-at/issues/95) |
| Gesetzliche Rechnungsmerkmale gewöhnlicher Inlandsrechnungen, Kleinbetrags- und Kleinunternehmerrechnung, Empfänger-UID (ab 2025) | `src/rechnungsmerkmale.ts`, `src/empfaenger-uid.ts` | [haben-at#39](https://github.com/Speicherstadt/haben-at/issues/39) |
| Gesetzliche Verzugszinsen je Halbjahr und Pauschale für Betreibungskosten ([Umfang](#verzugszinsen-und-betreibungskosten)) | `src/verzugszinsen.ts`, Basiszinssätze in `src/verzugszinsen-saetze.ts` | [haben-at#108](https://github.com/Speicherstadt/haben-at/issues/108) |

Eine neue Ausgabenkategorie in Haben: `src/ekr.test.ts` schlägt fehl, bis sie in `EKR_KATEGORIEN` ein Konto mit Seite im Handbuch oder einen Grund unter `offen` hat. Die Bezeichnungen sind eigene Worte, nicht die des Handbuchs.

Ein neues Jahr beim Kilometergeld: die dann geltende Fassung von § 10 RGV lesen, einen Stand in `KILOMETERGELD_STAENDE` ergänzen oder den letzten verlängern, und die Tests um das Jahr erweitern.

Ein neues Jahr beim Tagesgeld: § 26 Z 4 lit. b EStG 1988 in der dann geltenden Fassung, EStR 2000 Rz 1378 und LStR 2002 Rz 278 bis 314 (Mindestentfernung, Zwölftel, Kürzung für Geschäftsessen) lesen, einen Stand in `TAGESGELD_STAENDE` ergänzen oder den letzten verlängern, und die Tests um das Jahr erweitern.

Ein geänderter oder neuer Steuersatz: § 10 UStG 1994 in der neuen Fassung lesen, beim alten Satz `to` auf den letzten Tag vor dem Stichtag setzen, eine Zeile in `STEUERSAETZE_AT` ergänzen und die Tests um den Stichtag erweitern.

Eine Änderung von § 12 Abs. 1 Z 1 oder § 17 Abs. 1 UStG 1994: die neue Fassung lesen, `QUELLE_12` oder `QUELLE_17` in `src/vorsteuer-zahlung.ts` auf sie setzen und die Tests um den Stichtag erweitern. Eine neue Umsatzgrenze wird wie die Steuersätze eine Tabelle nach Rechtsstand mit `from` und `to`, statt `UMSATZGRENZE_VORSTEUER_AT` zu überschreiben.

## Steuersätze am Eingangsbeleg

Mit `LAND_AT` nimmt die Belegerfassung die Sätze aus `STEUERSAETZE_AT` nach dem Tag der Leistung ([haben-at#77](https://github.com/Speicherstadt/haben-at/issues/77)):

- **Andere Sätze**, etwa ausländische, sind keine Vorsteuer: Buche den Bruttobetrag zu 0 % als Aufwand. Ohne Vorsteuerabzug lässt sich bei einem Beleg in Euro ein solcher Satz buchen.
- **19 % für Jungholz und Mittelberg** (§ 10 Abs. 4 UStG 1994) fehlt noch. Solche Belege nicht zu 0 % buchen, sonst geht die Vorsteuer verloren.
- **Mehrere Sätze an einem Beleg** bucht Haben AT mit einer Vorsteuerzeile je Satz ([Vorsteuer im Journal](#vorsteuer-im-journal)).
- **Leistungen vor 2025** sowie **Reverse Charge und innergemeinschaftlicher Erwerb** bucht Haben AT nicht.
- **Dauerbelege** bieten weiter nur die deutschen Sätze an.

## Vorsteuer im Journal

Jeder Satz der Tabelle mit Vorsteuer hat seinen Schlüssel `VSt:<Basispunkte>`, etwa `VSt:2000` und `VSt:490`, auf „Abziehbare Vorsteuer“ (SKR03 1570, SKR04 1400) ([haben-at#43](https://github.com/Speicherstadt/haben-at/issues/43)). Das Land bestimmt nur, welchen Schlüssel eine Buchung bekommt; gelesen werden die Schlüssel in jedem Land.

- **Altbuchungen** tragen `VStAndere`. Sie bleiben stehen, ihr Satz kommt aus dem Beleg, und Storno und Aufheben buchen sie unverändert gegen. Eine neue Belegbuchung mit `VStAndere` lehnt Haben AT ab; Folgebuchungen zu Altbelegen (Skonto, Zahlung, Freigabe, Erstattung) tragen bei einem Satz der Tabelle `VSt:…`, bei anderen Sätzen weiter `VStAndere`. Gegenbuchungen und der Datenimport dürfen `VStAndere` ebenfalls verwenden.
- **Ein älteres Image** kennt `VSt:…` nicht und zählt solche Zeilen weder in der Voranmeldung noch in der EÜR als Vorsteuer. Das betrifft jede neue Buchung zu einem Satz der AT-Tabelle, auch mit nur einem Satz: Danach nicht auf den alten Stand zurückgehen.

## Österreichische Ländervorgaben

`LANDESVORGABEN_AT` liefert `inland: "AT"`, `firmenPlz` und `eigeneUstId` gemäß `Land`. Eingeschaltet werden sie über `LAND_AT` ([Österreich einschalten](#österreich-einschalten)).

Die Firmenanschrift und die abweichende Postanschrift verwenden dasselbe PLZ-Muster. Es akzeptiert vier Ziffern wie `1010` und `8241` sowie einen leeren Wert. Das Muster prüft nur die Schreibweise. Kontaktanschriften verwenden ihre eigene länderabhängige Validierung. [UPU, Austria, „Postcode type and position“](https://www.upu.int/UPU/media/upu/PostalEntitiesFiles/addressingUnit/autEn.pdf)

Bei der eigenen UID prüft `muster` das kanonische Format `ATU` gefolgt von acht Ziffern. `formatieren` und `fehler(eingabe)` verwenden die Normalisierung aus Haben. Sie schreibt Großbuchstaben und entfernt Leerraum, Punkte, Binde- und Schrägstriche. Aus ` atu 1022 3006 ` wird so `ATU10223006`.

`fehler(eingabe)` liefert `null`, wenn der normalisierte Wert leer ist oder Format und Prüfziffer stimmen. Bei einem Format- oder Prüfzifferfehler liefert die Funktion einen Meldungstext. Die Prüfung gibt keine Auskunft über Vergabe oder aktuelle Gültigkeit. [BMF, UID-Konstruktionsregeln, November 2020, Abschnitt AT](https://www.bmf.gv.at/dam/jcr:d6794f8f-d321-43df-9840-1a841f9bf5dc/BMF_UID_Konstruktionsregeln_Stand_November%202020.pdf#page=1)

## Lineare Jahres-AfA

`lineareJahresAfa(anlage, jahr)` berechnet AfA und Restbuchwert zum Jahresende in Cent. Die Berechnung setzt volle Kalenderwirtschaftsjahre und eine feststehende AfA-Basis voraus. Sie gilt für bewegliche Anlagegüter in vollständiger und durchgehender betrieblicher Nutzung, die bereits steuerlich für die reguläre lineare AfA qualifiziert sind. Aufrufer prüfen die Nutzungsdauer vorher mit `pruefeNutzungsdauerAT` (Abschnitt [Nutzungsdauer](#nutzungsdauer)) und übergeben sie in ganzen Jahren. § 7 Abs. 1 EStG 1988 setzt eine erfahrungsgemäße Nutzung durch den Steuerpflichtigen über mehr als ein Jahr voraus. Ein Jahr ist als mathematische Eingabe zulässig und begründet keine steuerliche Anerkennung. [§ 7 Abs. 1 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P7/NOR40225593)

Die AfA beginnt im hier betrachteten Fall mit der tatsächlichen Inbetriebnahme. Bis einschließlich 30. Juni zählt im ersten Jahr eine volle Jahres-AfA, ab 1. Juli eine halbe. [§ 7 Abs. 2 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P7/NOR40225593) · [EStR 2000, Abschnitt 7.1.10, Rz 3126–3129](https://findok.bmf.gv.at/findok/volltext?segmentId=17e85118-430e-4f21-9d3a-b76b494392de) · [USP zur Abschreibung](https://www.usp.gv.at/themen/steuern-finanzen/steuerliche-gewinnermittlung/weitere-informationen-zur-steuerlichen-gewinnermittlung/betriebseinnahmen-und-ausgaben/abschreibung.html)

`restbuchwert` bezeichnet den rechnerisch noch nicht abgeschriebenen Teil der übergebenen AfA-Basis. Steht die Inbetriebnahme aus (`inbetriebnahme: null`) oder liegt das abgefragte Jahr vor dem Jahr der Inbetriebnahme, liefert die Funktion 0 Cent AfA und die volle AfA-Basis als Restbuchwert. Aufrufer fragen erst ab dem Anschaffungs- oder Herstellungsjahr ab. Der Funktion fehlen das Anschaffungsdatum und der tatsächliche Buchungsstand. Das Ergebnis belegt weder den Anlagenbestand noch vorgenommene Buchungen.

Nach [#32](https://github.com/Speicherstadt/haben-at/issues/32) ist die Jahres-AfA die Differenz der bis zum jeweiligen Jahres- und Vorjahresende kumulierten, kaufmännisch auf Cent gerundeten Beträge. Die kumulierte AfA ist auf die AfA-Basis begrenzt. Der Restbuchwert erreicht damit spätestens am Ende der Nutzungsdauer 0 Cent.

Bei ungültigen Eingaben liefert die Funktion `null`. Sie verlangt ein gültiges Datum im Format `JJJJ-MM-TT` ab Jahr 1 und sichere Ganzzahlen für Basis, Dauer und Jahr. Eine Nullbasis ergibt 0 Cent AfA und Restbuchwert und ist keine Aussage zur steuerlichen Berechtigung.

Bei der späteren Einbindung sind reguläre AfA und GWG-Sofortabschreibung für dieselben Kosten getrennte Wege. GWG behandelt der Abschnitt [GWG-Sofortabschreibung](#gwg-sofortabschreibung), die Prüfung der Nutzungsdauer der Abschnitt [Nutzungsdauer](#nutzungsdauer).

## Nutzungsdauer

`pruefeNutzungsdauerAT({ anlageart, nutzungsdauer, fahrzeug })` sagt, ob eine geschätzte Nutzungsdauer in ganzen Jahren, bei gebrauchten Gütern die Restnutzungsdauer, als Eingabe für die lineare AfA mit `lineareJahresAfa` taugt. Keine Anlageart gibt eine Dauer vor, auch EDV nicht: Die deutsche Einjahresregel für Computer und Software gilt in Österreich nicht, deutsche AfA-Tabellen sind nur Hilfsmittel für die Schätzung. Die degressive AfA nach § 7 Abs. 1a EStG 1988 prüft die Funktion nicht. [EStR 2000, Rz 3113–3116](https://findok.bmf.gv.at/findok/volltext?segmentId=2b989452-a3e8-4888-bc53-f85ac4bf911e)

Bei der Anlageart `kfz` braucht die Prüfung die Einordnung des Fahrzeugs. Neue Pkw und Kombi haben mindestens acht Jahre, gebrauchte acht Jahre abzüglich der Vornutzung vor der Zuführung zum Anlagevermögen (Differenzmethode, in Halbjahren). Eine Untergrenze mit halbem Jahr erfüllt erst das nächste ganze Jahr. Fahrschulfahrzeuge, Fahrzeuge mit mindestens 80 % gewerblicher Personenbeförderung und andere Fahrzeuge wie Lkw haben keine Untergrenze. [§ 8 Abs. 6 Z 1 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P8/NOR40225594) · [EStR 2000, Rz 3208–3221](https://findok.bmf.gv.at/findok/volltext?segmentId=71e11511-7211-4f92-9563-6b8f8bfc113c)

Das Ergebnis ist `ok: true` mit `methode: "linear"`, der Dauer und `mindestnutzungsdauerHalbjahre` (null ohne Untergrenze), oder `ok: false` mit `grund`, in dieser Reihenfolge: `angaben-fehlen` (`fehlend`: `nutzungsdauer`, `fahrzeugeinordnung`), `unter-mindestnutzungsdauer` oder `nicht-mehrjaehrig` (nur ein Jahr, nach [§ 7 Abs. 1 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P7/NOR40225593) keine AfA). `null` bei ungültiger Eingabe: Dauer keine Ganzzahl ab 1, unbekannte Anlageart oder Einordnung, Einordnung bei einer anderen Anlageart als `kfz`. Den GWG-Sofortabzug prüft die Funktion nicht ([#33](https://github.com/Speicherstadt/haben-at/issues/33)).

## GWG-Sofortabschreibung

Der Aufrufer stellt vorab fest, dass ein abnutzbares, vollständig betrieblich genutztes Anlagegut bei Einnahmen-Ausgaben-Rechnung im Kalenderwirtschaftsjahr vorliegt. `gwgSofortabschreibung(anlage)` berechnet für dieses Wirtschaftsgut die GWG-Zulässigkeit und den Sofortabzug.

Der Aufrufer ordnet die wirtschaftliche Einheit und eine steuerlich schädliche entgeltliche Überlassung vor dem Aufruf fachlich ein. Pro Wirtschaftsgut oder wirtschaftlicher Einheit werden die fachlich ermittelten Nettokosten ohne Umsatzsteuer (`nettokosten`), die zugehörige Umsatzsteuer (`umsatzsteuer`) und der grundsätzlich abzugsfähige Vorsteuerbetrag (`abziehbareVorsteuer`) in ganzen Cent übergeben. Die Funktion berechnet die maßgeblichen Anschaffungs- oder Herstellungskosten (`kosten`) als Nettokosten zuzüglich Umsatzsteuer abzüglich abzugsfähiger Vorsteuer.

Die Grenze beträgt seit 2023 einschließlich 1.000 Euro. Grundsätzlich abzugsfähige Vorsteuer gehört auch bei noch ausstehender Freigabe nicht zur Kostenbasis ([#37](https://github.com/Speicherstadt/haben-at/issues/37)). [§ 13 EStG](https://ris.bka.gv.at/eli/bgbl/1988/400/P13/NOR40241821) · [§ 124b Z 387 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=124b) · [§ 6 Z 11 EStG](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=6)

Zur entgeltlichen Überlassung bestimmte Güter sind ausgeschlossen, soweit die Überlassung steuerlich schädlich ist. Bei ausgeübtem Wahlrecht fällt der Abzug bei E/A-Rechnung ins Zahlungsjahr, unabhängig von der Inbetriebnahme. [EStR Rz 3895–3897](https://findok.bmf.gv.at/findok/volltext?segmentId=82635c96-c216-41ce-a45c-ed88b4bcd843) · [USP/BMF](https://www.usp.gv.at/themen/steuern-finanzen/steuerliche-gewinnermittlung/weitere-informationen-zur-steuerlichen-gewinnermittlung/betriebseinnahmen-und-ausgaben/geringwertige-wirtschaftsgueter.html)

`zahlung.art` beschreibt den Zahlungsstatus.

- `offen`: vollständig unbezahlt, `datum: null`.
- `einmalig`: vollständige Zahlung in einem Vorgang, auch vor der Anschaffung oder Herstellung. `datum` gibt den steuerlich maßgeblichen Geldabfluss im Format `JJJJ-MM-TT` an.
- `teilzahlungen`: mehrere Zahlungen oder eine bereits erfolgte Teilzahlung mit offenem Rest, `datum: null`. Diese Fälle werden bei zulässigem, gewähltem Sofortabzug nicht berechnet.

Bereits bei Leistung der Vorauszahlung muss ernsthaft mit dem betrieblichen Zusammenhang gerechnet werden können. Grund und Höhe der Zahlung müssen wirtschaftlich begründet sein. Für die Berechnung muss der Aufrufer das konkrete betriebliche Anlagegut und seine gesamten maßgeblichen Kosten kennen, die Zahlung eindeutig zuordnen und den tatsächlichen steuerlichen Geldabfluss bestimmen. Mit `sofortabschreibung` gibt er an, ob das Wahlrecht ausgeübt wurde. [EStR Rz 1473](https://findok.bmf.gv.at/findok/volltext?segmentId=af531351-0c63-434c-bb8b-9bdca2368bf5) · [EStR Rz 4623](https://findok.bmf.gv.at/findok/volltext?segmentId=75723e4b-afa1-46ae-be0f-c0682cb9cecb) · [VwGH 22.01.1992, 91/13/0114 zum allgemeinen Abfluss von Vorauszahlungen](https://www.ris.bka.gv.at/Dokumente/Vwgh/JWT_1991130114_19920122X00/JWT_1991130114_19920122X00.html)

Unzugeordnete Beträge und Beträge unter fortbestehender wirtschaftlicher Verfügungsmacht, etwa bloße Zahlungsreservierungen, gelten nicht als qualifizierte Einmalzahlungen. Bei Verwendung eines Guthabens beurteilt der Aufrufer den tatsächlichen steuerlichen Abfluss und die Zuordnung zum konkreten Anlagegut. Die Funktion wertet das Zahlungsmittel nicht selbst aus. [§ 19 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=19) · [EStR Rz 4620–4621](https://findok.bmf.gv.at/findok/volltext?segmentId=75723e4b-afa1-46ae-be0f-c0682cb9cecb)

Eine vollständige Zahlung am 18. Dezember 2026 für eine Anschaffung am 8. Jänner 2027 wird dem Jahr 2026 zugeordnet. [EStR Rz 1473](https://findok.bmf.gv.at/findok/volltext?segmentId=af531351-0c63-434c-bb8b-9bdca2368bf5) · [EStR Rz 4623](https://findok.bmf.gv.at/findok/volltext?segmentId=75723e4b-afa1-46ae-be0f-c0682cb9cecb)

Ein Anlagenobjekt gemäß `GwgAnlage` wird vorausgesetzt. Ungültige Feldwerte ergeben `null` als gesamte Rückgabe.

| Fall | Rückgabewerte |
| --- | --- |
| Anschaffung, Herstellung oder bekannte vollständige Zahlung vor 2023 | `zulaessig: null`, `abzug: null` |
| Grenze überschritten oder steuerlich ausschließende entgeltliche Überlassung | `zulaessig: false`, `abzug: 0` |
| Grundsätzlich zulässig, Sofortabzug nicht gewählt oder Zahlung vollständig offen | `zulaessig: true`, `abzug: 0` |
| Zulässig und gewählt, Zahlungsfall außerhalb des Berechnungsumfangs | `zulaessig: true`, `abzug: null`, `grund: "zahlung-nicht-unterstuetzt"` |
| Zulässig und gewählt, unterstützte vollständige Zahlung | `zulaessig: true`, `abzug` in Cent. Bei positivem Abzugsbetrag enthält `abzugsjahr` das Zahlungsjahr. |

Bei `abzug: 0` oder `abzug: null` ist `abzugsjahr: null`.

Nicht enthalten sind gemischte Nutzung, Einlagen, Vorsteuerberichtigungen und Sonderfälle der Kostenbasis. Eine Buchung oder die Wahl des Abschreibungswegs ist nicht Teil dieser Funktion.

## Österreichische Kleinunternehmergrenze

`pruefeKleinunternehmerAT` wertet die nationale Grenze nach § 6 Abs. 1 Z 27 UStG für **2025 bis 2027** aus. Je Jahr gelten 55.000 € für das Vorjahr und das laufende Jahr und im laufenden Jahr eine Toleranz bis einschließlich 60.500 €. Ein Vorjahresumsatz über 55.000 € schließt die Befreiung ab Jahresbeginn aus. Eine bestätigte Neugründung ohne Vorjahr verwendet dieselben laufenden Grenzen. Für eine Prüfung von 2025 darf der Aufrufer den bestätigten relevanten Umsatz 2024 übergeben. Die Regelwerte und die zeitlich passenden RIS-Fassungen stehen in `src/kleinunternehmer-saetze.ts`. [§ 6 UStG ab 1.1.2025](https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40265466) · [ab 1.7.2025](https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40269912) · [ab 1.1.2026](https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40273856) · [Stand am 1.1.2027](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=6&FassungVom=2027-01-01) · [§ 28 Abs. 64 und 65 UStG](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=28&FassungVom=2025-01-01)

### Eingabe und Ergebnis

- Der Aufrufer bestätigt die Anwendungsvoraussetzungen für das nationale Verfahren im Kalenderjahr und liefert die bis zum Auswertungsstichtag vollständigen Umsätze aller Tätigkeiten desselben Unternehmers. Ein bestätigter Vorjahresumsatz von 0 Cent, eine bestätigte Neugründung und fehlende Vorjahresdaten sind eigene Eingaben. Meldet der Aufrufer eine wirksame Regelbesteuerungsoption, das EU-Verfahren oder einen abweichenden USt-Veranlagungszeitraum, gibt die Funktion `ausserhalb-umfang` mit `grund` zurück. Die Funktion ist aus `@haben/at` exportiert. Die Anbindung an die App, die Rechnungserstellung, die Berechnung konkreter Umsatzsteuerbeträge und die UVA liegen außerhalb dieses Paketschritts. [§ 20 UStG](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=20)
- **Eingabeformat.** Pro ausgeführter Leistung übergibt der Aufrufer genau einen Vorgang mit stabiler, eindeutiger `id`, `art` und dem Feld `leistungsdatum`. Ein angegebenes Datum hat das Format `JJJJ-MM-TT` und liegt im ausgewerteten Jahr. Ein grenzrelevanter Umsatz benötigt einen fachlich ermittelten `grenzbetrag` in sicheren, nichtnegativen ganzen Cent. Steht sein Leistungsdatum auf `null`, ergibt die Jahresauswertung `klaerungsbedarf` mit `grund: "leistungsdatum"`. Bei `nicht-grenzrelevant` ist `null` zulässig.
- **Umsatzklassifizierung.** Anzahlungen ohne eigene Leistung, Teilzahlungen und die Rechnungsstellung erzeugen keinen weiteren Vorgang. Inländische steuerbare Ausgangsumsätze zählen vorbehaltlich der gesetzlichen Ausnahmen. Bestätigte Hilfsgeschäfte, Geschäftsveräußerungen, die in Z 27 genannten Befreiungen, im Ausland steuerbare Ausgangsleistungen, empfangenes Reverse Charge und innergemeinschaftliche Erwerbe sind als `nicht-grenzrelevant` zu kennzeichnen. [§ 6 Abs. 1 Z 27 UStG](https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40273856)
- **Umsatzsteuerbasis.** Bei regulär steuerpflichtigen Umsätzen übergibt der Aufrufer den bestätigten Nettobetrag ohne tatsächlich geschuldete Umsatzsteuer. Bei kleinunternehmerbefreiten Umsätzen zählt das vereinbarte Entgelt ohne Abzug einer fiktiven Umsatzsteuer. Die Ermittlung des Grenzbetrags liegt beim Aufrufer. Unbestätigte Bruttobeträge und irrtümlich ausgewiesene Umsatzsteuer brauchen fachliche Klärung. [§ 4 Abs. 10 UStG](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=4) · [Art. 288 MwStSystRL](https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX%3A32020L0285) · [UStR 2000 Rz 995](https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=331) · [USP zur Umsatzermittlung](https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/weitere-steuertatbestaende-und-befreiungen/kleinunternehmen.html)
- Die Funktion prüft Objekte und Pflichtfelder sowie die zulässigen Arten für Vorjahresdaten, Anwendungsvoraussetzungen und Umsätze zur Laufzeit. Dazu gehören die jeweils benötigten Beträge und Klärungsgründe, die eindeutige ID, das Leistungsdatum und ein optionaler positiver ganzzahliger Tagesrang. `ungueltige-eingabe` meldet einen erkannten Eingabeverstoß mit `feld`. `klaerungsbedarf` meldet fachlich fehlende oder ungeklärte Angaben mit `grund`. Die Funktion beendet den Aufruf beim ersten festgestellten Problem. Ein unbekanntes Vorjahr kann daher einen ungültigen Umsatzbetrag verdecken. Die einzelnen Umsätze werden in Eingabereihenfolge geprüft. Summen- und Rangkonflikte werden erst danach geprüft.
- `umsatzId` ist optional. Haben zwei grenzrelevante Umsätze am selben Tag denselben Rang, lautet die Rückgabe `ungueltige-eingabe` mit `feld: "reihenfolgeAmTag"` und ohne `umsatzId`.
- Am selben Tag bindet `reihenfolgeAmTag` nur die relative Reihenfolge der grenzrelevanten Umsätze mit bekanntem Rang. Ein Umsatz ohne Rang kann an jeder Stelle stehen. Die Funktion vergleicht den Einzelstatus beim frühest- und spätestmöglichen Stand. Ändert sich dadurch mindestens ein Einzelstatus, erhält die Jahresauswertung `klaerungsbedarf` mit dem Grund `reihenfolge`.
- `ausgewertet` enthält Jahresumsatz, rechnerische Abstände zu den Grenzen und die Einzelstatus relevanter Umsätze nach Leistungsdatum. Innerhalb eines Tages kommen zuerst die bekannten Ränge in aufsteigender Folge und danach die Vorgänge ohne Rang in Eingabereihenfolge. Ausgeklammerte Vorgänge stehen am Ende in Eingabereihenfolge. Diese Ausgabeordnung macht keine Aussage zur tatsächlichen Position eines Vorgangs ohne Rang.
- `vorwarnschwelle` gibt 80 % der regulären Grenze des ausgewerteten Rechtsstands in Cent an, bei Bedarf auf den nächsten ganzen Cent aufgerundet. `vorwarnschwelleErreicht` gilt ab einschließlich 44.000 € bei den hinterlegten Rechtsständen. Die implementierte Vorwarnung ist eine Produktfunktion ohne gesetzliche Wirkung.
- `folgejahrVorjahresgrenzeUeberschritten` zeigt, ob die übergebene Summe am Auswertungsstichtag über der regulären Grenze des ausgewerteten Rechtsstands liegt. Bei einer unterjährigen Auswertung kann der Wert im Laufe des Jahres wechseln. Für die tatsächliche Einstufung im Folgejahr braucht es den bestätigten Jahresendstand und den Rechtsstand dieses Folgejahres. Fehlt der Rechtsstand, bleibt der Indikator ein Hinweis auf den ausgewerteten Stand.

Nach UStR 2000 Rz 996, Beispiel 2, erhält der gesamte Umsatz, der bei bestätigtem Grenzbetrag erstmals 60.500 € überschreitet, `keine-ku-befreiung`. Frühere Einzelstatus bleiben erhalten. Spätere relevante Umsätze erhalten ebenfalls `keine-ku-befreiung`. Der Status lässt andere Steuerbefreiungen offen. [UStR 2000 Rz 996, Beispiel 2](https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=332) · [USP zur Toleranzüberschreitung](https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/weitere-steuertatbestaende-und-befreiungen/kleinunternehmen.html)

### Abgrenzung und offene Entscheidungen aus #31

| Sachverhalt | Verhalten in diesem Stand und Stelle für die spätere Anpassung |
| --- | --- |
| Fixpreis und ungeklärte Umsatzsteuer | Fixpreise, bei denen die Behandlung der USt über die Grenzüberschreitung entscheidet, und irrtümlich ausgewiesene USt bleiben Klärungsfälle. Der Aufrufer kennzeichnet einen ungeklärten Fixpreis mit `fixpreis`, eine ungeklärte Einordnung im laufenden Jahr mit `einordnung` und eine ungeklärte USt im Vorjahr mit `tatsaechliche-umsatzsteuer`. |
| Entgeltminderung, Storno und Uneinbringlichkeit | `korrektur` meldet Klärungsbedarf. Die Verarbeitung einer bestätigten Korrektur und ihr Einfluss auf eine bereits eingetretene Überschreitung brauchen eine eigene fachliche Entscheidung. |
| Gleichzeitige oder gleichdatierte Leistungen | `entscheideAmTag` meldet Klärungsbedarf, wenn die unbekannte Reihenfolge die Einzelstatus ändern kann. Regeln für echte Gleichzeitigkeit sind fachlich abzustimmen. |
| Abweichendes Wirtschaftsjahr | Bei einem wirksam gewählten, vom Kalenderjahr abweichenden USt-Veranlagungszeitraum gilt die Befreiung gemäß § 20 Abs. 1 UStG nicht. Ein abweichendes Wirtschaftsjahr für die Gewinnermittlung allein belegt diese Wahl nicht. Die Funktion markiert den abweichenden USt-Veranlagungszeitraum mit `ausserhalb-umfang`. |
| Weitere Jahre | Für eigenständige Auswertungen von 2024 und bislang nicht geprüften Jahren ab 2028 liefert die Funktion `rechtsstand-nicht-unterstuetzt`. |

[Fachliche Ausarbeitung und Testfälle zu #31](https://github.com/Speicherstadt/haben-at/issues/31#issuecomment-7748039232)

## Basispauschalierung

`pruefeBasispauschalierungUmsatzgrenzeAT({ jahr, vorjahr })` vergleicht den Umsatz des vorangegangenen Wirtschaftsjahres mit der Grenze des Veranlagungsjahres. Ein Umsatz genau in Höhe der Grenze hält sie ein. Unterstützt sind 2024 bis 2027, für andere Jahre ist das Ergebnis `rechtsstand-nicht-unterstuetzt`. Die Grenzen und ihre Fassungen stehen in `src/basispauschalierung-saetze.ts`. [§ 17 Abs. 2 Z 2 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P17/NOR40279889)

`eingehalten` heißt nicht, dass die Pauschalierung zulässig ist. Die [Sperrfrist](#sperrfrist-nach-einem-wechsel) prüft eine eigene Funktion, Buchführung und die Einordnung der Tätigkeit prüft das Paket noch nicht ([haben-at#40](https://github.com/Speicherstadt/haben-at/issues/40)).

Der Aufrufer bestimmt den Umsatz je Betrieb ohne Umsatzsteuer nach [§ 125 BAO](https://www.ris.bka.gv.at/eli/bgbl/1961/194/P125/NOR40225602) und gibt mit `vorjahr.art` an, woher er kommt. Aus der EÜR ermittelt ihn [`umsatzAusEuerAT`](#umsatz-aus-der-eür). [EStR 2000 Rz 4102 und 4103](https://findok.bmf.gv.at/findok/iwg/84/84275/84275.1.pdf#page=31) · [§ 4 Abs. 10 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=4)

- `bestaetigt`: Umsatz des Vorjahres in ganzen Cent (`vorjahr.umsatz`), auch wenn der Betrieb nur einen Teil des Jahres lief. Er wird nicht hochgerechnet.
- `neugruendung`, `einzelrechtsnachfolge` (etwa Kauf), jeweils im Veranlagungsjahr: Es gibt keinen Vorjahresumsatz, das Ergebnis ist `grenze-gilt-nicht`.
- `gesamtrechtsnachfolge` (etwa Erbschaft) im Veranlagungsjahr: Umsatz des letzten vollen Wirtschaftsjahres des Rechtsvorgängers.
- `unbekannt`: Das Ergebnis ist `klaerungsbedarf`. Fehlende Daten sind weder 0 € noch eine Neugründung. Auch eine Gesamtrechtsnachfolge schon im Vorjahr übergibt der Aufrufer als `unbekannt`, weil Rz 4103 nicht sagt, wessen Umsatz dann zählt. Die Funktion erkennt den Fall nicht.

Ein neues Veranlagungsjahr: § 17 Abs. 1 bis 3, § 4 Abs. 4 Z 5 und 8 sowie § 10 Abs. 1 EStG 1988 in der dann geltenden Fassung und die Übergangsregeln in § 124b lesen, eine Zeile in `BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT` ergänzen und die Tests um das Jahr erweitern.

### Sperrfrist nach einem Wechsel

Wer freiwillig von der Basispauschalierung zur vollständigen Einnahmen-Ausgaben-Rechnung oder zur Buchführung wechselt, darf frühestens nach fünf Wirtschaftsjahren wieder pauschalieren. Das Wechseljahr zählt mit: Wechsel 2027, Rückkehr frühestens 2032. Gesetz und EStR sagen das nicht ausdrücklich, das [Beispiel des BMF im USP](https://www.usp.gv.at/themen/steuern-finanzen/steuerliche-gewinnermittlung/weitere-informationen-zur-steuerlichen-gewinnermittlung/pauschalierung-weitere-infos/basispauschalierung-einkommensteuer.html) rechnet so (Wechsel 2025, Rückkehr 2030). [§ 17 Abs. 3 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P17/NOR40279889) · [EStR 2000 Rz 4133 und 4134](https://findok.bmf.gv.at/findok/volltext?segmentId=e8863184-e3bb-465d-99c6-4b719f3b6a51)

- `pruefeBasispauschalierungSperrfristAT({ jahr, vorgeschichte })` sagt aus den fünf Jahren davor, ob `jahr` gesperrt ist. Frühere und spätere Einträge ändern das Ergebnis nicht, müssen aber gültig sein.
- `pruefeWechselVonBasispauschalierungAT({ wechseljahr, wechselgrund })` nennt die Folge eines geplanten Wechsels zur vollständigen Einnahmen-Ausgaben-Rechnung oder zur Buchführung. Das Jahr davor muss pauschaliert besteuert sein, die Funktion prüft das nicht.

Das Ergebnis ist:

- `keine-sperrfrist`
- `gesperrt` mit `wechseljahr` und `fruehesteRueckkehr`, auch wenn anderes offen ist; klärt sich das, kann die Rückkehr noch später liegen
- `klaerungsbedarf` mit den offenen Jahren und Gründen
- `rechtsstand-nicht-unterstuetzt`, wenn `jahr` oder `wechseljahr` nicht in 2024 bis 2027 liegt; die Vorgeschichte darf früher beginnen
- `ungueltige-eingabe`, etwa bei einem doppelten Jahr oder `noch-kein-betrieb` nach einem Jahr mit Betrieb

Wirtschaftsjahr ist hier das Kalenderjahr. Beide Funktionen speichern nichts, eine Vergleichsrechnung löst also keine Sperrfrist aus.

Je Jahr gibt der Aufrufer mit `art` an, welche Gewinnermittlung der Besteuerung **endgültig** zugrunde liegt, nach einem Rücktritt die neue. Ein Wechsel ist es nur, wenn das Vorjahr pauschaliert besteuert wurde. Der Rücktritt von der erstmals beanspruchten Pauschalierung löst deshalb keine Sperrfrist aus ([VwGH 21.9.2006, 2006/15/0041](https://www.ris.bka.gv.at/Dokumente/Vwgh/JWT_2006150041_20060921X00/JWT_2006150041_20060921X00.html)).

| `art` | Bedeutung |
| --- | --- |
| `basispauschalierung` | § 17 Abs. 1 EStG 1988 |
| `einnahmen-ausgaben-rechnung` | § 4 Abs. 3 mit den tatsächlichen Betriebsausgaben |
| `buchfuehrung` | § 4 Abs. 1 oder § 5 |
| `kleinunternehmerpauschalierung` | § 17 Abs. 3a. Direkt nach der Basispauschalierung ist das Ergebnis `klaerungsbedarf`: Rz 4134 gibt die Rückkehr nur frei, wenn die Kleinunternehmergrenze überschritten wurde, und sagt zur freiwilligen nichts |
| `noch-kein-betrieb` | Vor der Eröffnung oder der Übernahme. Die Sperrfrist trifft Rechtsnachfolger nicht (Rz 4134) |
| `unbekannt` | Nicht bekannt, auch eine Branchenpauschalierung. Ein fehlendes Jahr gilt ebenso als unbekannt. `keine-sperrfrist` gibt es nur, wenn alle fünf Jahre bekannt sind, auch wenn ein offenes Jahr am Ergebnis nichts mehr ändern könnte |

Im ersten Jahr nach der Basispauschalierung gehört der `wechselgrund` dazu:

- `freiwillig`: Nichts erzwang den Wechsel, ohne ihn wäre die Pauschalierung im Wechseljahr zulässig gewesen. Dazu gehört auch der Wechsel zur freiwilligen Buchführung (Rz 4134; „freiwillig“ wie in [Rz 4139p](https://findok.bmf.gv.at/findok/volltext?segmentId=7e49571f-7316-4f9f-859c-c6477ee6bcbb) zur Kleinunternehmerpauschalierung).
- `umsatzgrenze`: Der Umsatz des Jahres **vor** dem Wechsel lag über der Grenze des Wechseljahres. Ab dem Wechseljahr 2024 ergibt `pruefeBasispauschalierungUmsatzgrenzeAT` dann `ueberschritten`; für 2020 bis 2023 prüft der Aufrufer selbst, die Grenze war 220.000 €. Es gibt keine Sperrfrist (Rz 4134). Ein hoher Umsatz erst im Wechseljahr zwingt nicht zum Wechsel.
- `unbekannt`: Das Ergebnis ist `klaerungsbedarf`.

**Offen, daher `unbekannt` übergeben:**

- **Mehrere Betriebe**, als `art` im Jahr des anderen Wechsels (außer dieser Betrieb wechselt im selben Jahr selbst freiwillig): ob ein freiwilliger Wechsel in einem anderen Betrieb derselben Person mitzählt. Die Funktion erkennt den Fall nicht.
- **Unterbrochener Betrieb**, als `art` der Jahre ohne Betrieb: ob sie zu den fünf Wirtschaftsjahren zählen.
- **Anderer Zwang zum Wechsel**, etwa Buchführungspflicht, als `wechselgrund`: Rz 4134 nennt ausdrücklich nur Umsatzgrenzen.

### Zusätzlich abziehbare Betriebsausgaben

`berechneZusaetzlicheBetriebsausgabenAT({ jahr, ausgaben })` sagt je Ausgabe, ob sie neben der Pauschale abziehbar ist, und bildet die Summe. Ob die Pauschalierung zulässig ist, prüft die Funktion nicht. [§ 17 Abs. 1 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P17/NOR40279889) · [EStR 2000 Rz 4116 bis 4127b](https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6)

Der Aufrufer ordnet jede Ausgabe einer `art` zu:

| `art` | Abziehbar | Was dazugehört |
| --- | --- | --- |
| `waren` | voll | Waren, Rohstoffe, Halberzeugnisse, Hilfsstoffe und Zutaten zum Weiterverkauf, auch verarbeitet, samt Bezugskosten und mengenabhängiger Einkaufsprovision. Nicht: Material für Dienstleistungen, Strom, Treibstoff (Rz 4117, 4118) |
| `loehne` | voll | Löhne und Lohnnebenkosten, auch Reisekostenersätze an Beschäftigte nach § 26 Z 4 EStG 1988. Nicht: freiwilliger Sozialaufwand wie Betriebsausflug oder verbilligte Mahlzeiten (Rz 4119 bis 4123) |
| `fremdloehne` | voll | Leiharbeit und Werkverträge, die unmittelbar in die eigene Leistung eingehen. Bei Dienstleistungen: was seiner Art nach an den Auftraggeber geht. Bei der Produktion: was zwingend zu den Anschaffungs- oder Herstellungskosten der Ware gehört. Nicht: Rechtsberatung oder Reinigung für den eigenen Betrieb (Rz 4124, 4127b) |
| `pflichtversicherung` | voll | Eigene Beiträge nach [§ 4 Abs. 4 Z 1 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=4): gesetzliche Sozialversicherung, Arbeitslosenversicherung, Pflichtbeiträge zu Versorgungseinrichtungen der Kammern, Selbständigenvorsorge (Rz 4126) |
| `ersetzte-reisekosten` | voll | Eigene Reise- und Fahrtkosten, soweit ihnen ein Kostenersatz in gleicher Höhe gegenübersteht. Sie mindern auch den Umsatz, von dem die Pauschale berechnet wird. Der Rest ist eine eigene Ausgabe mit `abgegolten` (Rz 4127a) |
| `oeffi-zeitkarte` | 50 % | Nicht übertragbare, auch betrieblich genutzte Wochen-, Monats- oder Jahreskarte für eine Person. `betrag` sind die ganzen Kosten ohne Aufpreise für Familie, Übertragbarkeit, Hund oder Fahrrad; eine Karte für die 1. Klasse zählt ganz ([Rz 1700a](https://findok.bmf.gv.at/findok/resources/pdf/3b218d14-2bda-4e40-8c02-c708b4041a70/19973.24.1.pdf#page=512)). Der tatsächliche Anteil zählt nicht (Rz 4127a) |
| `arbeitsplatzpauschale` | voll, ab 2027 nicht mehr | Zustehender Betrag, höchstens 1.200 € und einmal je Wirtschaftsjahr ([§ 4 Abs. 4 Z 8](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=4&FassungVom=2026-07-01) und [§ 124b Z 495 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=124b), Rz 4127) |
| `umsatzsteuer` | voll | Nur beim Bruttosystem und bei Kleinunternehmern (Rz 4131, siehe unten) |
| `abgegolten` | nein | Alles andere, etwa Miete, Telefon, Abschreibungen, Werbung (Rz 4127b) |
| `steuerberatung` | nein | Keine Betriebsausgabe neben der Pauschale, aber Sonderausgabe, wenn sie an berufsrechtlich befugte Personen geht (Rz 4116a, [§ 18 Abs. 1 Z 6 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=18)) |
| `unbekannt` | offen | Einordnung ungeklärt: Das Ergebnis ist `klaerungsbedarf` mit den Kennungen, ohne Summe |

`abzugsjahr` ist das Jahr, in dem die Ausgabe nach [§ 19 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=19) abgeflossen ist, in der Regel das der Zahlung, beim Arbeitsplatzpauschale das Wirtschaftsjahr, bei Abschreibungen und verteilten Ausgaben das Jahr, für das sie abziehbar sind. Ausgaben anderer Jahre zählen nicht mit.

`betrag` ist in Cent, Skonti und Preisnachlässe sind schon abgezogen (Rz 4110). Beim Nettosystem ist er ohne abziehbare Vorsteuer, beim Bruttosystem und bei Kleinunternehmern einschließlich Umsatzsteuer ([EStR 2000 Rz 4130 und 4131](https://findok.bmf.gv.at/findok/volltext?segmentId=f157be22-9d14-433f-ae42-7ad0b8178f05)). Ohne Umsatzsteuer sind `abgegolten` (Ausnahme: Anlagen bei Kleinunternehmern, siehe unten) und beim Bruttosystem auch `ersetzte-reisekosten` und `steuerberatung`.

**Umsatzsteuer neben der Pauschale:** Die Pauschale ist eine Nettogröße, die Umsatzsteuer kommt deshalb als eigene Ausgabe `umsatzsteuer` dazu (Rz 4131):

- **Nettosystem:** nichts.
- **Bruttosystem:** Zahllast, Vorsteuer aus Anlagen und Umsatzsteuer auf abgegoltene Ausgaben, ersetzte Reisekosten und Steuerberatung. Nur so ergeben Brutto- und Nettosystem auf Dauer denselben Gewinn (Rz 4132; die Steuerberatung nennt Rz 4131 nicht eigens). Bei Vorsteuerpauschalierung steht der Pauschalbetrag statt der Umsatzsteuer auf abgegoltene Ausgaben und Steuerberatung, er gilt auch diese Vorsteuer ab ([§ 14 Abs. 1 Z 1 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=14)).
- **Kleinunternehmer:** die tatsächliche Umsatzsteuer auf abgegoltene Ausgaben, soweit sie einkommensteuerlich abzugsfähig ist. **Ungeklärt ist die Umsatzsteuer auf Anlagen:** Sie gehört zu den Anschaffungskosten ([§ 6 Z 11 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=6)), Rz 4131 nennt beim Bruttosystem die Vorsteuer auf Anlagenzugänge als absetzbar, sagt aber nicht, ob das auch für Kleinunternehmer gilt. Vorläufige Regel dieses Pakets, bis das steuerlich geprüft ist: die Abschreibung samt Umsatzsteuer als `abgegolten` übergeben. Wäre die Umsatzsteuer abziehbar, wäre der pauschale Gewinn dann zu hoch.

**Gutschriften über den Ausgaben des Jahres sind offen:** Übersteigt eine Gutschrift aus einem Vorjahr, etwa der SVS, die Ausgaben dieser Art, ist fachlich ungeklärt, ob sie die abziehbaren Ausgaben mindert oder eine Betriebseinnahme ist. Einen negativen `betrag` weist die Funktion zurück.

### Betriebsausgabenpauschale

`berechneBetriebsausgabenpauschaleAT(eingabe)` rechnet `umsatz` minus `ersetzteReisekosten`, davon den Satz des Jahres, höchstens den Höchstbetrag. Gerundet wird kaufmännisch auf Cent, § 17 regelt das nicht. [§ 17 Abs. 1 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P17/NOR40279889) · [EStR 2000 Rz 4113 bis 4127b](https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6)

Einen Betrag gibt es nur mit `status: "berechnet"`. Ist die Umsatzgrenze im Vorjahr überschritten oder steht eine andere Voraussetzung entgegen, lautet das Ergebnis `nicht-zulaessig` mit dem Grund, bei einer unbekannten Angabe `klaerungsbedarf`.

Der Aufrufer bestimmt:

- `vorjahr`: wie bei der Umsatzgrenze oben.
- `voraussetzungen`: `bestaetigt`, wenn die Einkünfte aus einer aktiv ausgeübten selbständigen oder gewerblichen Tätigkeit stammen (§§ 22 und 23 EStG 1988) und weder Buchführungspflicht noch freiwillige Buchführung noch eine Sperrfrist besteht (§ 17 Abs. 1, Abs. 2 Z 1 und Abs. 3 EStG 1988, [EStR 2000 Rz 4101](https://findok.bmf.gv.at/findok/volltext?segmentId=453c8a1b-7eb7-47c9-84b2-f48962650906) und 4113a). Sonst der Grund, der entgegensteht: `einkunftsart`, `buchfuehrung` oder `sperrfrist` ([Prüfung](#sperrfrist-nach-einem-wechsel)). Steht nichts entgegen, ist aber etwas offen: `unbekannt`.
- `satz`: `allgemein` oder `reduziert` nach der ausgeübten Tätigkeit. Mehrere Berufsbilder mit verschiedenen Sätzen übergibt er als `unbekannt`: Rz 4114 setzt die Sätze dann je Einkünfteteil an, sagt aber nicht, wie die Höchstbeträge zusammenwirken.
- `umsatz`: Umsatz des Veranlagungsjahres nach § 125 BAO in Cent, auch beim Bruttosystem ohne Umsatzsteuer ([EStR 2000 Rz 4130 bis 4132](https://findok.bmf.gv.at/findok/volltext?segmentId=f157be22-9d14-433f-ae42-7ad0b8178f05)). Er enthält die ersetzten Reisekosten. Ob bei Sollbesteuerung der vereinbarte oder der vereinnahmte Umsatz zählt, ist [offen](#umsatz-aus-der-eür).
- `ersetzteReisekosten`: Reise- und Fahrtkosten, soweit ihnen ein Kostenersatz in gleicher Höhe gegenübersteht, mit dem Betrag, der in `umsatz` enthalten ist. Sie sind neben der Pauschale abziehbar, das Ergebnis enthält sie nicht (Rz 4127a).

### Vergleich mit der Einnahmen-Ausgaben-Rechnung

`vergleicheBasispauschalierungAT(eingabe)` rechnet aus denselben Einnahmen und Ausgaben den vorläufigen Gewinn mit den tatsächlichen Betriebsausgaben (`ear`) und mit der Pauschale (`basispauschalierung`). [§ 17 Abs. 1 EStG 1988](https://ris.bka.gv.at/eli/bgbl/1988/400/P17/NOR40279889) · [EStR 2000 Rz 4109 und 4112](https://findok.bmf.gv.at/findok/volltext?segmentId=453c8a1b-7eb7-47c9-84b2-f48962650906)

`vergleich` nennt die Methode mit dem niedrigeren vorläufigen Gewinn und die Differenz. Ist die Pauschalierung nicht zulässig oder eine Angabe offen, ist er `null`: Statt des pauschalen Gewinns stehen dann alle Gründe oder alle offenen Angaben im Ergebnis, die `ear` wird trotzdem gerechnet. Bei `buchfuehrung` ist auch sie nicht zulässig ([§ 4 Abs. 3 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=4)).

Die Angaben sind dieselben wie in den Abschnitten oben, mit diesen Unterschieden:

- `voraussetzungen`: ohne `sperrfrist`, sie ergibt sich aus `vorgeschichte`.
- `vorjahr`: `neugruendung`, `einzelrechtsnachfolge` und `gesamtrechtsnachfolge` sind ungültig, wenn die `vorgeschichte` im Vorjahr einen Betrieb nennt.
- `betriebseinnahmen`: alle Betriebseinnahmen, auch solche, die kein `umsatz` sind, etwa Versicherungsentschädigungen (Rz 4109), beim Bruttosystem mit Umsatzsteuer. Grundstücks- und Kapitaleinkünfte, die neben der Pauschalierung gesondert zu ermitteln sind (Rz 4107a), und ihre Ausgaben gehören nicht in den Vergleich. Auch der Gewinn aus Verkauf oder Aufgabe des Betriebs (§ 24 EStG 1988) und Zinsen und Dividenden mit besonderem Steuersatz gehören nicht hinein: Diese beiden zählen nicht zur Bemessungsgrundlage des Grundfreibetrags ([§ 10 Abs. 1 Z 1 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=10)).
- `ausgaben`: alle Betriebsausgaben, mit dem Betrag, der ohne Pauschalierung abziehbar ist, bei Anlagen also die Abschreibung, ohne Gewinnfreibetrag und Investitionsfreibetrag.
    - `abgegolten`, `steuerberatung` und `unbekannt` zählen in der `ear` voll.
    - Die ersetzten Reisekosten für die Pauschale nimmt die Funktion aus dieser Liste.
    - Bis 2026 schließt ein Arbeitszimmer das Arbeitsplatzpauschale aus (§ 4 Abs. 4 Z 8). Stehen beide in der Liste, zieht die `ear` doppelt ab.
- `earAbziehbar`: nur bei der Zeitkarte der nachgewiesene betriebliche Anteil in Cent. Ohne ihn zählen auch in der `ear` 50 % ([§ 4 Abs. 4 Z 5 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=4)).

**Grundfreibetrag:** Beide Methoden nennen auch `grundfreibetrag` und `gewinnNachGrundfreibetrag`: 15 % des vorläufigen Gewinns, höchstens 4.950 €, bei Verlust 0 ([§ 10 Abs. 1 Z 3 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=10), [EStR 2000 Rz 3705](https://findok.bmf.gv.at/findok/volltext?segmentId=64b33367-d0a8-47ad-af46-fe4fb52fa144) und [Rz 3711](https://findok.bmf.gv.at/findok/volltext?segmentId=bb44a080-ab67-4333-b70c-5744f74f38b6)). `vergleich` nennt die Differenz vor dem Freibetrag.

- `grundfreibetragAndererBetriebe`: Der Freibetrag steht je Person und Jahr nur einmal zu. Der Aufrufer nennt, was andere Betriebe und Mitunternehmeranteile davon verbrauchen, `0` bei nur einem Betrieb. Mit `unbekannt` sind beide Werte `null`. Liegen die Gewinne aller Betriebe zusammen über 33.000 €, passt ein Betrag für beide Methoden nur, wenn die Person den Freibetrag selbst zuordnet. Sonst teilt er sich nach dem Verhältnis der Gewinne (§ 10 Abs. 1 Z 7, Rz 3712), und das ist je Methode ein anderes.
- Gewinne aus dem Verkauf von Grundstücken und realisierte Wertsteigerungen, die nicht in den Vergleich gehören, zählen zur Bemessungsgrundlage (Rz 3704). Der Freibetrag kann dann insgesamt höher sein. Gilt für sie der besondere Steuersatz, entfällt ein Teil davon auf sie. Liegt der gesamte Gewinn über 33.000 €, bleibt für den Gewinn im Vergleich deshalb weniger, als hier steht (Rz 3705).

Drei Warnungen kommen dazu:

- `folgejahrUmsatzgrenzeUeberschritten`: Der bisherige `umsatz` liegt schon über der Grenze, die im Folgejahr gilt. Ist dessen Rechtsstand noch nicht hinterlegt, ist die Grenze des geprüften Jahres der Richtwert (`rechtsstand`). Hochgerechnet wird nicht.
- `wechselZurEar`: Folge für die [Sperrfrist](#sperrfrist-nach-einem-wechsel), wenn das Vorjahr pauschaliert war und in diesem Jahr die tatsächlichen Betriebsausgaben gelten sollen. Der Wechsel gilt als freiwillig, wenn die Pauschalierung zulässig wäre, und als erzwungen, wenn die Umsatzgrenze überschritten ist, sonst als ungeklärt.
- `gewaehlteMethodeUnguenstiger`: Die andere Methode als `gewaehlteMethode` ist zulässig und ergibt den niedrigeren vorläufigen Gewinn.

**Die Differenz ist keine Steuerersparnis**, und der Vergleich ist vorläufig:

- **Freibeträge für Investitionen fehlen**, sie können die Reihenfolge umkehren: Den investitionsbedingten Gewinnfreibetrag ([§ 10 Abs. 1 Z 6 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=10)) und den Investitionsfreibetrag ([§ 11 Abs. 1 Z 4](https://ris.bka.gv.at/eli/bgbl/1988/400/P11/NOR40254893)) gibt es nur ohne Pauschalierung.
- **Steuerberatung** mindert den pauschalen Gewinn nicht, ist aber als Sonderausgabe abziehbar. Ist der Betrag (`sonderausgabenSteuerberatung`) größer als der Unterschied zwischen den beiden `gewinnNachGrundfreibetrag`, kann das die Reihenfolge umkehren.
- **Vorsteuerpauschalierung** unterstützt der Vergleich nicht: Neben der Pauschale zählt der Pauschalbetrag, in der `ear` die tatsächliche Umsatzsteuer.

### Angaben für den Vergleich aus der EÜR

`vergleichsangabenAusEuerAT` macht aus der EÜR von Haben (`euerForYear`, bei mehreren Betrieben je Betrieb) die `betriebseinnahmen` und `ausgaben` für den Vergleich. Neben `euer` bekommt sie entweder `vollerVorsteuerabzug` oder `kleinunternehmer`. Wofür jede Zeile steht, sagt die Tabelle in `src/euer-zuordnung.ts`. [EStR 2000 Rz 4116a bis 4127b](https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6)

- **`vollerVorsteuerabzug`** bestätigt der Aufrufer: kein Kleinunternehmer, keine Vorsteuerpauschalierung und keine Umsätze, die den Vorsteuerabzug ausschließen, etwa Heilbehandlung oder Unterricht. Damit rechnet die Funktion nach dem Nettosystem, die Zeilen der Umsatzsteuer entfallen. Ohne vollen Vorsteuerabzug ist es bei der vollständigen EAR nicht möglich ([Rz 754](https://findok.bmf.gv.at/findok/volltext?segmentId=c89b6513-e76a-47ca-a6b2-a3c00289ffbe)), und die EÜR nennt die nicht abziehbare Umsatzsteuer nicht getrennt.
- **`kleinunternehmer: { umsatzsteuer }`** gilt, wenn die Befreiung das ganze Jahr bestand. `umsatzsteuer` nennt je Zeile in Cent die tatsächlich gezahlte Umsatzsteuer, die darin enthalten ist, bei der Bewirtung die ganze. Abgegoltene Zeilen teilt die Funktion damit in `abgegolten` und eine Ausgabe der `art` `umsatzsteuer` mit der Kennung `umsatzsteuer:<Zeile>` ([Rz 4131](https://findok.bmf.gv.at/findok/volltext?segmentId=f157be22-9d14-433f-ae42-7ad0b8178f05)). Ist der Betrag höher als die Zeile oder zu einer Einnahme angegeben, ist die Eingabe ungültig.
    - Fehlt `umsatzsteuer` ganz, ist die Eingabe ungültig. Fehlt die Angabe zu einer abgegoltenen Zeile, ist die Zeile `unbekannt`: Der Vergleich gilt dann als unvollständig, statt mit 0 € zu rechnen. Das ist eine Vorsichtsregel dieses Pakets, sie steht nicht in den Richtlinien. Ohne Umsatzsteuer, etwa bei Versicherungen, ausdrücklich `0` angeben; bei Zinsen, Kfz-Steuer und Nebenleistungen zu Steuern ist das nicht nötig.
    - Bei Anlagen (Abschreibung, GWG, Hardware, Sammelposten, Restbuchwert) ist keine Angabe nötig: Wie die Umsatzsteuer dort zählt, ist [ungeklärt](#zusätzlich-abziehbare-betriebsausgaben). Das Paket setzt sie nicht zusätzlich an, auch wenn sie angegeben ist, `hinweise` nennt das je Zeile.
    - An das Finanzamt gezahlte Umsatzsteuer, etwa aus Reverse Charge oder früherer Regelbesteuerung, ist `unbekannt`. Soweit sie auf laufende Betriebsausgaben entfällt, ersetzt der Aufrufer die Zeile durch eine Ausgabe der `art` `umsatzsteuer` (Rz 757 und 4131, Reverse Charge nennen sie nicht eigens). Bei Anlagen und aus früherer Regelbesteuerung ist sie zu klären.
    - Nicht unterstützt ist ein Jahr mit steuerpflichtigen oder steuerfreien Einnahmen, vereinnahmter oder erstatteter Umsatzsteuer oder Vorsteuer in eigenen Zeilen. Das kommt vor bei Regelbesteuerung in einem Teil des Jahres, bei einer erst jetzt bezahlten Rechnung aus früherer Regelbesteuerung oder bei einem Privatanteil an Reverse Charge.
- **Offene Zeilen** (`unbekannt`), etwa Fremdleistungen, Reisekosten oder Beiträge: Die Kategorie allein entscheidet nicht, ob sie neben der Pauschale abziehbar sind. Der Aufrufer ersetzt die Zeile durch eine oder mehrere Ausgaben mit eigener Kennung, bei Kleinunternehmern die Umsatzsteuer auf Abgegoltenes wieder getrennt, sonst bleibt der Vergleich bei `klaerungsbedarf`. Wer aus einer schon geteilten Zeile etwas herausrechnet, etwa Hosting für Kunden, kürzt auch die Ausgabe `umsatzsteuer:<Zeile>`, sonst zählt dessen Umsatzsteuer doppelt.
- **`hinweise`** nennt je Zeile, was zu klären oder zu prüfen ist, etwa Abschreibungen und GWG nach deutschem Recht.
- **Bewirtung** zählt zur Hälfte statt mit 70 %. Das gilt, wenn sie nachweislich der Werbung dient und der betriebliche Anlass weitaus überwiegt ([§ 20 Abs. 1 Z 3 EStG 1988](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=20)). Ganz abziehbar ist sie etwa als Teil der Leistung, sonst meist gar nicht ([EStR 2000 Rz 4814 bis 4823](https://findok.bmf.gv.at/findok/volltext?segmentId=0c2190b5-9190-4ca1-952c-39bae543c7ba)).
- **`nicht-unterstuetzt`** gibt es auch bei Zeilen, mit denen der Gewinn nicht stimmt: private Kfz-Nutzung, Pauschalen und Sonderabschreibungen, die es nur in Deutschland gibt, Zeilen von GmbH und UG, Ausgaben mit negativem Betrag und eine negative Summe der Betriebseinnahmen.

**Was die EÜR nicht zeigt**, muss der Aufrufer ergänzen oder klären:

- **Eigene Sozialversicherung (SVS):** Haben hat dafür keine Kategorie, weil sie nach deutschem Recht privat ist. Fehlt sie, sind beide Gewinne zu hoch. Ist sie unter Versicherungen gebucht, dort herausrechnen und als `pflichtversicherung` angeben.
- **Arbeitsplatzpauschale** bis 2026: Haben hat dafür keine Zeile.
- **Geschenke über 50 €:** Haben zieht sie nach deutschem Recht nicht ab, `hinweise` nennt sie. In Österreich gibt es diese Grenze nicht, abziehbar sind sie bei erheblichem Werbeaufwand oder als Entgelt ([Rz 4813](https://findok.bmf.gv.at/findok/volltext?segmentId=f0ef78a8-95d5-41ab-8a71-d36c25ac0788), [Rz 1548](https://findok.bmf.gv.at/findok/volltext?segmentId=46daf252-01c0-4c30-bd59-b0d282e5a83c)).
- **Nicht abziehbare Umsatzsteuer aus Reverse Charge und innergemeinschaftlichem Erwerb:** Haben führt sie nur unter der gezahlten Umsatzsteuer, mit `vollerVorsteuerabzug` fehlt sie in den Ausgaben. Abziehbar wäre sie ([Rz 757](https://findok.bmf.gv.at/findok/volltext?segmentId=c89b6513-e76a-47ca-a6b2-a3c00289ffbe)).
- **`umsatz`:** nicht dasselbe wie die Betriebseinnahmen, siehe [Umsatz aus der EÜR](#umsatz-aus-der-eür).
- **Grundstücks- und Kapitaleinkünfte**, die gesondert zu ermitteln sind ([Vergleich](#vergleich-mit-der-einnahmen-ausgaben-rechnung)). Endbesteuerte Zinsen gehören nicht hinein, außer die Person optiert zur Veranlagung (Rz 4111).

Haben führt die EÜR brutto. Mit `vollerVorsteuerabzug` weicht der Gewinn der `ear` deshalb von ihr ab, wenn Umsatzsteuer in einem anderen Jahr gezahlt oder erstattet wird, als sie anfällt. Wer steuerlich vom Brutto- zum Nettosystem übergeht, setzt die Zahllast des Vorjahres noch an (Rz 760), auch das zeigt der Vergleich nicht.

### Umsatz aus der EÜR

`umsatzAusEuerAT({ euer, keinUmsatz })` ermittelt den Umsatz nach [§ 125 Abs. 2 BAO](https://www.ris.bka.gv.at/eli/bgbl/1961/194/P125/NOR40225602) aus der EÜR von Haben, bei mehreren Betrieben je Betrieb: vom laufenden Jahr für die Pauschale, vom Vorjahr für die Umsatzgrenze. Betriebseinnahmen ohne Leistung, etwa Versicherungsentschädigungen, zählen nicht dazu ([EStR 2000 Rz 4102 und 4109](https://findok.bmf.gv.at/findok/volltext?segmentId=453c8a1b-7eb7-47c9-84b2-f48962650906)).

- **Steuerpflichtige Einnahmen** zählen ganz. Was § 125 BAO davon ausnimmt, etwa den Verkauf des Betriebs, erkennt die Funktion nicht: `hinweise` erinnert daran, abziehen lässt es sich mit `keinUmsatz`.
- **Offen** sind zwei Gruppen:
    - Zeilen, die Umsatz und anderes mischen: steuerfreie Einnahmen, Einnahmen unter der Kleinunternehmerbefreiung sowie Verkauf und Entnahme von Anlagen. Leistungen zählen, auch im Ausland, Versicherungsentschädigungen und echte Subventionen nicht.
    - Zeilen, bei denen fachlich ganz oder teilweise offen ist, ob sie zählen: Sachentnahmen, private Kfz-Nutzung und Kursgewinne.
- **`keinUmsatz`** nennt je Zeile in Cent, wie viel davon kein Umsatz ist, `0` für nichts. Fehlt die Angabe zu einer offenen Zeile, ist das Ergebnis `klaerungsbedarf` mit allen offenen Zeilen. Das ist eine Vorsichtsregel dieses Pakets, sie steht nicht in den Richtlinien.
- **Umsatzsteuer** zählt nie.
- **Mahngebühren und gesetzliche Verzugszinsen** sind Schadenersatz und kein Umsatz ([UStR 2000 Rz 21](https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=22) und [Rz 756](https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=236)).
- **Verkauf von Anlagen** ist Umsatz ([EStR 2000 Rz 430l](https://findok.bmf.gv.at/findok/resources/pdf/3b218d14-2bda-4e40-8c02-c708b4041a70/19973.24.1.pdf#page=128)), außer
    - von Grundstücken und Kapitalvermögen, die gesondert zu ermitteln sind (Rz 4107a);
    - von Pkw, Kombis und Krafträdern ohne Vorsteuerabzug (§ 12 Abs. 2 Z 2 lit. b UStG 1994): Ihr Verkauf ist nicht steuerbar, auch ihre Privatnutzung ist kein Umsatz ([UStR 2000 Rz 1931](https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=518)). Den Betrag in `keinUmsatz` angeben.
- **Ersetzte Reisekosten** nicht in `keinUmsatz` angeben: Die Betriebsausgabenpauschale zieht sie selbst ab, sonst wären sie doppelt abgezogen.
- **`nicht-unterstuetzt`** ist das Ergebnis bei Einnahmen von GmbH und UG und bei einer negativen Einnahmezeile, außer bei der Umsatzsteuer. Ein Betrag in `keinUmsatz`, der negativ oder höher als die Zeile ist oder zu keiner zählenden Einnahme gehört, ist eine `ungueltige-eingabe`.

Fachlich offen:

- **Entnahmen und private Kfz-Nutzung**, außer bei Pkw, Kombis und Krafträdern ohne Vorsteuerabzug: § 125 Abs. 2 BAO verweist auf [§ 1 Abs. 1 Z 1 und 2 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=1) und damit auch auf den Eigenverbrauch, ebenso Rz 4102 und 430l. Rz 4109 nennt die Entnahme von Gegenständen dagegen bei den sonstigen Betriebseinnahmen, und nach Rz 4110 kürzt die private Kfz-Nutzung die Ausgaben, statt eine Einnahme zu sein.
- **Kursdifferenzen** aus Rechnungen in Fremdwährung: Ob Gewinne zum Umsatz gehören und Verluste ihn mindern, sagen die geprüften Quellen nicht. Verluste zieht die Funktion nicht ab, `hinweise` nennt sie.
- **Sollbesteuerung:** Rz 5018 stellt für die Buchführungsgrenze in der Land- und Forstwirtschaft auf die entstandene Steuerschuld ab ([EStR 2000](https://findok.bmf.gv.at/findok/resources/pdf/3b218d14-2bda-4e40-8c02-c708b4041a70/19973.24.1.pdf#page=1272)), bei Sollbesteuerung also auf vereinbarte Entgelte. Ob das auch für die Pauschalierung gilt, ist offen. Die EÜR zählt Rechnungen erst, wenn sie bezahlt sind.
- **Ersetzte Reisekosten im Vorjahr:** § 17 Abs. 1 EStG 1988 und [Rz 4127a](https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6) ziehen sie für die Pauschale ab. Rz 4103 verweist bei der Umsatzgrenze auf Rz 4109a, die sie als durchlaufende Posten nicht zum Umsatz zählt, für die Zeit ab 2017 aber auf Rz 4127a verweist. Vorläufige Regel dieses Pakets: Sie zählen mit. Ist die Grenze nur ihretwegen überschritten, `vorjahr` als `unbekannt` übergeben.
- **Vermietung:** Ausgenommen ist sie nur, soweit sie nicht unmittelbar dem Betriebszweck dient. § 125 Abs. 2 Z 1 BAO nennt dabei nur die Fälle des [§ 10 Abs. 2 Z 3 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=10), etwa Wohnraum, Rz 4102 jede Vermietung von Grund und Boden und Gebäuden. Bei Geschäftsräumen ist das zu klären.

Ob das Jahr vollständig erfasst ist, erkennt die Funktion nicht: Ohne Einnahmen ergibt sie 0 €. Solange die Person das für das Vorjahr nicht bestätigt, `vorjahr` als [`unbekannt`](#basispauschalierung) übergeben.

## Verzugszinsen und Betreibungskosten

`verzugszinsenAT` rechnet die gesetzlichen Zinsen auf eine überfällige Forderung, `verzugspauschaleAT` die Pauschale für Betreibungskosten ([haben-at#108](https://github.com/Speicherstadt/haben-at/issues/108)). Das Mahnwesen von Haben nutzt beide noch nicht.

| Geschäft | Zinssatz | Pauschale |
| --- | --- | --- |
| `unternehmerisch`: zwischen Unternehmern oder mit einer juristischen Person des öffentlichen Rechts ([§ 455 UGB](https://www.ris.bka.gv.at/eli/drgbl/1897/219/P455/NOR40148643)) | Basiszinssatz der OeNB + 9,2 Prozentpunkte ([§ 456 UGB](https://www.ris.bka.gv.at/eli/drgbl/1897/219/P456/NOR40148644)) | 40 € ([§ 458 UGB](https://www.ris.bka.gv.at/eli/drgbl/1897/219/P458/NOR40148646)) |
| dasselbe, Schuldner für die Verzögerung nicht verantwortlich | 4 % | 40 €, ein Verschulden ist nicht nötig ([Erläuterungen zu § 458](https://www.parlament.gv.at/dokument/XXIV/I/2111/fname_278868.pdf)) |
| `verbraucher` | 4 % ([§ 1000 Abs. 1](https://www.ris.bka.gv.at/eli/jgs/1811/946/P1000/NOR40117762), [§ 1333 Abs. 1 ABGB](https://www.ris.bka.gv.at/eli/jgs/1811/946/P1333/NOR40070130)) | keine |

- Je Halbjahr zählt der Basiszinssatz vom 1. Jänner bzw. 1. Juli. Gerundet wird einmal am Ende, kaufmännisch auf Cent.
- Der erste Zinstag ist der Tag nach der Fälligkeit, der Stichtag zählt mit. Er ist der Tag der Zahlung oder, solange die Forderung offen ist, etwa der Tag der Mahnung. Wer am Tag der Fälligkeit gezahlt hat, schuldet so weder Zinsen noch Pauschale. Ein Jahr hat wie in Haben immer 365 Tage; das Gesetz sagt zum Schaltjahr nichts.
- **Vorausgesetzt:** Der Gläubiger handelt als Unternehmer, die Fälligkeit ist richtig bestimmt, offener Betrag und Verantwortlichkeit bleiben während des Verzugs gleich.
- **Nicht enthalten:** vereinbarte Zinssätze, Zinseszinsen, Teilzahlungen, die Grenze in Höhe der Hauptschuld (§ 1335 ABGB), Verträge vor dem 16.03.2013 und höhere Betreibungskosten (§ 1333 Abs. 2 ABGB). Die Pauschale gilt je Rechnung einmal, auch wenn mehrere zusammen eingemahnt werden ([EuGH C-585/20](https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:62020CJ0585)); dass sie nicht mit jeder Mahnung neu verrechnet wird, prüft der Aufrufer.

**Neuer Basiszinssatz:** Im Jänner und im Juli den Wert von der [OeNB](https://www.oenb.at/Service/Zins--und-Wechselkurse/Anknuepfungszinssaetze.html) (Abschnitt „gem. § 456 UGB“) in `src/verzugszinsen-saetze.ts` eintragen. Hinterlegt sind die Halbjahre ab 2013. Braucht die Rechnung ein anderes, kommt `basiszinssatz-fehlt`; feste 4 % und die Pauschale gehen immer. Hat sich der Satz geändert, auch die Zeitreihe in `src/verzugszinsen.test.ts` ergänzen.

## Österreichische Rechnungsmerkmale

`pruefeRechnungsmerkmaleAT(angaben)` prüft die gesetzlichen Pflichtangaben gewöhnlicher österreichischer Ausgangsrechnungen in EUR ([#39](https://github.com/Speicherstadt/haben-at/issues/39)). Der unterstützte Rechtsstand beginnt am 1.1.2025 (Stand der Quellenprüfung: 18.12.2026). Die seit 24.12.2025 geltende Fassung hat kein gesetzliches Außerkrafttretensdatum; bei einer Rechtsänderung sind die Regeln und Stichtagstests anzupassen. [§ 11 UStG 1994, 1.1.–23.12.2025](https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40263527) · [§ 11 UStG 1994, ab 24.12.2025](https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40273699) · [§ 6 Abs. 1 Z 27 UStG 1994](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=6)

Der Aufrufer bestätigt den gewöhnlichen Inlandsumsatz (`fall: "inland"`) und dessen konkrete umsatzsteuerliche Behandlung (`umsatz: "steuerpflichtig" | "kleinunternehmer"`). Insbesondere ist eine Kleinunternehmerbefreiung für den konkreten Umsatz vorab gemäß [#31](https://github.com/Speicherstadt/haben-at/issues/31) festzustellen, einschließlich der Toleranzregel. Die Funktion berechnet weder Jahresumsatz noch Befreiungsanspruch neu. `umsatz: "unbekannt"`, `fall: "unbekannt" | "sonderfall"` oder ein unbekannter Gesamtbetrag (`null`) führen zu Klärungsbedarf.

`bruttobetrag` ist der tatsächliche Gesamtbetrag einschließlich Umsatzsteuer in Cent, auch wenn dieser nicht separat ausgewiesen ist. Der Wert muss eine nichtnegative, sichere JavaScript-Ganzzahl sein (`Number.isSafeInteger`). Bei einem Wert außerhalb dieses Bereichs lautet das Ergebnis `status: "pruefen"`, und `klaerung` enthält `bruttobetrag`.

| Gewählte Form | Gesetzliche Merkmale in diesem Umfang |
| --- | --- |
| Vollständig, steuerpflichtig | Name und Anschrift von Aussteller und Empfänger, Ausstellungsdatum, Leistungszeit, Liefergegenstand bzw. Leistungsart und Menge bzw. Umfang, fortlaufende Rechnungsnummer, Aussteller-UID, Nettoentgelt, Steuersatz und gesonderter Steuerbetrag; gegebenenfalls Empfänger-UID |
| Vereinfacht, steuerpflichtig (bis einschließlich 400 € brutto) | Name und Anschrift des Ausstellers, Ausstellungsdatum, Liefergegenstand bzw. Leistungsart und Menge bzw. Umfang, Leistungszeit, Bruttobetrag und Steuersatz |
| Vereinfacht, bestätigt kleinunternehmerbefreit (seit 2025, ohne Betragsgrenze) | Wie vereinfachte steuerpflichtige Rechnung, jedoch mit Befreiungshinweis statt USt-Ausweis |
| Freiwillig vollständig, kleinunternehmerbefreit | Prüfung der gewählten vollständigen Form mit Befreiungshinweis statt USt-Ausweis; keine Aussteller-UID erforderlich. |

[§ 11 Abs. 1 Z 3, Abs. 5 und 6 UStG 1994](https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40273699) · [USP: Kleinbetragsrechnungen](https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/vorsteuerabzug-und-rechnung/kleinbetragsrechnungen.html)

- Die Prüfung richtet sich nach der gewählten Form (`form`). `vereinfachung` sagt unabhängig davon, ob die vereinfachte Form zulässig wäre: `kleinbetrag`, `kleinunternehmer` oder `null` (keine Vereinfachung bzw. bei unklarem Sachverhalt nicht beurteilbar).
- `leistungszeit` ist das angegebene Leistungsdatum, ein gültiger Leistungszeitraum oder der ausdrückliche Verweis auf das Rechnungsdatum. Fehlende Angaben sind `null`; bloßes Vorhandensein des Rechnungsdatums ersetzt die Leistungszeit nicht.
- `positionen` ermöglicht die Anwesenheitsprüfung von Bezeichnung und Menge bzw. Umfang für alle übergebenen Positionen. Die inhaltliche Richtigkeit muss der Aufrufer bestätigen. Die erforderliche Aussteller-UID wird mit den österreichischen Ländervorgaben geprüft (#21, Aufbau und Prüfziffer).
- `steuergruppen` enthält eine Gruppe je verwendetem Steuersatz, bei Kleinunternehmern eine Gruppe ohne Steuerausweis. Die Felder enthalten die ausgewiesenen Beträge und Sätze. `null` bedeutet „nicht ausgewiesen“. Der Aufrufer bestätigt die für Leistung und Zeitraum geltenden Sätze.
- Für die Gesamtsummenprüfung hat je Gruppe das gültige ausgewiesene Brutto Vorrang. Fehlt ein gültiges Gruppenbrutto, bildet die Summe der bekannten gültigen (nichtnegativen) Netto- und Steuerteilbeträge die Untergrenze. Bei befreiten Kleinunternehmerumsätzen zählt in diesem Rückgriff ausschließlich das Entgelt.
- Das ausgewiesene Gruppenbrutto darf die bekannten Teilbeträge seiner Gruppe nicht unterschreiten. Liegen Netto und Steuer vollständig vor, muss ein zusätzlich ausgewiesenes Gruppenbrutto exakt ihrer Summe entsprechen. Die Gesamtsumme darf den Rechnungsbetrag nicht überschreiten. Sind alle Gruppensummen vollständig bekannt, muss sie ihm exakt entsprechen.
- `kleinunternehmerHinweis: true` bestätigt einen tatsächlich ausgewiesenen zutreffenden Hinweis auf die Kleinunternehmerbefreiung. Der Funktion ist keine freie Textinterpretation übertragen. Der Vorschlag `KLEINUNTERNEHMER_HINWEIS_AT` lautet „Umsatzsteuerfrei aufgrund der Kleinunternehmerregelung gemäß § 6 Abs. 1 Z 27 UStG 1994.“ Ein Kleinunternehmerhinweis auf einem bestätigt steuerpflichtigen Umsatz wird als widersprüchlich gemeldet. Bei bestätigter Kleinunternehmerbefreiung wird ein ausgewiesener gesonderter Steuerbetrag (auch null Euro als Zahl 0) oder ein positiver Steuersatz als Mangel behandelt; ein nur intern erfasster Nullbetrag ist als nicht ausgewiesen (`null`) zu übergeben.

### Empfänger-UID

`pruefeEmpfaengerUidAT` ist eigenständig verwendbar. Die zusätzliche UID-Pflicht greift bei vollständigen Rechnungen über 10.000 € brutto (ab 1.000.001 Cent), wenn der Aussteller im Inland Wohnsitz, Sitz, gewöhnlichen Aufenthalt oder Betriebsstätte hat und der Empfänger die Leistung für sein Unternehmen bezieht. Entscheidend ist der konkrete Leistungsbezug. [§ 11 Abs. 1 Z 3 lit. b und Abs. 6 UStG 1994](https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40273699)

Die eigenständige Prüfung verwendet den exportierten Typ `EmpfaengerUidAngabenAT` für gewöhnliche Inlandsrechnungen in EUR.

- `bruttobetrag` ist der Gesamtbetrag als nichtnegative sichere Ganzzahl in Cent oder `null` für einen unbekannten Betrag.
- `vereinfacht` ist `true` bei gewählter und bereits als zulässig beurteilter vereinfachter Form, `false` bei vollständiger Form oder `null`, wenn die Voraussetzung unbekannt ist. Bei zulässig vereinfachter Form entfällt die zusätzliche UID-Pflicht.
- `ausstellerInland` ist `true`, wenn der Aussteller im Inland Wohnsitz, Sitz, gewöhnlichen Aufenthalt oder Betriebsstätte hat, `false`, wenn nichts davon zutrifft, oder `null` bei unbekanntem Inlandsbezug.
- `unternehmerischerBezug` ist `true` bei tatsächlichem Leistungsbezug für das Unternehmen, `false` bei fehlendem unternehmerischem Bezug oder `null` bei unbekanntem Bezug.

Der exportierte Typ `EmpfaengerUidAT` bestimmt die Varianten von `empfaengerUid.art` und ihre Zusatzfelder.

| `empfaengerUid.art` | Bedeutung und Zusatzfeld |
| --- | --- |
| `angegeben` | `uid` ist die vom Aufrufer zugeordnete UID als Zeichenkette, auch eine ausländische UID. |
| `keine-gueltige-uid` | Der Empfänger besitzt bestätigt keine gültige UID. `hinweisVorhanden` ist `true`, wenn der Ersatzhinweis tatsächlich ausgewiesen ist, sonst `false`. |
| `nicht-bekanntgegeben` | Der Empfänger hat die UID bestätigt nicht bekanntgegeben. `hinweisVorhanden` gibt wie oben an, ob der Ersatzhinweis tatsächlich ausgewiesen ist. |
| `fehlt` | Die Angabe fehlt. Kein Zusatzfeld. |
| `unbekannt` | Der Sachverhalt ist unbekannt. Kein Zusatzfeld. |

Bei feststehender Pflicht ist der Ersatzhinweis `EMPFAENGER_UID_HINWEIS_AT` („Keine UID angegeben“) für `keine-gueltige-uid` und `nicht-bekanntgegeben` vorgesehen.

Die Prüfung dieses Hinweises ist **keine Feststellung der Vorsteuerabzugsberechtigung** des Kunden. Eine behördliche UID-Bestätigung oder Empfänger-UID-Formatprüfung ist nicht Gegenstand der Funktion; eine leere Zeichenkette oder der Ersatzhinweis selbst ist keine UID. [BMF – UStR 2000 Rz 1554](https://findok.bmf.gv.at/findok/?segmentId=7cb11139-3a22-4581-aafe-3e3c42c75f01) · [#18](https://github.com/Speicherstadt/haben-at/issues/18)

| Rückgabe `status` der Empfänger-UID-Prüfung | Bedeutung |
| --- | --- |
| `nicht-erforderlich` | Gesetzliche zusätzliche Pflicht besteht im beurteilten Fall nicht |
| `angegeben` | Empfänger-UID als solche übergeben |
| `fehlt` | Pflichtangabe fehlt |
| `hinweis` / `hinweis-fehlt` | Bestätigter Ausnahmefall nach Rz 1554 mit / ohne tatsächlich ausgewiesenen Hinweis |
| `pruefen` | Unbekannte entscheidende Voraussetzung oder ungültiger Gesamtbetrag |

### Ergebnis und Grenzen

Die Gesamtprüfung liefert `status: "ok"` (vorgelegte Merkmale vollständig im unterstützten Fall), `"mangel"` (fehlende oder widersprüchliche Merkmale) oder `"pruefen"` (Sachverhalt nicht sicher beurteilbar, vorrangig vor Mängeln). Die getrennten Listen `fehlend`, `mangel` und `klaerung` enthalten stabile fachliche Kennungen; dazu kommen zulässige Vereinfachung und die gegebenenfalls anzuwendenden Hinweistexte sowie das Ergebnis der Empfänger-UID-Prüfung. Bei nicht unterstütztem Sachverhalt oder Rechtsstand wird keine Merkmalsprüfung vorgetäuscht.

Nicht enthalten sind Reverse Charge, Auslandsgeschäfte, weitere Steuerbefreiungen, Fremdwährungen, Anzahlungen, Berichtigungen, gemischte steuerliche Behandlungen, abschnittsweise Abrechnung, Geschäftsbriefpflichten, automatische Eingangsbelegprüfung und XML-Anforderungen. Solche Fälle sind vom Aufrufer als Sonderfall einzuordnen.

Bei bestätigten historischen Umsätzen mit gesetzlichem Photovoltaik-Nullsteuersatz übergibt der Aufrufer `fall: "sonderfall"`. Die Prüfung für gewöhnliche steuerpflichtige Inlandsumsätze setzt einen positiven Steuersatz voraus. Die zeitliche und steuerliche Einordnung liegt beim Aufrufer. Die Steuersatzregeln für Eingangsbelege sind unter [#36](https://github.com/Speicherstadt/haben-at/issues/36) beschrieben.

§ 11 Abs. 5 UStG erlaubt einen Sammelsteuerbetrag, wenn die Maschine die Steuer ermittelt und den Betrag in der Rechnung angibt. Zusätzlich muss der Steuersatz für jeden Rechnungsposten ausgewiesen sein. Die derzeitige API prüft diese Darstellungsform nicht automatisch. Bestätigte Fälle sind mit `fall: "sonderfall"` zur manuellen Prüfung zu übergeben. Ob die automatische Prüfung später aufgenommen wird, ist eine offene Umfangsentscheidung für den Maintainer. [§ 11 Abs. 5 UStG 1994](https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40273699)

Die Nummerneindeutigkeit, Kundenzuordnung, festgeschriebene Rechnung und Prüfung richtiger Steuerberechnung bleiben bei den bestehenden Systemen. Es erfolgt kein Eingriff in das deutsche Verhalten, kein neuer Editor und keine Datenbankänderung; die Einbindung in Haben erfolgt später über [haben#2811](https://github.com/Speicherstadt/haben/issues/2811).

Die Testdateien `src/rechnungsmerkmale.test.ts` und `src/empfaenger-uid.test.ts` sichern insbesondere die Grenzen 399,99/400,00/400,01 € und 9.999,99/10.000,00/10.000,01 €, B2B/B2C, unbekannte Voraussetzungen, den Ersatzhinweis bei 12.000 €, Aussteller-UID, fehlende Leistungszeit und Kleinunternehmerrechnungen unabhängig vom Betrag ab 2025 ab.
