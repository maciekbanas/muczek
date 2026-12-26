# Muczek i Przyjaciele

## Archiwum

Każdy pasek w `comics.js` może mieć pole `thumbnail` ze ścieżką do lekkiej
miniatury JPG (najlepiej 400 × 250 px). Bez tego pola archiwum używa osobnej
grafiki `shareImage`, a jeśli jej nie ma, pokazuje sam tytuł i datę.
Pełna grafika ładuje się dopiero po otwarciu paska.

Test budowania: `node --test tools/build.test.mjs`.

## Panel administracyjny

Panel online: `https://muczek.pl/admin/` (po jednorazowej konfiguracji hostingu).
Instrukcja uruchomienia i testów: [admin-service/README.md](admin-service/README.md).
