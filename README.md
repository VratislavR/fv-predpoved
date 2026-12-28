# FV predpoveď

Webová appka, ktorá pre zvolené miesto, sklon a natočenie vypočíta výrobu fotovoltickej elektrárne na 7 dní, ocení ju spotovými cenami OKTE a odhadne výrobu za celý rok po mesiacoch. Denný aj ročný výsledok sa dá stiahnuť ako PDF.

## Spustenie na GitHub Pages

1. **Settings → Pages → Source: GitHub Actions**
2. **Actions → Ceny OKTE a web → Run workflow**

Workflow potom sám niekoľkokrát denne stiahne ceny OKTE do `data/okte.json` a nasadí web.

## Lokálne

```bash
npm test
node scripts/fetch-okte.mjs
python3 -m http.server
```

## Ako sa počíta

| Údaj | Zdroj |
|---|---|
| Predpoveď na 7 dní | Open-Meteo, 15-minútové ožiarenie v rovine panelov, teplota, vietor (natívne 15-min dáta sú len na najbližšie dni, ďalej ide o interpoláciu) |
| Typický rok | Open-Meteo archív ERA5, priemer posledných 10 celých rokov |
| Ceny | OKTE, denný trh, 15 min, €/MWh bez DPH a poplatkov |

```
Tc = T + G / (26,9 + 6,2 · v)
P  = kWp · G/1000 · 0,97 · (1 − 0,0035 · (Tc − 25)) · (1 − straty)
```

- `G` ožiarenie panelov (W/m²), `T` teplota vzduchu (°C), `v` vietor (m/s), 0,97 odraz na skle.
- Predvolené straty 14 % zahŕňajú aj menič. Výkon sa oreže na výkon meniča, ak je zadaný.
- Hodnota výroby je súčet výroby × ceny v každej 15-minútovke.
- Slnečný deň = priemerná oblačnosť pod 20 % (jasný deň podľa SHMÚ). Model ERA5 ich dáva menej než stanice: Bratislava asi 42 ročne, SHMÚ uvádza pre nížiny 60 – 75.
- Ročné hodiny svitu appka neuvádza, archív ich nadhodnocuje asi o polovicu (Bratislava 3 122 h, stanica asi 2 075 h). Aj denný svit berte ako orientačný.
- Kontrola na skutočných dátach (28. 12. 2026): Bratislava, juh, 35°, straty 14 % → 1 203 kWh/kWp ročne; PVGIS podľa slovenského predajcu 1 205.

## Obmedzenia

- Teoretický odhad: bez tienenia, snehu, porúch a horizontu. ERA5 má bunky približne 25 km.
- Open-Meteo je zadarmo len na nekomerčné použitie (bez reklám a predplatného) a s limitom na IP adresu.
- Podmienky OKTE pre ďalšie zverejňovanie cien nie sú pri verejnom API jasne uvedené. Pred verejným alebo komerčným použitím si ich overte v OKTE.
- GitHub môže plánované spustenie oneskoriť.

Knižnice v `vendor/`: Leaflet 1.9.4 (BSD-2), pdfmake 0.2.20 (MIT).
