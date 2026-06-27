# Z-SENSOR-SUITE

> Hochmodernes Cyber-Dashboard (Cyberpunk-/Military-Look) mit 4 Sensor-Modulen.
> 100 % client-side — kein Backend, keine Daten-Exfiltration. Läuft vollständig
> lokal im Browser des Mobilgeräts.

![theme](https://img.shields.io/badge/theme-cyberpunk%2Fmilitary-00ff9c) ![backend](https://img.shields.io/badge/backend-NONE-00e5ff) ![hosting](https://img.shields.io/badge/hosting-GitHub%20Pages-ffb000)

## Module

| # | Modul | Web-API | Funktion |
|---|-------|---------|----------|
| 1 | **BLE-Radar** | Web Bluetooth API | Scannt BLE-Geräte, liest RSSI, berechnet Distanz (Log-Distance Path-Loss), animierter Canvas-Radar |
| 2 | **Web-Sonar** | Web Audio API + getUserMedia | Hochfrequenter Ping + Echo-Erkennung → Distanz = (c·Δt)/2, Oszilloskop |
| 3 | **Magneto-Detektor** | Generic Sensor API (Magnetometer) | \|B\| = √(X²+Y²+Z²), analoge Tacho-Nadel + Live-Graph, Klick-Sound + Vibration bei Anomalien |
| 4 | **LiFi-System** | Screen + Camera API | Optische Datenübertragung: Sender blinkt Schwarz/Weiß (Binärcode), Empfänger dekodiert via Kamera-Helligkeit (CRC8-validiert) |

## Eigenschaften

- **Düsterer Cyberpunk-/Military-Look**: schwarzer Hintergrund, neongrüne & cyanfarbene Akzente, Monospace-Schrift, Scanlines, Glow-Effekte, Eckklammern
- **Voll responsive**: Desktop-Sidebar, mobile horizontale Modul-Leiste
- **Sticky Header & Footer** mit Live-Uhr und Daten-Ticker
- **Graceful Degradation**: Jedes Modul hat einen **LIVE-Modus** (echte Hardware-APIs) und einen **SIM-Modus** (Demo-Daten), der automatisch aktiviert wird, wenn die Hardware-API nicht verfügbar ist
- **Keine Build-Schritte**: Reines HTML5 + Tailwind CSS (CDN) + natives, modulares JavaScript (ES Modules)

## Nutzung auf GitHub Pages

Diese App ist für GitHub Pages optimiert. Da alles client-side läuft, funktioniert sie direkt nach dem Push:
`https://luwebpi.github.io/tap/`

## Lokale Nutzung

Einfach `index.html` in einem modernen Browser öffnen — oder lokal einen Server starten:

```bash
cd static-app
python3 -m http.server 8080
# öffne http://localhost:8080
```

## Browser-Anforderungen

| API | Browser |
|-----|---------|
| Web Bluetooth | Chrome/Edge (Android), ChromeOS, macOS (teilweise) |
| Web Audio | Alle modernen Browser |
| getUserMedia (Kamera/Mikro) | Alle modernen Browser (HTTPS erforderlich) |
| Magnetometer (Generic Sensor) | Chrome/Edge (Android, teils hinter Flags/Permissions-Policy) |
| Vibration | Chrome/Edge/Android (iOS Safari eingeschränkt) |

> **Wichtig:** Die Sensor-APIs benötigen **HTTPS** (GitHub Pages liefert automatisch HTTPS).
> Auf iOS sind einige APIs (Bluetooth, Magnetometer) eingeschränkt.

## Protokoll (LiFi)

```
[PREAMBEL 16b 1010…][START 0x7E][LÄNGE 16b][DATA …][CRC8 8b][END 0x7E]
```
- Preambel: Takt-Synchronisation & Helligkeits-Kalibrierung
- CRC8 (Polynom 0x07) sichert die Datenintegrität

## Lizenz

MIT — frei verwendbar.
