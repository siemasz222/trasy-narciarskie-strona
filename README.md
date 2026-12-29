# Trasy narciarskie

Wyszukiwarka ośrodków narciarskich w Europie (1557 ośrodków w 38 państwach, każdy z co najmniej 2 km tras).

## Co potrafi

- Filtr łącznej długości tras (0–1000 km).
- Minimalny udział procentowy tras zielonych, niebieskich, czerwonych i czarnych. Zielone i niebieskie można łączyć w jedną grupę „łatwe”, liczoną jako udział w całości.
- Minimalna ocena narciarzy w skali 1–5, z jednym miejscem po przecinku.
- Ulubione: serduszko przy ośrodku i przycisk „Ulubione”, który pokazuje tylko zaznaczone (zapamiętywane w przeglądarce).
- Ceny karnetu dziennego dla ok. 1340 ośrodków (dla kilku też krótszego, 4 lub 3 godziny), przeliczone na złote po kursie NBP; sortowanie po cenie. Ok. 80 cen zebranych ręcznie jest w `scripts/ceny_karnetow.tsv`, resztę pobiera z skiresort.com `python3 scripts/skiresort_prices.py` (do `scripts/ceny_skiresort.tsv`), a plik `public/prices.json` buduje `python3 scripts/build_prices.py`.
- Grubość pokrywy śnieżnej w nawiasie przy dolnej i górnej stacji (ok. 600 ośrodków z aktualnym raportem w skiresort.com; dotknięcie otwiera raport). Dane pobiera `python3 scripts/snow.py` do `public/snow.json`; workflow „GitHub Pages” w publicznym repozytorium robi to codziennie rano i przy każdym wdrożeniu, bez commita. Dodatkowe dopasowania ośrodków: `scripts/snieg_dopasowania.tsv`. Dane starsze niż 7 dni się nie pokazują.
- Zakładka „Oferty biur”: wyjazdy narciarskie 7 biur (SnowShow, Taksidi, Wysocki-Ski, Rainbow, Wygoda.SKI, Jafi Sport, Allegra) z filtrami terminu, długości, dojazdu, skipassu, wielkości pokoju i last minute; śledzenie cen wyjazdów i biur zapisane w przeglądarce. Dane pobiera `python3 scripts/oferty.py` do `public/offers.json`. Dopasowanie do ośrodków: `scripts/oferty_osrodki.tsv`; oceny biur i lista biur pokazanych tylko jako linki (ich regulaminy zabraniają kopiowania albo strona nie daje się odczytać): `scripts/biura.json`. Oferty odświeża codziennie workflow w publicznym repozytorium. Ośrodek z aktualnymi ofertami ma link „Oferty” z ich liczbą, ośrodek bez ofert ma szare „Oferty 0”, oferta ma znacznik „Ośrodek”, z obu miejsc można wrócić, a filtr „Tylko z ofertami biur podróży” zawęża listę ośrodków. Ośrodki można sortować po liczbie ofert.
- Na telefonie można dodać stronę do ekranu głównego (menu przeglądarki, „Dodaj do ekranu głównego” lub „Zainstaluj aplikację”): ma własną ikonę i otwiera się na pełnym ekranie jak aplikacja.
- Wyszukiwarka ośrodka po fragmencie nazwy (na górze strony): pokazuje listę pasujących ośrodków do wyboru i na czas szukania wyłącza filtry.
- Wyciągi z podziałem na kanapy, gondole i orczyki (z ikonami), filtr minimalnej liczby kanap i gondoli.
- Państwa, wysokość dolnej i górnej stacji, przewyższenie, liczba wyciągów, ukrywanie ośrodków wchodzących w skład większych systemów.
- Tabela pogrupowana według państw albo jedna wspólna lista. Każda kolumna sortuje się po kliknięciu nagłówka (km albo %).
- Przy każdym ośrodku: **Mapa tras** (najnowsza oficjalna mapa panoramiczna jako grafika, ze skimap.org) i strona ośrodka.
- Dojazd z Białegostoku: odległość drogowa i orientacyjny czas jazdy, przycisk otwierający trasę w Google Maps (miejscowość startową można zmienić), sortowanie i filtry maksymalnej odległości i czasu.
- Kopiowanie wyników jako CSV do arkusza. Filtry zapamiętują się w przeglądarce.

## Uruchomienie

Statyczna strona bez kroku budowania:

```bash
cd public && python3 -m http.server 8000
# otwórz http://localhost:8000
```

## Strona w sieci (GitHub Pages)

Aplikacja działa pod adresem https://siemasz222.github.io/trasy-narciarskie-strona/

Strona jest serwowana z gałęzi `gh-pages`. Po każdej zmianie w `public/` na `main` workflow `.github/workflows/pages.yml` sam kopiuje ten katalog na `gh-pages`.

## Odświeżenie danych

```bash
pip install shapely
curl -o /tmp/ski_areas.geojson https://tiles.openskimap.org/geojson/ski_areas.geojson
python3 scripts/fetch_skimaps.py /tmp/ski_areas.geojson   # najnowsze mapy panoramiczne (kilka minut)
python3 scripts/fetch_distances.py                        # km i czas jazdy z Białegostoku (OSRM)
python3 scripts/build_data.py /tmp/ski_areas.geojson
```

Skrypt liczy kilometry tras według trudności (novice → zielone, easy → niebieskie, intermediate → czerwone, advanced/expert → czarne), wykrywa duplikaty i ośrodki leżące w obrębie większych systemów, a następnie zapisuje `public/resorts.json`. `fetch_skimaps.py` dla każdego ośrodka wybiera najnowszą mapę ze skimap.org i zapisuje ją w `data/skimaps.json`. Gdy nazwa się nie zgadza, link otwiera wyszukiwanie grafik zamiast mapy innego ośrodka. Gdy ośrodek nie ma powiązania ze skimap.org, skrypt szuka obszaru w pobliżu, a potem w wyszukiwarce skimap.org (z kontrolą kraju). Ośrodki z kilku części (np. Sälen) dostają mapę każdej części, a części większych systemów mapę całego systemu. Mapy wybrane ręcznie są w `data/skimaps_overrides.json` (konkretna mapa) i `data/skimaps_areas.json` (obszar skimap.org dla ośrodka) i mają pierwszeństwo.

## Oceny

`data/ratings.json` zawiera oceny ok. 360 popularnych ośrodków, oszacowane na podstawie ogólnego obrazu opinii narciarzy. Pozostałe ośrodki dostają ocenę wyliczoną z parametrów (wielkość, przewyższenie, wysokość, różnorodność tras, wyciągi) i w aplikacji są oznaczone „≈”. To nie są oficjalne oceny żadnego serwisu. Żeby poprawić ocenę, dopisz albo zmień wpis w `data/ratings.json` (`match` to wyrażenie regularne na nazwie bez polskich znaków i akcentów) i uruchom skrypt ponownie.

## Źródła

Dane tras i wyciągów: © współtwórcy OpenStreetMap, OpenSkiMap.org (ODbL).
