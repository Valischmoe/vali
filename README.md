# Kalorien Tracker

Eine einfache Web-App zum Erfassen von Kalorien und Makronährstoffen. Sie läuft komplett im Browser, braucht keinen Server und kein Konto, und alle Daten bleiben lokal auf deinem Gerät (`localStorage`).

## Funktionen

- **Tagebuch:** Einträge nach Frühstück, Mittagessen, Abendessen und Snacks, mit Fortschrittsring für die Kalorien und Balken für Eiweiß, Kohlenhydrate und Fett. Mit den Pfeilen wechselst du zwischen den Tagen.
- **Lebensmittel-Suche:** etwa 60 eingebaute Lebensmittel (Werte pro 100 g). Du gibst die Menge in Gramm ein und die Nährwerte werden berechnet. Zuletzt verwendete Lebensmittel stehen oben.
- **Manuelle Einträge:** frei eingeben und optional als eigenes Lebensmittel speichern.
- **Verlauf:** Balkendiagramm der letzten 7 Tage mit Ziellinie, dazu ein Gewichtsprotokoll.
- **Bedarfsrechner:** Grund- und Gesamtumsatz nach Mifflin-St Jeor, mit einem Zielvorschlag zum Abnehmen, Halten oder Zunehmen.
- **Export/Import** als JSON-Datei zur Sicherung.
- Hell- und Dunkelmodus, für das Handy optimiert, installierbar als App (PWA) und offline nutzbar.

## Starten

Lokal reicht ein einfacher Webserver:

```bash
python3 -m http.server 8000
```

Danach <http://localhost:8000> öffnen. Am Handy kannst du die Seite über „Zum Startbildschirm hinzufügen“ wie eine App installieren. Online stellen lässt sie sich zum Beispiel mit GitHub Pages.

## Dateien

| Datei | Inhalt |
| --- | --- |
| `index.html` | Aufbau der Oberfläche |
| `style.css` | Design |
| `app.js` | Logik und Speicherung |
| `foods.js` | eingebaute Lebensmittel-Datenbank |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | PWA (Offline, Installation) |

## Online stellen (GitHub Pages)

1. Im Repository auf **Settings → Pages** gehen.
2. Unter „Build and deployment“ bei **Source** die Option „Deploy from a branch“ wählen.
3. Den Branch mit der App und den Ordner `/ (root)` auswählen und auf **Save** klicken.

Nach ein bis zwei Minuten ist die App unter `https://<benutzername>.github.io/<repository>/` erreichbar.
