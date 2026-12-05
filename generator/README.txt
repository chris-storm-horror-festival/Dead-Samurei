SECRET TALES – PSX PRE-RENDER GENERATOR
Alpha 0.1 – macOS / Browser

STARTEN
1. ZIP entpacken.
2. start.command per Rechtsklick -> Öffnen starten.
3. Ein Browserfenster öffnet sich automatisch.
4. Für den Kiko-3D-Viewer ist eine Internetverbindung erforderlich (Three.js wird von jsDelivr geladen).

FUNKTIONEN
- Beispielraum oder eigenes JPG/PNG/WEBP-Bild laden.
- Freiform-Polygone durch Ziehen mit der Maus markieren.
- Zonen klassifizieren: Boden, Wand, Objekt, Tür, Fenster, Hindernis, Licht, Decke, Treppe, Interaktionspunkt.
- Namen und Beschreibungen pro Zone ergänzen.
- Begehbarkeit und Kollisionshöhe definieren.
- Kiko GLB als Größen- und Positionsreferenz im Bild verschieben und skalieren.
- Lokale Helligkeitsanalyse mit Licht-/Schattenhinweisen.
- Export eines ZIP-Pakets mit den ausgewählten Dateien (Hintergrund, level.json, Lichtanalyse, SVG-Vorschau, README, Kiko-Referenzdaten).

WICHTIGE GRENZEN
- Kiko ist ausschließlich eine Referenzfigur und wird absichtlich nicht in den Level-Export aufgenommen.
- Die Raumflächen werden nicht automatisch semantisch erkannt. Die Freiform-Markierungen sind die maßgebliche Annotation.
- Der Lichtassistent verwendet lokale Helligkeitsmessung und Regeln. Er ist keine externe KI und rekonstruiert keine verdeckten 3D-Geometrien.
- Der Export liefert ein strukturiertes Pre-Render-Levelpaket mit Bildkoordinaten und Zonen. Er erzeugt noch keine vollständige 3D-Szene oder spielfertige Physik-Engine. Ein nachgelagerter Importer muss die 2D-Zonen in die jeweilige Spiel-Engine übertragen.
- Three.js und GLTFLoader werden zur Laufzeit über jsDelivr geladen. Internetverbindung nötig, damit Kiko in 3D dargestellt wird.

KIKO-MODELL
Das im Editor enthaltene Preview-GLB wurde zur Ladezeit-Reduktion auf 1024px-Texturen optimiert.
Geprüft nach der Optimierung: 1 Skin, 66 Joints und die Clips Running, Walking sowie idel.
Die Animation idel wird in der kleinen Referenzansicht abgespielt. Das GLB selbst ist nicht Bestandteil des Level-ZIP-Exports.
