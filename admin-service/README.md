# Panel Muczka

Panel nie przechowuje tokenów w przeglądarce ani repozytorium i nie wymaga bazy.
Serwer przetwarza grafikę, a następnie zapisuje niezmieniony oryginał, WebP
(tylko gdy piksele po konwersji są identyczne i plik jest mniejszy), miniaturę,
JPEG do udostępniania oraz katalog `comics.js` w **jednym** commicie na osobnej gałęzi. Panel sam otwiera PR do main i scala go metodą squash, tylko jeśli GitHub zezwala na scalenie.
Nie wykonuje force-push i nie nadpisuje istniejących pasków. Aktualne
GitHub Actions publikują witrynę. Każdy zapis wymaga kliknięcia Opublikuj.

## Jednorazowe uruchomienie produkcyjne

1. Właściciel repozytorium tworzy prywatną [GitHub App](https://github.com/settings/apps/new)
   (np. „Muczek Admin”). Homepage: `https://muczek.pl`; callback:
   `https://admin.muczek.pl/oauth/callback`. Bez webhooków, bez device flow,
   bez automatycznego żądania autoryzacji przy instalacji. Włącz wygasające
   user access tokens. Repository permissions: **Contents: Read and write** oraz **Pull requests: Read and write**,
   poza obowiązkowym Metadata bez innych uprawnień. Installation: only on
   this account. Zainstaluj tylko w `maciekbanas/muczek`.
2. Wygeneruj Client Secret i zachowaj go prywatnie. Client ID i Client Secret
   wpisz **wyłącznie** w konfigurację serwera (nie w repo ani chat).
3. Uruchom serwis Node/Docker na hostingu z HTTPS. Przykład: Render, New →
   Blueprint, wybierz repozytorium Muczka i plik `render.yaml`. Wybierz plan
   Free, jeśli jest dostępny; sprawdź warunki i nie uruchamiaj płatnego planu bez zgody.
   Podaj `GITHUB_CLIENT_ID` i `GITHUB_CLIENT_SECRET` w sekcji Environment.
   Konfiguracja zawiera `PUBLIC_ORIGIN=https://admin.muczek.pl`.
   Free może zasypiać po bezczynności.
4. W hostingu dodaj custom domain `admin.muczek.pl`. U dostawcy DNS dodaj
   dokładnie rekord CNAME wskazany przez hosting. Nie ruszaj rekordów muczek.pl
   i www.muczek.pl. Poczekaj na HTTPS. Nie używaj panelu przed HTTPS.
5. [GitHub Pages](https://github.com/maciekbanas/muczek/settings/pages) powinien
   mieć źródło **GitHub Actions**, żeby generowane linki `/share/...` nie
   były nadpisywane przez automatyczny Jekyll. Panel nie zmienia tego ustawienia.
6. Po uruchomieniu backendu wejdź na `https://muczek.pl/admin/`. Przekieruje
   do `https://admin.muczek.pl/`. Kliknij logowanie przez GitHub i upewnij się,
   że to konto maciekbanas. Serwer sprawdza jego GitHub ID 74212933 i ID repozytorium.
   Sekrety i krótkotrwałe tokeny są wyłącznie w backendzie, sesja jest w pamięci
   (restart wymaga ponownego logowania). Wylogowanie usuwa sesję.

Backend nie zmienia domen ani ustawień repozytorium. Samo scalenie PR nie uruchomi
hostingu i nie udzieli dostępu GitHub App. Bez konfiguracji nie ma dostępu do zapisu.

## Aktualizacja istniejącej aplikacji GitHub App
Jeśli panel powstał przed włączeniem publikacji przez PR, w GitHub Settings → Developer settings → GitHub Apps → Muczek Admin → Permissions & events dodaj **Pull requests: Read and write**. Zapisz zmiany, zaakceptuj nowe uprawnienia instalacji aplikacji tylko dla repozytorium Muczka i zaloguj się ponownie w panelu. Contents pozostaje Read and write. Reguła main „Require a pull request before merging” pozostaje aktywna. Nie dodawaj wyjątków, nie wyłączaj zabezpieczeń ani nie udostępniaj sekretów. Po wdrożeniu nowego commita na Render opublikuj rzeczywisty nowy pasek.

Jeżeli GitHub nie zezwoli na merge, panel pokaże link do PR oraz komunikat zamiast potwierdzenia publikacji. Nie twórz drugiego PR dla tego samego adresu. Jeżeli nie udało się utworzyć PR, można ponowić próbę z identycznym obrazem i metadanymi po przywróceniu dostępu; panel wykorzysta wyłącznie pasujący commit bez nadpisywania gałęzi.

## Testy bez publikacji

`python3 -m pip install -r requirements.txt`, a następnie `npm ci && npm test` w tym katalogu. Testy używają atrap GitHub i danych testowych,
nie wymagają prawdziwych tokenów i nie wysyłają komiksów do GitHub.
Z roota: `node --test tools/build.test.mjs`.

Dokumentacja: [GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app),
[autoryzacja użytkownika](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app),
[Render](https://render.com/docs/free), [custom domains](https://render.com/docs/custom-domains).
