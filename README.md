# vali

## WHOOP-Schlaf-Widget für den iPhone-Homescreen

`whoop-schlaf.js` läuft in der kostenlosen App [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) und zeigt die letzte Nacht: Schlafdauer, Sleep Performance sowie Tief-, REM- und Leichtschlaf und Wachzeit.

### Einrichtung

1. **WHOOP-App anlegen:** Auf [developer.whoop.com](https://developer.whoop.com/docs/developing/getting-started) das *Dashboard* öffnen, mit dem normalen WHOOP-Konto anmelden, ein Team anlegen (falls gefragt) und eine App erstellen.
   - Scope: `read:sleep` (und `offline`, falls es zur Auswahl steht)
   - Redirect URL, exakt so: `http://localhost:8000/callback`
   - Client ID und Client Secret bereithalten
2. **Skript einfügen:** In Scriptable auf **+** tippen, den ganzen Inhalt von `whoop-schlaf.js` einfügen und das Skript „WHOOP Schlaf“ nennen.
3. **Verbinden:** Skript starten, Client ID und Client Secret eingeben, bei WHOOP anmelden und zustimmen. Sobald „Fertig!“ erscheint, das Fenster schließen. Danach kommt eine Vorschau.
4. **Widget hinzufügen:** Homescreen gedrückt halten → *Bearbeiten* → *Widget hinzufügen* → Scriptable → klein oder mittel. Dann das Widget gedrückt halten → *Widget bearbeiten* → bei *Script* „WHOOP Schlaf“ wählen.

### Gut zu wissen

- Client ID, Client Secret und Tokens liegen nur im Schlüsselbund des iPhones. **Nie in dieses Repo schreiben.**
- Das Widget bittet iOS alle 30 Minuten um neue Daten. Den genauen Zeitpunkt bestimmt iOS.
- Ohne Verbindung bleibt die letzte Nacht mit „Stand …“ stehen. Bei „Neu anmelden“ das Skript in Scriptable starten und *Neu anmelden* wählen.
- Falsche Client ID oder falsches Secret eingegeben? *Zugangsdaten löschen* wählen und das Skript neu starten.
- Nickerchen werden nicht angezeigt.

### Test

`node test/run.js` prüft das Skript mit nachgebautem Scriptable und nachgebauter WHOOP-API.
