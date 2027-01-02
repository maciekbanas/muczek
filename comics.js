// Kolejność wpisów określa kolejność pasków na stronie (najnowsze na początku).
const comics = [
  {
    "id": "tworzenie-komiksow",
    "date": "2027-01-02",
    "title": "Tworzenie komiksów",
    "alt": "Dwukadrowy komiks. Lis otoczony przez dzieci mówi: „I pamiętajcie dzieci! Tworzenie komiksów to ciężka praca!”. W drugim kadrze, wciąż otoczony dziećmi, myśli: „Och! Kiedy mi w końcu dadzą pójść porysować!”.",
    "compact": true,
    "image": "assets/2026_12_29_tworzenie_komiksow.webp",
    "shareImage": "assets/2026_12_29_tworzenie_komiksow_share.jpg",
    "thumbnail": "assets/thumb_tworzenie-komiksow.jpg"
  },
  {
    "id": "postanowienia-noworoczne",
    "date": "2026-12-31",
    "title": "Postanowienia noworoczne",
    "alt": "Trzykadrowy komiks. Trzy postacie świętują Nowy Rok. Pierwsza postanawia więcej trenować, druga pić mniej kawy. Pan Słonik zaczyna mówić o swoim postanowieniu, a po chwili stwierdza: „Pierdolę”.",
    "compact": true,
    "image": "assets/2026_12_31_postanowienia_noworoczne.webp",
    "shareImage": "assets/2026_12_31_postanowienia_noworoczne_share.jpg",
    "thumbnail": "assets/thumb_postanowienia-noworoczne.jpg"
  },
  {
    "id": "nic-nie-szkodzi",
    "date": "2026-12-30",
    "title": "Nic nie szkodzi",
    "alt": "Mama mówi do synka, by przeprosił za puszczenie bąka. Pan Słonik przyznaj się, że to on i mówi \"Nic nie szkodzi\".",
    "compact": true,
    "image": "assets/2026_12_30_nic-nie-szkodzi.webp",
    "shareImage": "assets/2026_12_30_nic-nie-szkodzi_share.jpg",
    "thumbnail": "assets/thumb_nic-nie-szkodzi.jpg"
  },
  {
    "id": "bajki-na-swieta",
    "date": "2026-12-26",
    "title": "Bajki na Święta",
    "alt": "Dwukadrowy komiks. Córka pyta mamę: „Mamo, czemu tata płacze?”. W drugim kadrze tata płacze, siedząc z dziećmi na kanapie. Mama odpowiada: „Ogląda z dziećmi bajki na święta”.",
    "compact": true,
    "image": "assets/2026_12_26_bajki_na_swieta.webp",
    "shareImage": "assets/2026_12_26_bajki_na_swieta_share.jpg",
    "thumbnail": "assets/thumb_bajki-na-swieta.jpg"
  },
  {
    "id": "sprzatanie",
    "date": "2026-12-24",
    "title": "Sprzątanie",
    "image": "assets/2026_12_23_sprzatanie.webp",
    "shareImage": "assets/2026_12_23_sprzatanie_share.jpg",
    "alt": "Dwukadrowy komiks. Tata w niebieskim swetrze mówi rodzinie: „Kochani! Sprzątanie nie jest najważniejsze przed świętami…”. W drugim kadrze krzywi się z bólu. Córka pyta: „Tatusiu?”, a stojąca obok postać odpowiada: „Chyba stanął na klocku Lego…”.",
    "compact": true,
    "thumbnail": "assets/thumb_sprzatanie.jpg"
  },
  {
    "id": "grinch",
    "date": "2026-12-23",
    "title": "Grinch",
    "image": "assets/2026_12_23_grinch.webp",
    "shareImage": "assets/2026_12_23_grinch_share.jpg",
    "alt": "Dwukadrowy komiks. Mężczyzna w czerwonej czapce niesie choinkę na ramieniu, obok idzie dziecko. Przechodzień woła: „Uważaj pan z tą choinką!”. Mężczyzna odpowiada z uśmiechem: „Sorki Grinch…”.",
    "compact": true,
    "thumbnail": "assets/thumb_grinch.jpg"
  },
  {
    "id": "wyrozumialosc",
    "date": "2026-12-21",
    "title": "Wyrozumiałość",
    "image": "assets/2026_12_21_wyrozumialosc.webp",
    "shareImage": "assets/2026_12_21_wyrozumialosc_share.jpg",
    "alt": "Trzykadrowy komiks. Córka przeprasza tatę, że nie wstała dziś do przedszkola. Tata odpowiada: „Nic nie szkodzi, kochanie, trzeba czasem zrobić sobie przerwę”. Gdy córka pyta: „Mogę wafelka?”, tata marszczy brwi: „Wafelki są dla tych, co wstają do przedszkola…”.",
    "compact": true,
    "thumbnail": "assets/thumb_wyrozumialosc.jpg"
  },
  {
    "id": "potwierdza",
    "date": "2026-12-19",
    "title": "Potwierdza",
    "image": "assets/2026_12_21_potwierdza.webp",
    "shareImage": "assets/2026_12_21_potwierdza_share.jpg",
    "alt": "Jednokadrowy komiks. Uśmiechnięta postać stoi przed słoniem i kolegą w czerwonej czapce. Słoń pyta: „Temu co?”. Kolega odpowiada: „Czat GPT mu potwierdza, że każdy jego pomysł jest świetny…”.",
    "compact": true,
    "thumbnail": "assets/thumb_potwierdza.jpg"
  },
  {
    "id": "zarost",
    "date": "2026-12-19",
    "title": "Zarost",
    "image": "assets/2026_12_zarost.webp",
    "shareImage": "assets/2026_12_zarost_share.jpg",
    "alt": "Trzykadrowy komiks. Rozmówca w krawacie opowiada o różnych perspektywach. Słoń zasłania trąbę dłonią i przerywa: „Przepraszam…”. Na pytanie „Coś się stało?” odpowiada: „Czy mógłbyś zgolić ten zarost?”",
    "compact": true,
    "thumbnail": "assets/thumb_zarost.jpg"
  },
  {
    "id": "wolnywieczor",
    "date": "2026-12-16",
    "title": "Wolny wieczór",
    "image": "assets/2026_12_wolny_wieczor.webp",
    "shareImage": "assets/2026_12_wolny_wieczor_share.jpg",
    "alt": "Trzykadrowy komiks.",
    "compact": true,
    "thumbnail": "assets/thumb_wolnywieczor.jpg"
  },
  {
    "id": "musiszobejrzec",
    "date": "2026-12-10",
    "title": "Musisz obejrzeć",
    "image": "assets/2026_12_musisz_obejrzec.png",
    "alt": "Trzykadrowy komiks.",
    "compact": true,
    "thumbnail": "assets/thumb_musiszobejrzec.jpg"
  },
  {
    "id": "pamietasz",
    "date": "2026-11-18",
    "title": "Pamiętasz?",
    "image": "assets/2026_11_pamietasz.webp",
    "alt": "Trzykadrowy komiks.",
    "compact": true,
    "thumbnail": "assets/thumb_pamietasz.jpg",
    "shareImage": "assets/2026_11_pamietasz_share.jpg"
  },
  {
    "id": "buka",
    "date": "2026-11-12",
    "title": "Buka",
    "image": "assets/2026_11_buka.png",
    "alt": "Trzykadrowy komiks.",
    "compact": true,
    "thumbnail": "assets/thumb_buka.jpg"
  },
  {
    "id": "keto",
    "date": "2026-11-04",
    "title": "Keto",
    "image": "assets/2026_10_keto.png",
    "alt": "Trzykadrowy komiks.",
    "compact": true,
    "thumbnail": "assets/thumb_keto.jpg"
  },
  {
    "id": "zyczenia",
    "date": "2026-10-27",
    "title": "Życzenia",
    "image": "assets/2026_10_zyczenia.png",
    "alt": "Trzykadrowy komiks. Słoń pyta, jak złożyć koledze z pracy życzenia urodzinowe. Za radą znajomego mówi od serca: życzy koledze kradzieży nowego auta i zwolnienia z pracy.",
    "compact": true,
    "thumbnail": "assets/thumb_zyczenia.jpg"
  },
  {
    "id": "nie-przejmuj-sie",
    "date": "2026-09-28",
    "title": "Nie przejmuj się",
    "image": "assets/2026_09_nie_przejmuj_sie.png",
    "alt": "Trzykadrowy komiks. Muzyk martwi się, że ludzie nabiają się z niego na forum. Kolega słoń mówi mu, by się nie przejmował, po czym sam zaczyna się przejmować.",
    "compact": false,
    "thumbnail": "assets/thumb_nie-przejmuj-sie.jpg"
  },
  {
    "id": "bezalkoholowe",
    "date": "2026-09-21",
    "title": "Bezalkoholowe",
    "image": "assets/2026_09_bezalkoholowe.png",
    "alt": "Dwukadrowy komiks. Klient bierze butelkę ze sklepowej półki, a sprzedawca przypomina mu, że jest bezalkoholowa.",
    "compact": false,
    "thumbnail": "assets/thumb_bezalkoholowe.jpg"
  }
];
