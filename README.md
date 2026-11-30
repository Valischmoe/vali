# Kalorien Tracker

Eine einfache Web-App zum Erfassen von Kalorien und Makronährstoffen. Sie läuft komplett im Browser, braucht keinen Server und kein Konto, und alle Daten bleiben lokal auf deinem Gerät (`localStorage`). Für die Online-Suche und den Scanner wird nur der Suchbegriff bzw. Barcode an Open Food Facts geschickt.

## Funktionen

- **Tagebuch:** Einträge nach Frühstück, Mittagessen, Abendessen und Snacks, mit Fortschrittsring für die Kalorien und Balken für Eiweiß, Kohlenhydrate und Fett. Mit den Pfeilen wechselst du zwischen den Tagen.
- **Lebensmittel-Suche:** etwa 60 eingebaute Lebensmittel, dazu ab 3 Buchstaben eine Online-Suche in [Open Food Facts](https://world.openfoodfacts.org) mit Millionen Markenprodukten. Mengen-Schnellwahl per Knopfdruck.
- **Portionsgrößen:** Statt Gramm lassen sich Einheiten wie „Scheibe“, „Stück“, „EL“, „TL“, „Glas“, „Becher“ oder „Krügerl“ wählen. Die eingebauten Lebensmittel haben passende Einheiten, Online-Produkte ihre Portionsgröße, eigene Lebensmittel eine selbst festgelegte Portion.
- **Barcode-Scanner:** Scannt Verpackungen mit der Handykamera und holt die Nährwerte aus Open Food Facts. Der Barcode lässt sich auch eintippen. Unterstützte Browser nutzen den eingebauten Barcode-Detector, alle anderen (z. B. iPhone) laden dafür ZXing nach.
- **Favoriten:** Lebensmittel mit ☆ merken, sie stehen dann ganz oben. Zuletzt verwendete Lebensmittel folgen direkt danach.
- **Eigene Gerichte:** Rezepte aus mehreren Zutaten mit Portionenzahl anlegen und dann portionsweise eintragen.
- **Wie am Vortag:** Eine leere Mahlzeit lässt sich mit einem Tipp vom Vortag übernehmen.
- **Manuelle Einträge:** frei eingeben und optional als eigenes Lebensmittel speichern.
- **Wasser-Tracker:** Gläser à 250 ml antippen, Tagesziel einstellbar.
- **Statistik:** Zeitraum 7, 30 oder 90 Tage. Kennzahlen (Ø Kalorien, Tage im Ziel, Serie und Rekord, Ø Wasser), Kalorien-Diagramm mit Ziellinie und Tabellenansicht, Makro-Verteilung und Gewichtskurve. Werte erscheinen beim Antippen. Gewicht lässt sich auch für vergangene Tage nachtragen.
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
