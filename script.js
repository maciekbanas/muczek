const comicList = document.querySelector(".comic-list");
const comicTemplate = document.querySelector("#comic-template");
const archive = document.querySelector(".comic-archive");
const archiveGrid = archive.querySelector(".archive-grid");
const lightbox = document.querySelector(".lightbox");
const lightboxImage = lightbox.querySelector("img");
const closeButton = lightbox.querySelector(".lightbox-close");
const comicIndexes = new Map(comics.map((comic, index) => [comic.id, index]));
const archiveLinks = new Map();
let activeIndex = -1;
let focusOnNavigation = false;

function comicLink(comic, label = comic.title) {
  const link = document.createElement("a");
  link.href = `#${comic.id}`;
  link.dataset.comicLink = comic.id;
  link.textContent = label;
  return link;
}

function formatDate(date) {
  return date.split("-").reverse().join(".");
}

function comicThumbnail(comic) {
  const preview = comic.thumbnail ?? comic.shareImage;
  if (!preview) return null;
  const thumbnail = document.createElement("img");
  thumbnail.alt = "";
  thumbnail.loading = "lazy";
  thumbnail.decoding = "async";
  thumbnail.width = 400;
  thumbnail.height = 250;
  thumbnail.src = preview;
  return thumbnail;
}

function renderSidebar() {
  const sidebar = document.querySelector(".comic-sidebar");
  const list = sidebar.querySelector(".comic-sidebar-list");
  const candidates = comics.filter((_, index) => index !== activeIndex);
  const count = Math.min(6, candidates.length);
  for (let index = 0; index < count; index += 1) {
    // Draw without replacement and keep the result for this page load.
    const draw = index + Math.floor(Math.random() * (candidates.length - index));
    [candidates[index], candidates[draw]] = [candidates[draw], candidates[index]];
    const comic = candidates[index];
    const item = document.createElement("li");
    const link = comicLink(comic);
    const thumbnail = comicThumbnail(comic);
    if (thumbnail) link.prepend(thumbnail);
    item.append(link);
    list.append(item);
  }
  sidebar.hidden = !list.childElementCount;
}

function renderArchive() {
  const items = comics.map((comic) => {
    const item = document.createElement("li");
    const link = comicLink(comic);
    const title = document.createElement("span");
    title.className = "archive-title";
    title.textContent = comic.title;
    const date = document.createElement("time");
    date.dateTime = comic.date;
    date.textContent = formatDate(comic.date);
    link.replaceChildren(title, date);
    const thumbnail = comicThumbnail(comic);
    if (thumbnail) link.prepend(thumbnail);
    item.append(link);
    archiveLinks.set(comic.id, link);
    return item;
  });
  archiveGrid.replaceChildren(...items);
  if (activeIndex >= 0) archiveLinks.get(comics[activeIndex].id)?.setAttribute("aria-current", "true");
  archive.hidden = items.length === 0;
}

function renderComic(index) {
  if (index === activeIndex || !comics[index]) return;
  const comic = comics[index];
  if (lightbox.open) lightbox.close();
  if (activeIndex >= 0) archiveLinks.get(comics[activeIndex].id)?.removeAttribute("aria-current");
  activeIndex = index;
  archiveLinks.get(comic.id)?.setAttribute("aria-current", "true");

  const card = comicTemplate.content.firstElementChild.cloneNode(true);
  card.id = comic.id;
  card.classList.toggle("compact", Boolean(comic.compact));
  const time = card.querySelector("time");
  time.dateTime = comic.date;
  time.textContent = formatDate(comic.date);
  card.querySelector("h3").textContent = comic.title;

  const button = card.querySelector(".comic-image-button");
  button.setAttribute("aria-label", `Powiększ komiks: ${comic.title}`);
  const image = button.querySelector("img");
  image.alt = comic.alt;
  image.fetchPriority = "high";
  image.src = comic.image;
  button.addEventListener("click", () => {
    lightboxImage.alt = comic.alt;
    lightboxImage.src = comic.image;
    lightbox.showModal();
  });

  addShareActions(card, comic.title);
  const links = document.createElement("nav");
  links.className = "comic-navigation";
  links.setAttribute("aria-label", "Nawigacja między paskami");
  const older = comics[index + 1];
  const newer = comics[index - 1];
  if (older) {
    const link = comicLink(older, "← Poprzedni");
    link.setAttribute("aria-label", `Poprzedni: ${older.title}`);
    links.append(link);
  }
  if (newer) {
    const link = comicLink(newer, "Następny →");
    link.setAttribute("aria-label", `Następny: ${newer.title}`);
    links.append(link);
  }
  if (links.childElementCount) card.append(links);
  comicList.replaceChildren(card);
}

function showHashComic() {
  let index;
  try {
    index = comicIndexes.get(decodeURIComponent(location.hash.slice(1)));
  } catch { /* An invalid URL fragment is not a comic link. */ }
  if (index !== undefined || activeIndex < 0 || !location.hash) renderComic(index ?? 0);
  if (index !== undefined) {
    const card = document.getElementById(comics[index].id);
    if (focusOnNavigation) card.querySelector("h3").focus({ preventScroll: true });
    card.scrollIntoView();
  }
  focusOnNavigation = false;
}

document.addEventListener("click", (event) => {
  const link = event.target.closest?.("a[data-comic-link]");
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  focusOnNavigation = true;
  if (link.hash === location.hash) {
    event.preventDefault();
    showHashComic();
  }
});
window.addEventListener("hashchange", showHashComic);

closeButton.addEventListener("click", () => lightbox.close());
lightbox.addEventListener("click", (event) => {
  if (event.target === lightbox) lightbox.close();
});

// Public site-wide total; GoatCounter caches this independently of tracking.
async function loadVisitCount() {
  const counter = document.querySelector("#visit-count");
  if (!counter) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch("https://muczek.goatcounter.com/counter/TOTAL.json", {
      signal: controller.signal,
      credentials: "omit",
    });
    if (!response.ok) throw new Error("Visit count unavailable");

    const data = await response.json();
    if (typeof data.count !== "string" || !/^\d[\d\s,.]*$/.test(data.count)) {
      throw new Error("Invalid visit count");
    }
    counter.textContent = data.count;
  } catch {
    counter.textContent = "Niedostępne";
    counter.title = "Nie udało się pobrać statystyk GoatCounter. Publiczny licznik musi być włączony w ustawieniach usługi; połączenie może też blokować przeglądarka.";
  } finally {
    clearTimeout(timeout);
  }
}

loadVisitCount();

function addShareActions(card, title) {
  const url = `https://muczek.pl/share/${card.id}/`;
  const actions = document.createElement("div");
  actions.className = "comic-actions";
  actions.innerHTML = `
    <details class="comic-share">
      <summary>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
          <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/>
        </svg>
        <span>Udostępnij</span>
      </summary>
      <div class="share-options"></div>
    </details>
    <span class="share-status visually-hidden" role="status"></span>`;
  card.append(actions);

  const options = actions.querySelector(".share-options");
  const text = `${title} — Muczek i Przyjaciele`;
  const destinations = [
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
    ["X", `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`],
    ["WhatsApp", `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`],
  ];
  destinations.forEach(([name, href]) => {
    const link = document.createElement("a");
    link.textContent = name;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `Udostępnij komiks „${title}”: ${name} (nowa karta)`);
    options.append(link);
  });
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Kopiuj link";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = "Skopiowano!";
      actions.querySelector(".share-status").textContent = "Link skopiowany.";
    } catch {
      actions.querySelector(".share-status").textContent = "Nie udało się skopiować linku. Link do komiksu jest widoczny poniżej.";
      let fallback = options.querySelector(".share-link");
      if (!fallback) {
        fallback = document.createElement("input");
        fallback.className = "share-link";
        fallback.readOnly = true;
        fallback.setAttribute("aria-label", "Link do komiksu — skopiuj ręcznie");
        fallback.value = url;
        options.append(fallback);
      }
      fallback.focus();
      fallback.select();
    }
  });
  options.append(copy);
}

showHashComic();
renderArchive();
renderSidebar();
