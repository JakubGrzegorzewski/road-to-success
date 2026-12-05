# Design „Drogi do sukcesu”

Brief i system wizualny aplikacji. Pisany jako zadanie dla projektanta (albo dla AI), które zastąpiło krótkie „popraw wygląd”. Każda zmiana wyglądu powinna się z nim zgadzać.

## Brief

**Czym jest aplikacja.** Planer prób na stopnie harcerskie i instruktorskie (Przewodnik, Podharcmistrz, Harcmistrz, Harcerz Orli, Harcerz Rzeczypospolitej). Działa offline, na telefonie i komputerze, synchronizuje urządzenia opiekuna i podopiecznego.

**Dla kogo.** Harcerze i instruktorzy, zwykle 16–30 lat. Na telefonie: szybki podgląd, status zadania, komentarz na zbiórce albo na obozie. Na komputerze: pisanie treści zadań, dobieranie wymagań, PDF dla kapituły.

**Główne zadanie interfejsu.** Na ekranie próby od razu widać, jak daleko jest próba: ile zadań jest zakończonych i ile wymagań jest już pokrytych. Pisanie zadań ma być wygodne, a przypisanie wymagań i fragmentów idei szybkie.

**Czego nie zmieniamy.** Funkcje, teksty przycisków, struktura danych, PDF, nazwy klas używane w testach E2E, czcionka Museo i logo (kręta droga z gwiazdą).

**Problemy obecnej wersji.**

- Szare tła z grafiką drogi (`background.svg`) na kartach i zadaniach zlewają się z tekstem; na stronie głównej nazwiska nachodzą na lilijkę.
- Brak hierarchii na ekranie próby: wybór stopnia, osób, idea i zadania mają tę samą wagę. Nie widać postępu.
- Zadania mają grube, 4-pikselowe ramki w kolorze statusu; wymagania to ciemne, ciężkie przyciski.
- Kolory nie przechodzą kontrastu WCAG (biały tekst na `#329ED5`, `#10B981`, `#F59E0B`).
- Formularz „Dodaj osobę” i okna dialogowe są zawsze ciemne, także w jasnym motywie.
- Przyciski mają 12 px tekstu i powiększają się po najechaniu. Logo w pasku jest przycięte u góry.
- Ciemny, ciężki stopka-pasek na komputerze, obrócony znak wodny stopnia w tle.

## Koncepcja: szlak

Logo to droga prowadząca do gwiazdy, a próba to droga do stopnia. Ten motyw jest jedyną ozdobą aplikacji:

- Na ekranie próby zadania leżą na **szlaku**: pionowa linia łączy ponumerowane punkty, a kolor punktu to status zadania. Szlak kończy się gwiazdą przy przycisku „Dodaj zadanie”.
- Każda karta próby na stronie głównej ma **pasek szlaku**: jeden odcinek na zadanie, w kolorze jego statusu.

Cała reszta jest spokojna: jasne powierzchnie, cienkie linie, kolor tylko tam, gdzie coś znaczy.

## Kolory

| Token | Jasny | Ciemny | Do czego |
|---|---|---|---|
| `--ink` / `--text` | `#1E272B` | `#E6ECE9` | tekst |
| `--paper` / `--surface` | `#EFF3F0` | `#151B1E` | tło strony (szarozielone, jak mundur) |
| `--surface-raised` | `#FFFFFF` | `#1F282C` | karty, okna |
| `--slate` | `#262F33` | `#0E1315` | górny pasek, dolna nawigacja (kolor marki) |
| `--accent-fill` | `#1F7FB3` | `#1F7FB3` | tło przycisków z białym tekstem (4,6:1) |
| `--secondary-color` | `#1F7FB3` | `#62B9E6` | linki, obramowania, fokus |
| `--star` | `#329ED5` | `#329ED5` | gwiazda w logo, tylko dekoracyjnie |
| `--line` / `--border` | `#D6DED9` | `rgba(230,236,233,.12)` | linie i obramowania |

Statusy zadań (punkt na szlaku, pasek na karcie, pigułka statusu):

| Status | Kolor |
|---|---|
| Stworzone | `#6B7B83` |
| W trakcie | `#1F7FB3` |
| Zakończone | `#15865B` |
| Nieudane | `#C8372D` |

Kolor stopnia (`colorHex` z `ranks.json`: granatowy Przewodnik, zielony Podharcmistrz, czerwony Harcmistrz, bordowy HO/HR) to cienki akcent na karcie próby i w nagłówku próby.

## Typografia

Jedna rodzina: **Museo** (już w projekcie, działa offline), tylko trzy grubości: 300, 500 i 700, bez kursywy. Inne grubości w CSS trafiają do najbliższej z nich (100–300 → 300, 400–500 → 500, 600–900 → 700).

- Tytuły stron i nazwa stopnia: Museo 700, 34 px (telefon 28 px), ciasne światło (`letter-spacing: -0.01em`).
- Nagłówki sekcji: Museo 700, 20 px.
- Tekst: Museo 500, 16 px, interlinia 1,55. Etykiety i podpisy: 14 px / 13 px.
- Tekst zawsze wyrównany do lewej (bez justowania, które w polszczyźnie robi dziury). Idea stopnia i poradniki: maks. ok. 70 znaków w linii.
- Bez wersalików w etykietach, bez dodatkowych „nadtytułów”.

## Układ

```
Komputer, ekran próby
┌──────────────────────────────────────────────────────────┐
│ ▲ Próby  Synchronizacja  Ustawienia  Pomoc   ● sync  PL ▾ │  pasek 60 px
├──────────────────────────────────────────────────────────┤
│  [lilijka]  Przewodnik                                    │  nagłówek próby
│             Stopień ▾   Podopieczny ▾   Opiekun ▾   [+]   │
│  ▬▬▬▬▬▬▭▭▭  2 z 5 zadań zakończonych   12 z 20 wymagań    │  postęp
│                                                           │
│  Idea stopnia (cytat, zaznaczone fragmenty)               │
│  ▸ Pokaż wymagania   ▸ Pokaż wybrane wymagania            │
│  Uwagi ogólne                                             │
│                                                           │
│  ①─┬ Zadanie 1 ─────────────────────────── [status ▾]     │  szlak
│    │                                                      │
│  ②─┼ Zadanie 2                                            │
│    │                                                      │
│  ★ └ [ + Dodaj zadanie ]                                  │
│                                        [👁 Podgląd]        │
└──────────────────────────────────────────────────────────┘
```

- Strona główna: tytuł wyrównany do lewej, siatka kart (`auto-fill, min 280 px`). Karta: ikona stopnia, nazwa stopnia, podopieczny i opiekun, pasek szlaku, liczba zakończonych zadań, odznaka komentarzy. Usuwanie to cicha ikona w rogu karty. „Dodaj nową próbę” i „Zaimportuj kopię” to karty z przerywaną ramką na końcu siatki.
- Formularze i ustawienia: kolumna 720 px, sekcje jako płaskie karty z cienką ramką.
- Telefon (< 600 px): ten sam układ w jednej kolumnie, dolna nawigacja, okna jako arkusze od dołu, cele dotyku ≥ 44 px.

## Zasady

1. **Szlak to jedyna ozdoba.** Bez grafiki drogi w tle kart, bez obróconego znaku wodnego, bez powiększania przycisków po najechaniu.
2. **Kolor znaczy.** Niebieski to akcja, kolory statusów to statusy, kolor stopnia to stopień. Nic więcej nie jest kolorowe.
3. **Płasko i spokojnie.** Promienie: 8 px kontrolki, 14 px karty, 20 px arkusze. Cienka ramka zamiast cienia; cień tylko dla rzeczy, które unoszą się nad treścią (menu, okna, przycisk podglądu).
4. **Oba motywy z tych samych tokenów.** Żadnych kolorów wpisanych na sztywno w komponentach.
5. **Dostępność:** kontrast AA, widoczny fokus, `prefers-reduced-motion`, cele dotyku 44 px.
6. **Ruch tylko w odpowiedzi na działanie** (rozwinięcie, otwarcie okna, zmiana statusu).

## Odrzucone pomysły

- Znaki szlaków turystycznych (biały–kolor–biały) jako statusy: zbyt dosłowne, a kolory szlaków PTTK nie pokrywają się ze statusami.
- Osobna czcionka nagłówkowa: Museo 700 daje wystarczający kontrast z tekstem, a druga rodzina to dodatkowe kilobajty offline.
