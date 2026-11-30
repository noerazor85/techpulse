const $ = (id) => document.getElementById(id);

const el = {
  articles: $("articles"),
  count: $("count"),
  activeFilter: $("activeFilter"),
  activeTags: $("activeTags"),
  trends: $("trends"),
  trendList: $("trendList"),
  search: $("recherche"),
  clearSearch: $("clearSearch"),
  refresh: $("actualiser"),
  more: $("more"),
  favorites: $("favoris"),
  exportFavorites: $("exportFavorites"),
  history: $("historique"),
  clearHistory: $("clearHistory"),
  compact: $("compact"),
  reset: $("reset"),
  sites: $("sites"),
  categories: $("categories"),
  sitesBadge: $("sitesBadge"),
  categoriesBadge: $("categoriesBadge"),
  filters: $("filters"),
  novelty: $("nouveaute"),
  reading: $("lecture"),
  shortcuts: $("shortcuts"),
  period: $("periode"),
  sort: $("tri"),
  theme: $("theme"),
  status: $("status"),
  updated: $("updated"),
  modal: $("modal"),
  modalContent: $("modalContent"),
  closeModal: $("closeModal"),
  filtersBadge: $("filtersBadge"),
  searchPanel: $("searchPanel"),
  discover: $("discover"),
  mSearch: $("mSearch"),
  mFavorites: $("mFavorites"),
  toTop: $("toTop"),
  toast: $("toast"),
};

let articles = [];
let filtered = [];
const selectedSites = new Set();
const selectedCategories = new Set();
const groups = {
  sites: selectedSites,
  categories: selectedCategories
};
let favoritesOnly = false;
let historyOnly = false;
let visible = 9;
let moreObserver = null;
let activeTrend = "";
let preferencesChargees = false;

let favorites = new Set(
  JSON.parse(
    localStorage.getItem("techpulse-favorites") || "[]"
  )
);

let read = new Set(
  JSON.parse(
    localStorage.getItem("techpulse-read") || "[]"
  )
);

let history = [];
try {
  const savedHistory = JSON.parse(localStorage.getItem("techpulse-history") || "[]");

  if (!Array.isArray(savedHistory) || savedHistory.some((entry) =>
    !entry || !entry.article || typeof entry.article !== "object" ||
    !Number.isFinite(entry.viewedAt)
  )) {
    throw new Error("Historique invalide");
  }

  history = savedHistory;
} catch (error) {
  console.error("Impossible de charger l'historique :", error);
  el.status.textContent = "Impossible de charger l'historique.";
}

let focusIndex = -1;

const esc = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const normalizeSearchText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const matchesWholeTerm = (text, term) => {
  const phrase = term
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^a-z0-9]+");

  return new RegExp(`(?:^|[^a-z0-9])${phrase}(?=$|[^a-z0-9])`)
    .test(text);
};

const initials = (source) =>
  String(source || "TP")
    .split(/[\s\-.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "TP";

const time = (article) => {
  const value = new Date(article.date).getTime();
  return Number.isNaN(value) ? 0 : value;
};

const popularity = (article) => {
  const fields = [
    "popularite",
    "popularity",
    "score",
    "votes",
    "likes",
    "reactions",
    "shares",
    "partages",
    "views",
    "vues",
    "views_count"
  ];

  for (const field of fields) {
    const value = Number(article[field]);

    if (Number.isFinite(value) && value >= 0) {
      return value;
    }
  }

  return publicationsOf(article).length;
};

const isNew = (article) => {
  const age = Date.now() - time(article);
  return age >= 0 && age < 3600000;
};

const id = (article) =>
  article.lien || `${article.source}-${article.titre}`;

const publicationsOf = (article) => {
  const publications = Array.isArray(article.sources)
    ? article.sources
    : [];
  const uniques = new Map();

  publications.forEach((publication) => {
    if (publication?.nom && !uniques.has(publication.nom)) {
      uniques.set(publication.nom, publication);
    }
  });

  if (!uniques.size && article.source) {
    uniques.set(article.source, {
      nom: article.source,
      lien: article.lien,
      categorie: article.categorie
    });
  }

  return [...uniques.values()];
};

const categoriesOf = (article) => [
  ...new Set([
    ...(Array.isArray(article.categories) ? article.categories : []),
    ...publicationsOf(article)
      .map((publication) => publication.categorie)
      .filter(Boolean),
    article.categorie
  ].filter(Boolean))
];

const articleKeys = (article) => [
  ...new Set([
    id(article),
    ...publicationsOf(article)
      .map((publication) => publication.lien)
      .filter(Boolean)
  ])
];

const hasArticle = (saved, article) =>
  articleKeys(article).some((key) => saved.has(key));

const toggleArticle = (saved, article) => {
  const isSaved = hasArticle(saved, article);

  articleKeys(article).forEach((key) => saved.delete(key));

  if (!isSaved) {
    saved.add(id(article));
  }

  return !isSaved;
};

const safeExternalUrl = (value) => {
  try {
    const url = new URL(value);

    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : "";
  } catch {
    return "";
  }
};

const safeImageUrl = (value) => {
  const url = safeExternalUrl(value);
  return url.startsWith("https://") ? url : "";
};

const sourceSummary = (article) => {
  const names = [
    ...new Set([
      article.source,
      ...publicationsOf(article)
        .map((publication) => publication.nom)
    ].filter(Boolean))
  ];

  if (names.length <= 1) {
    return names[0] || article.source || "Source inconnue";
  }

  return `${names[0]} + ${names.length - 1} autre${names.length > 2 ? "s" : ""} source${names.length > 2 ? "s" : ""}`;
};

const otherSourcesMarkup = (article) => {
  const sources = publicationsOf(article)
    .filter((publication) =>
      publication.nom !== article.source &&
      publication.lien
    )
    .map((publication) => ({
      ...publication,
      url: safeExternalUrl(publication.lien)
    }))
    .filter((publication) => publication.url);

  return sources.length
    ? `
      <div class="source-alternatives">
        <span>Aussi publié par :</span>
        ${sources.map((publication) => `
          <a
            href="${esc(publication.url)}"
            target="_blank"
            rel="noopener noreferrer"
          >${esc(publication.nom)}</a>
        `).join("")}
      </div>
    `
    : "";
};

const phraseSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("fr", { granularity: "sentence" })
  : null;

const quickSummaryMarkup = (article) => {
  const resume = String(article.resume || "")
    .replace(/\s+/g, " ")
    .trim();

  if (!resume) {
    return `<p class="quick-summary-empty">Résumé indisponible.</p>`;
  }

  const phrases = phraseSegmenter
    ? [...phraseSegmenter.segment(resume)]
        .map((item) => item.segment.trim())
        .filter(Boolean)
    : (
        resume.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [resume]
      )
        .map((point) => point.trim())
        .filter(Boolean);
  const phrasesCompletes = phrases.filter(
    (phrase, index) =>
      index !== phrases.length - 1 ||
      phrases.length === 1 ||
      !/(?:\.{3}|…|\[\.\.\.\])\s*$/.test(phrase)
  );

  const points = [];

  for (let index = 0; index < phrasesCompletes.length; index += 1) {
    let point = phrasesCompletes[index];

    if (point.length < 35 && index + 1 < phrasesCompletes.length) {
      point += ` ${phrasesCompletes[index + 1]}`;
      index += 1;
    }

    points.push(point);

    if (points.length === 2) {
      break;
    }
  }

  return `
    <div class="quick-summary">
      <strong>Résumé rapide</strong>
      <ul>
        ${points.map((point) => `<li>${esc(point)}</li>`).join("")}
      </ul>
    </div>
  `;
};

const date = (value) => {
  const d = new Date(value);

  if (Number.isNaN(d.getTime())) {
    return "Date inconnue";
  }

  const today = new Date();
  if (d.getTime() > today.getTime()) {
    return "Date de publication future (source)";
  }

  const isToday =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();

  return isToday
    ? d.toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : d.toLocaleDateString("fr-FR");
};

const categoryName = (value) => ({
  jeu: "Jeux vidéo",
  ia: "Intelligence artificielle",
  dev: "Développement",
  cyber: "Cybersécurité",
  materiel: "Matériel",
  autre: "Autre"
}[value] || value);

function saveFavorites() {
  localStorage.setItem(
    "techpulse-favorites",
    JSON.stringify([...favorites])
  );
}

function markRead(article) {
  const key = id(article);

  const keys = new Set(articleKeys(article));
  const updatedHistory = [
    { article, viewedAt: Date.now() },
    ...history.filter((entry) =>
      !articleKeys(entry.article).some((entryKey) => keys.has(entryKey))
    )
  ];

  try {
    localStorage.setItem("techpulse-history", JSON.stringify(updatedHistory));
    history = updatedHistory;
  } catch (error) {
    console.error("Impossible d'enregistrer l'historique :", error);
    showToast("Impossible d'enregistrer l'historique.");
  }

  if (!hasArticle(read, article)) {
    read.add(key);

    try {
      localStorage.setItem(
        "techpulse-read",
        JSON.stringify([...read])
      );
    } catch (error) {
      console.error("Impossible d'enregistrer l'état de lecture :", error);
      showToast("Impossible d'enregistrer l'état de lecture.");
    }

    document.querySelectorAll(".card").forEach((card) => {
      if (card.dataset.id === key) {
        card.classList.add("read");
      }
    });
  }

  if (historyOnly) {
    setTimeout(apply, 0);
  }
}

const startOfDay = (value) => {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

function dayLabel(value) {
  const d = new Date(value);

  if (Number.isNaN(d.getTime())) {
    return "Date inconnue";
  }

  const today = startOfDay(new Date());
  const day = startOfDay(d);

  if (day === today) {
    return "Aujourd'hui";
  }

  if (day === today - 86400000) {
    return "Hier";
  }

  return d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });
}

function readingTime(article) {
  const exact = Number(article.mots) > 0;
  const words = exact
    ? Number(article.mots)
    : String(article.resume || "").split(/\s+/).filter(Boolean).length;

  return `${exact ? "" : "≈ "}${Math.max(1, Math.round(words / 220))} min de lecture`;
}

async function load() {
  try {
    const response = await fetch("articles.json", {
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    if (!Array.isArray(data.articles) || !Number.isFinite(Date.parse(data.actualiseLe))) {
      throw new Error("Réponse invalide");
    }

    articles = data.articles;
    renderTrends();
    buildMenus();
    apply();

    el.updated.textContent =
      `Mis à jour le ${new Date(data.actualiseLe).toLocaleString("fr-FR")}`;
    el.status.textContent = data.sourcesIndisponibles?.length
      ? `${data.sourcesIndisponibles.length} source(s) indisponible(s) lors de la mise à jour.`
      : "";
    return true;
  } catch (error) {
    console.error(error);
    el.status.textContent = "Impossible de charger les articles. Réessayez.";
    if (!articles.length) {
      el.articles.innerHTML = '<p class="error">Impossible de charger les articles.</p>';
    }
    return false;
  }
}

function checkboxList(container, items, selected) {
  const body = container.querySelector(".list-items");
  body.innerHTML = "";

  items.forEach(({ value, label, count }) => {
    const row = document.createElement("label");
    row.className = "check-row";
    row.dataset.label = label;

    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = selected.has(value);

    input.onchange = () => {
      input.checked
        ? selected.add(value)
        : selected.delete(value);

      visible = 9;
      apply();
    };

    const name = document.createElement("span");
    name.textContent = label;

    const total = document.createElement("small");
    total.textContent = count;

    row.append(input, name, total);
    body.appendChild(row);
  });

  filterList(container);
}

function filterList(container) {
  const query = normalizeSearchText(
    container.querySelector(".menu-search").value.trim()
  );

  container.querySelectorAll(".check-row").forEach((row) => {
    row.hidden = !normalizeSearchText(row.dataset.label).includes(query);
  });
}

function buildMenus() {
  const sites = {};
  const categories = {};

  const availableArticles = historyOnly
    ? history.map((entry) => entry.article)
    : articles;

  availableArticles.forEach((article) => {
    publicationsOf(article).forEach((publication) => {
      sites[publication.nom] = (sites[publication.nom] || 0) + 1;
    });

    categoriesOf(article).forEach((category) => {
      categories[category] = (categories[category] || 0) + 1;
    });
  });

  checkboxList(
    el.sites,
    Object.keys(sites).sort().map((site) => ({
      value: site,
      label: site,
      count: sites[site]
    })),
    selectedSites
  );

  checkboxList(
    el.categories,
    Object.keys(categories).sort().map((category) => ({
      value: category,
      label: categoryName(category),
      count: categories[category]
    })),
    selectedCategories
  );
}

function renderTrends() {
  const now = new Date();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const stopWords = new Set([
    "a", "alors", "apres", "au", "aux", "avec", "aussi", "autre", "autres",
    "ont", "va", "vont", "plusieurs", "grace", "toujours",
    "avant", "avoir", "bien", "car",
    "ce", "ces", "cette", "chez", "comme", "comment", "contre", "d", "dans",
    "de", "depuis", "des", "deux", "dont", "du", "elle", "elles", "en",
    "encore", "entre", "et", "est", "etre", "faire", "fait", "fois", "il",
    "ils", "je", "la", "le", "les", "leur", "leurs", "lors", "mais", "ma",
    "me", "meme", "mes", "moins", "mon", "ne", "nos", "notre", "nous", "on",
    "ou", "par", "pas", "peu", "plus", "pour", "pourquoi", "quand", "que",
    "quel", "quelle", "quelles", "quels", "qui", "quoi", "qu", "sa", "sans", "se",
    "sera", "ses", "si", "son", "sont", "sous", "sur", "ta", "te", "tous", "tout",
    "toute", "toutes", "tres", "tu", "un", "une", "vos", "votre", "vous",
    "the", "and", "are", "for", "from", "has", "how", "into", "its", "new",
    "not", "off", "one", "out", "this", "that", "their", "they", "was",
    "what", "when", "with", "you", "your", "meilleur", "meilleure",
    "meilleurs", "meilleures", "nouveau", "nouvelle", "nouveaux", "nouvelles",
    "deja", "ici", "jour", "jours", "premier", "premiere", "premiers",
    "premieres", "janvier", "fevrier", "mars", "avril", "mai", "juin",
    "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
    "prix", "promo", "promos", "promotion", "promotions", "offre", "offres",
    "reduction", "reductions", "voici", "direct", "tech", "technologie",
    "technologies", "service", "services", "version", "versions", "pc",
    "euro", "euros", "pourrait", "pourraient", "serait", "seraient",
    "aurait", "auraient", "devrait", "devraient", "peut", "peuvent", "veut",
    "passe", "passent", "passer", "ecran", "ecrans", "pres",
    "prochain", "prochaine", "prochains", "prochaines",
    "annonce", "annoncent", "annoncer", "annoncee", "annonces", "annoncees",
    "vient", "viennent", "venir", "arrive", "arrivent", "arriver",
    "lance", "lancent", "lancer", "lancement", "devoile", "devoilent",
    "devoiler", "revele", "revelent", "reveler", "decouvre", "decouvrez",
    "decouvrir", "devient", "deviennent", "devenir", "propose", "proposent",
    "proposer", "montre", "montrent", "montrez", "explique",
    "expliquent", "affirme", "affirment", "prepare", "preparent",
    "change", "changent", "changer", "profite", "profitez", "profiter",
    "faites", "maintenant", "aujourdhui", "demain", "jusqu", "pendant",
    "ete", "etait", "etaient", "avait", "avaient", "ayant", "enfin",
    "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
    "hier", "semaine", "semaines", "mois", "annee", "annees", "ans",
    "temps", "chose", "choses", "article", "articles",
    "actualite", "actualites", "information", "informations", "announced",
    "announces", "announce", "launch", "launches", "launched", "reveals",
    "revealed", "introduces", "introduced", "coming", "says", "said"
  ]);
  const genericTopics = new Set([
    "france", "europe", "monde", "pays", "francais", "francaise", "francaises",
    "personne", "personnes", "utilisateur", "utilisateurs",
    "entreprise", "entreprises", "modele", "modeles", "code",
    "produit", "produits", "gamme", "gammes"
  ]);
  const articleWord = (word) => normalizeSearchText(word);
  const trendLabels = new Map();
  const todayArticles = [];

  articles.forEach((article) => {
    const date = new Date(article.date);

    if (Number.isNaN(date.getTime()) || date < today || date > now) {
      return;
    }

    todayArticles.push(article);

    const words = (
      String(article.titre || "").match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]+/g) || []
    ).map((word) => ({
      label: word,
      key: articleWord(word)
    }));

    words.forEach((word, index) => {
      if (
        word.key.length < 2 ||
        /^\d+$/.test(word.key) ||
        stopWords.has(word.key)
      ) {
        return;
      }

      if (!genericTopics.has(word.key)) {
        trendLabels.set(word.key, word.label);
      }

      const next = words[index + 1];
      if (
        next &&
        next.key.length >= 1 &&
        !stopWords.has(next.key)
      ) {
        const key = `${word.key} ${next.key}`;
        trendLabels.set(key, `${word.label} ${next.label}`);
      }
    });
  });

  const trends = [...trendLabels].map(([key, label]) => ({
    key,
    label,
    articles: new Set(),
    sources: new Set(),
    titleArticles: new Set(),
    titleSources: new Set()
  }));

  todayArticles.forEach((article) => {
    const title = normalizeSearchText(article.titre);
    const text = normalizeSearchText([article.titre, article.resume].join(" "));

    trends.forEach((trend) => {
      if (!matchesWholeTerm(text, trend.key)) {
        return;
      }

      trend.articles.add(article.lien || article.titre);
      publicationsOf(article).forEach((publication) =>
        trend.sources.add(publication.nom)
      );

      if (matchesWholeTerm(title, trend.key)) {
        trend.titleArticles.add(article.lien || article.titre);
        publicationsOf(article).forEach((publication) =>
          trend.titleSources.add(publication.nom)
        );
      }
    });
  });

  const candidates = trends
    .filter((trend) =>
      trend.titleArticles.size >= 2 && trend.titleSources.size >= 2
    )
    .sort((a, b) =>
      b.titleArticles.size - a.titleArticles.size ||
      b.titleSources.size - a.titleSources.size ||
      b.articles.size - a.articles.size ||
      b.label.length - a.label.length
    );
  const phraseWords = new Set(
    candidates
      .filter((trend) => trend.key.includes(" "))
      .flatMap((trend) => trend.key.split(" "))
  );
  const topTrends = candidates
    .filter((trend) =>
      trend.key.includes(" ") || !phraseWords.has(trend.key)
    )
    .slice(0, 4);

  el.trendList.replaceChildren();
  el.trends.hidden = topTrends.length === 0;

  topTrends.forEach((trend) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "trend-chip";

    const label = document.createElement("span");
    label.textContent = trend.label;

    const details = document.createElement("small");
    details.textContent =
      `${trend.articles.size} article${trend.articles.size > 1 ? "s" : ""} · ` +
      `${trend.sources.size} source${trend.sources.size > 1 ? "s" : ""}`;

    button.append(label, details);
    button.onclick = () => {
      el.search.value = trend.label;
      activeTrend = trend.key;
      el.period.value = "today";
      visible = 9;
      apply();
    };

    el.trendList.append(button);
  });
}

function matchesPeriod(article) {
  const value = el.period.value;

  if (value === "all") {
    return true;
  }

  const articleDate = new Date(article.date);

  if (Number.isNaN(articleDate.getTime())) {
    return false;
  }

  const today = new Date();
  const startToday = new Date(today);

  startToday.setHours(0, 0, 0, 0);

  if (value === "today") {
    return articleDate >= startToday;
  }

  if (value === "yesterday") {
    const startYesterday = new Date(startToday);

    startYesterday.setDate(
      startYesterday.getDate() - 1
    );

    return (
      articleDate >= startYesterday &&
      articleDate < startToday
    );
  }

  if (value === "three" || value === "week") {
    const startRange = new Date(startToday);

    startRange.setDate(
      startRange.getDate() -
        (value === "three" ? 3 : 7)
    );

    return articleDate >= startRange;
  }

  return true;
}

function matches(article) {
  const search = normalizeSearchText(el.search.value.trim());

  const text = normalizeSearchText([
    article.titre,
    article.resume,
    ...publicationsOf(article).map((publication) => publication.nom),
    ...categoriesOf(article)
  ].join(" "));

  const novelty =
    el.novelty.value === "all" ||
    (
      el.novelty.value === "new" &&
      isNew(article)
    ) ||
    (
      el.novelty.value === "old" &&
      !isNew(article)
    );

  const isRead = hasArticle(read, article);

  const reading =
    el.reading.value === "all" ||
    (el.reading.value === "read") === isRead;

  const searchMatches = !search ||
    (
      activeTrend && search === activeTrend
        ? matchesWholeTerm(
          normalizeSearchText([article.titre, article.resume].join(" ")),
          activeTrend
        )
        : text.includes(search)
    );

  return (
    searchMatches &&
    (!selectedSites.size ||
      publicationsOf(article).some((publication) =>
        selectedSites.has(publication.nom)
      )) &&
    (!selectedCategories.size ||
      categoriesOf(article).some((category) =>
        selectedCategories.has(category)
      )) &&
    (!favoritesOnly || hasArticle(favorites, article)) &&
    novelty &&
    reading &&
    matchesPeriod(article)
  );
}

function apply() {
  sauvegarderPreferences();

  const historyDates = new Map(
    history.map((entry) => [id(entry.article), entry.viewedAt])
  );
  const availableArticles = historyOnly
    ? history.map((entry) => entry.article)
    : articles;
  const sortTime = (article) => historyOnly
    ? historyDates.get(id(article))
    : time(article);

  filtered = availableArticles.filter(matches);

  filtered.sort((a, b) => {
    if (!historyOnly && Boolean(a.epingle) !== Boolean(b.epingle)) {
      return a.epingle ? -1 : 1;
    }

    if (el.sort.value === "old") {
      return sortTime(a) - sortTime(b);
    }

    if (el.sort.value === "popular") {
      const scoreDifference = popularity(b) - popularity(a);

      return scoreDifference || sortTime(b) - sortTime(a);
    }

    return sortTime(b) - sortTime(a);
  });

  const tags = [];

  if (favoritesOnly) {
    tags.push({ label: "★ Favoris", kind: "favoris" });
  }

  if (historyOnly) {
    tags.push({ label: "Historique", kind: "historique" });
  }

  selectedSites.forEach((site) =>
    tags.push({ label: site, kind: "sites", value: site })
  );

  selectedCategories.forEach((category) =>
    tags.push({
      label: categoryName(category),
      kind: "categories",
      value: category
    })
  );

  if (el.novelty.value === "new") {
    tags.push({ label: "Nouveaux" });
  }

  if (el.reading.value !== "all") {
    tags.push({
      label:
        el.reading.value === "read" ? "Lus" : "Non lus"
    });
  }

  if (el.period.value !== "all") {
    tags.push({
      label:
        el.period.options[el.period.selectedIndex].textContent
    });
  }

  const labels = tags.map((tag) => tag.label);

  el.activeFilter.textContent = labels.length
    ? labels.join(" • ")
    : "Tous les articles";

  el.activeTags.innerHTML = tags
    .map((tag) =>
      tag.kind
        ? `<button class="tag removable" data-kind="${tag.kind}" data-value="${esc(tag.value)}" title="Retirer ce filtre">${esc(tag.label)} ×</button>`
        : `<span class="tag">${esc(tag.label)}</span>`
    )
    .join("");

  el.count.textContent =
    `${filtered.length} article(s)`;


  el.sitesBadge.textContent = selectedSites.size || "";
  el.categoriesBadge.textContent =
    selectedCategories.size || "";

  el.favorites.classList.toggle(
    "active",
    favoritesOnly
  );
  el.exportFavorites.hidden = !favoritesOnly || !favorites.size;

  el.history.classList.toggle("active", historyOnly);
  el.history.setAttribute("aria-pressed", String(historyOnly));
  el.clearHistory.hidden = !historyOnly || !history.length;

  el.mFavorites.classList.toggle(
    "active",
    favoritesOnly
  );
  const filterCount = [
    el.novelty.value !== "all",
    el.reading.value !== "all",
    el.period.value !== "all",
    el.sort.value !== "recent"
  ].filter(Boolean).length;

  el.filtersBadge.textContent = filterCount || "";

  el.search
    .closest(".search")
    .classList.toggle("has-value", Boolean(el.search.value));

  renderSearchPanel();
  render();
}

function render() {
  const visibleArticles = filtered.slice(0, visible);

  el.articles.innerHTML = visibleArticles.length
    ? ""
    : `<div class="empty">
        <p>${historyOnly && !history.length
          ? "Votre historique est vide."
          : "Aucun article ne correspond aux filtres."}</p>
        <button class="empty-reset" id="emptyReset">Réinitialiser les filtres</button>
      </div>`;

  const emptyReset = $("emptyReset");

  if (emptyReset) {
    emptyReset.onclick = reset;
  }

  let previousDay = null;

  visibleArticles.forEach((article) => {
    const visit = historyOnly
      ? history.find((entry) => id(entry.article) === id(article))
      : null;
    const day = !historyOnly && article.epingle
      ? "Articles épinglés"
      : dayLabel(visit ? visit.viewedAt : article.date);

    if (day !== previousDay) {
      const heading = document.createElement("h4");
      heading.className = "day-sep";
      heading.textContent = day;
      el.articles.appendChild(heading);
      previousDay = day;
    }

    el.articles.appendChild(card(article, visit));
  });

  focusIndex = -1;

  el.more.style.display =
    visible < filtered.length
      ? "block"
      : "none";

  if (moreObserver) {
    moreObserver.unobserve(el.more);
    moreObserver.observe(el.more);
  }
}

function card(article, visit = null) {
  const element = document.createElement("article");
  const favorite = hasArticle(favorites, article);
  const imageUrl = safeImageUrl(article.image);
  const lien = safeExternalUrl(article.lien);

  const image = imageUrl
    ? `
      <img
        class="card-img"
        src="${esc(imageUrl)}"
        alt=""
        loading="lazy"
        referrerpolicy="no-referrer"
        onerror="this.style.display='none'"
      >
    `
    : `
      <div class="no-img">
        <span class="no-img-mark">${esc(initials(article.source))}</span>
        <span class="no-img-src">${esc(article.source)}</span>
      </div>
    `;

  element.className = "card";
  element.dataset.id = id(article);

  if (hasArticle(read, article)) {
    element.classList.add("read");
  }

  element.innerHTML = `
    ${image}

    <div class="card-body">
      <button
        class="share"
        title="Partager l'article"
        aria-label="Partager l'article"
      >
        ↗
      </button>

      <button
        class="favorite ${favorite ? "active" : ""}"
        title="Ajouter aux favoris"
      >
        ${favorite ? "★" : "☆"}
      </button>

      <div class="meta">
        ${
          isNew(article)
            ? `<span class="new">Nouveau</span>`
            : ""
        }

        <span>${esc(sourceSummary(article))}</span>
        <span>•</span>
        <span>${date(article.date)}</span>
        <span>•</span>
        <span>${readingTime(article)}</span>
      </div>

      ${visit ? `<div class="meta">Consulté le ${esc(new Date(visit.viewedAt).toLocaleString("fr-FR"))}</div>` : ""}

      ${otherSourcesMarkup(article)}

      <h3>${article.epingle ? '<span class="badge-epingle" title="Article épinglé">📌</span> ' : ""}${esc(article.titre)}</h3>

      ${quickSummaryMarkup(article)}

      ${lien ? `<a
        class="article-link"
        href="${esc(lien)}"
        target="_blank"
        rel="noopener noreferrer"
      >
        Lire l'article
      </a>` : ""}
    </div>
  `;

  const lienArticle = element.querySelector(".article-link");
  if (lienArticle) lienArticle.onclick = () => markRead(article);

  element.querySelectorAll(".source-alternatives a").forEach((link) => {
    link.onclick = () => markRead(article);
  });

  element.querySelector(".share").onclick = (event) => {
    event.stopPropagation();
    shareArticle(article);
  };

  element.querySelector(".favorite").onclick =
    (event) => {
      event.stopPropagation();

      const active = toggleArticle(favorites, article);

      saveFavorites();
      showToast(active ? "Ajouté aux favoris" : "Retiré des favoris");
      apply();
    };

  element.onclick = (event) => {
    if (
      event.target.closest("a") ||
      event.target.closest("button")
    ) {
      return;
    }

    openModal(article);
  };

  return element;
}

function openModal(article) {
  const imageUrl = safeImageUrl(article.image);
  const lien = safeExternalUrl(article.lien);
  const image = imageUrl
    ? `
      <img
        class="modal-img"
        src="${esc(imageUrl)}"
        alt=""
        referrerpolicy="no-referrer"
      >
    `
    : "";

  el.modalContent.innerHTML = `
    ${image}

    <div class="meta">
      <span>${esc(sourceSummary(article))}</span>
      <span>•</span>
      <span>${date(article.date)}</span>
      <span>•</span>
      <span>${readingTime(article)}</span>
    </div>

    <h2>${esc(article.titre)}</h2>

    <p>${esc(article.resume || "Aucun résumé disponible.")}</p>

    ${otherSourcesMarkup(article)}

    ${lien ? `<a
      class="modal-link"
      href="${esc(lien)}"
      target="_blank"
      rel="noopener noreferrer"
    >
      Ouvrir l'article
    </a>` : ""}
    <button class="modal-share" type="button">Partager</button>
  `;

  const lienArticle = el.modalContent.querySelector(".modal-link");
  if (lienArticle) lienArticle.onclick = () => markRead(article);

  el.modalContent.querySelectorAll(".source-alternatives a").forEach((link) => {
    link.onclick = () => markRead(article);
  });

  el.modalContent.querySelector(".modal-share").onclick = () =>
    shareArticle(article);

  markRead(article);
  el.modal.classList.add("open");
}

el.discover.onclick = () => {
  if (!filtered.length) {
    showToast("Aucun article à découvrir avec ces filtres.");
    return;
  }

  const unread = filtered.filter((article) =>
    !hasArticle(read, article)
  );
  const pool = unread.length ? unread : filtered;
  const article = pool[Math.floor(Math.random() * pool.length)];

  openModal(article);
};

async function shareArticle(article) {
  if (navigator.share) {
    try {
      await navigator.share({
        title: article.titre,
        url: article.lien
      });
      return;
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }
    }
  }

  try {
    await navigator.clipboard.writeText(article.lien);
    showToast("Lien copié");
  } catch (error) {
    showToast("Copie impossible");
  }
}

function reset() {
  selectedSites.clear();
  selectedCategories.clear();
  favoritesOnly = false;
  historyOnly = false;
  visible = 9;

  el.search.value = "";
  el.novelty.value = "all";
  el.reading.value = "all";
  el.period.value = "all";
  el.sort.value = "recent";

  buildMenus();
  apply();
}

function toggleMenu(name) {
  const button = document.querySelector(
    `.menu-btn[data-menu="${name}"]`
  );
  const opening = !button.classList.contains("open");

  closeMenus();

  if (opening) {
    button.classList.add("open");
    button.setAttribute("aria-expanded", "true");
    $(name).classList.add("open");
  }
}

document.querySelectorAll(".menu-btn").forEach(
  (button) => {
    button.onclick = () => toggleMenu(button.dataset.menu);
  }
);

document.querySelectorAll(".mobile-bar [data-menu]").forEach(
  (button) => {
    button.onclick = () => toggleMenu(button.dataset.menu);
  }
);

function closeMenus() {
  document
    .querySelectorAll(".menu-btn.open, .menu-list.open")
    .forEach((element) => element.classList.remove("open"));

  document
    .querySelectorAll(".menu-btn")
    .forEach((button) =>
      button.setAttribute("aria-expanded", "false")
    );
}

document.addEventListener("click", (event) => {
  if (!event.target.closest(".dd, .mobile-bar")) {
    closeMenus();
  }

  if (!event.target.closest(".search")) {
    el.searchPanel.innerHTML = "";
  }
});

document.querySelectorAll(".menu-search").forEach(
  (input) => {
    input.oninput = () =>
      filterList(input.closest(".menu-list"));
  }
);

document.querySelectorAll("[data-clear]").forEach(
  (button) => {
    button.onclick = () => {
      groups[button.dataset.clear].clear();
      visible = 9;
      buildMenus();
      apply();
    };
  }
);

el.activeTags.onclick = (event) => {
  const tag = event.target.closest(".removable");

  if (!tag) return;

  const { kind, value } = tag.dataset;

  if (kind === "favoris") {
    favoritesOnly = false;
  } else if (kind === "historique") {
    historyOnly = false;
  } else {
    groups[kind].delete(value);
  }

  visible = 9;
  buildMenus();
  apply();
};

el.search.oninput = () => {
  visible = 9;
  apply();
};

el.search.onfocus = renderSearchPanel;

el.clearSearch.onclick = () => {
  el.search.value = "";
  el.search.focus();
  apply();
};

el.reset.onclick = reset;

el.favorites.onclick = () => {
  favoritesOnly = !favoritesOnly;
  visible = 9;
  apply();
};

el.exportFavorites.onclick = () => {
  const knownArticles = new Map();

  [...articles, ...history.map((entry) => entry.article)].forEach((article) => {
    articleKeys(article).forEach((key) => {
      if (!knownArticles.has(key)) {
        knownArticles.set(key, article);
      }
    });
  });

  const rows = [
    ["Titre", "Source", "Date de publication", "Lien", "Identifiant enregistré"],
    ...[...favorites].map((key) => {
      const article = knownArticles.get(key);

      return [
        article?.titre || "",
        article?.source || "",
        article?.date || "",
        safeExternalUrl(key) || safeExternalUrl(article?.lien),
        key
      ];
    })
  ];

  const csv = rows.map((row) => row.map((value) => {
    let text = String(value ?? "");

    if (/^[\t\r\n]|^[\s\u0000-\u001f]*[=+\-@]/.test(text)) {
      text = `'${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
  }).join(";")).join("\r\n");

  try {
    const url = URL.createObjectURL(new Blob(
      ["\uFEFF", csv],
      { type: "text/csv;charset=utf-8" }
    ));
    const link = document.createElement("a");
    link.href = url;
    link.download = "techpulse-favoris.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    console.error("Impossible d'exporter les favoris :", error);
    showToast("Impossible d'exporter les favoris.");
  }
};

el.history.onclick = () => {
  historyOnly = !historyOnly;
  visible = 9;
  buildMenus();
  apply();
};

el.clearHistory.onclick = () => {
  if (!window.confirm("Effacer tout l'historique de lecture ?")) return;

  try {
    localStorage.removeItem("techpulse-history");
    history = [];
    buildMenus();
    apply();
    showToast("Historique effacé");
  } catch (error) {
    console.error("Impossible d'effacer l'historique :", error);
    showToast("Impossible d'effacer l'historique.");
  }
};

[
  el.novelty,
  el.reading,
  el.period,
  el.sort
].forEach((input) => {
  input.onchange = () => {
    visible = 9;
    apply();
  };
});

el.more.onclick = () => {
  visible += 9;
  render();
};

moreObserver = new IntersectionObserver(
  (entries) => {
    if (
      entries[0].isIntersecting &&
      el.more.style.display !== "none"
    ) {
      el.more.onclick();
    }
  },
  { rootMargin: "300px" }
);

moreObserver.observe(el.more);

el.refresh.onclick = async () => {
  el.refresh.disabled = true;
  el.refresh.textContent = "↻ Chargement...";
  el.status.textContent = "Actualisation en cours...";

  const reussi = preferencesChargees ? await load() : await initialiser();

  el.refresh.disabled = false;
  el.refresh.textContent = "↻ Actualiser";
  if (reussi) showToast("Dernière version chargée");
};

el.closeModal.onclick = () => {
  el.modal.classList.remove("open");
};

document.querySelector(".modal-bg").onclick = () => {
  el.modal.classList.remove("open");
};

function focusCard(index) {
  const cards = [...el.articles.querySelectorAll(".card")];

  if (!cards.length) {
    return;
  }

  focusIndex = Math.min(Math.max(index, 0), cards.length - 1);

  cards.forEach((card, position) =>
    card.classList.toggle("kbd-focus", position === focusIndex)
  );

  cards[focusIndex].scrollIntoView({
    block: "center",
    behavior: "smooth"
  });
}

function openFocusedCard() {
  const card = el.articles.querySelectorAll(".card")[focusIndex];
  const article = filtered.find(
    (item) => id(item) === card?.dataset.id
  );

  if (article) {
    openModal(article);
  }
}

document.onkeydown = (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (event.key === "Escape") {
    el.modal.classList.remove("open");
    el.shortcuts.hidden = true;
    closeMenus();

    if (document.activeElement === el.search) {
      el.search.value = "";
      apply();
    }

    return;
  }

  if (
    ["INPUT", "TEXTAREA", "SELECT"].includes(
      document.activeElement.tagName
    )
  ) {
    return;
  }

  if (event.key === "/") {
    event.preventDefault();
    el.search.focus();
    return;
  }

  if (event.key === "?") {
    el.shortcuts.hidden = !el.shortcuts.hidden;
    return;
  }

  if (
    el.modal.classList.contains("open") ||
    !el.shortcuts.hidden
  ) {
    return;
  }

  if (["ArrowDown", "ArrowRight", "j", "J"].includes(event.key)) {
    event.preventDefault();
    focusCard(focusIndex + 1);
  }

  if (["ArrowUp", "ArrowLeft", "k", "K"].includes(event.key)) {
    event.preventDefault();
    focusCard(focusIndex - 1);
  }

  if (
    event.key === "Enter" &&
    focusIndex >= 0 &&
    (
      document.activeElement === document.body ||
      document.activeElement.classList.contains("card")
    )
  ) {
    openFocusedCard();
  }
};

el.shortcuts.onclick = (event) => {
  if (event.target === el.shortcuts) {
    el.shortcuts.hidden = true;
  }
};

function setTheme(theme) {
  document.body.classList.toggle(
    "light",
    theme === "light"
  );

  el.theme.textContent =
    theme === "light" ? "☾" : "☀";

  el.theme.title =
    theme === "light"
      ? "Activer le mode sombre"
      : "Activer le mode clair";

  localStorage.setItem("techpulse-theme", theme);

  sauvegarderPreferences();
}

el.theme.onclick = () => {
  const light = document.body.classList.contains("light");

  setTheme(light ? "dark" : "light");
};

setTheme(
  localStorage.getItem("techpulse-theme") || "dark"
);

function setCompact(compact) {
  document.body.classList.toggle("compact-mode", compact);
  el.compact.classList.toggle("active", compact);
  el.compact.setAttribute("aria-pressed", String(compact));
}

try {
  setCompact(localStorage.getItem("techpulse-compact") === "true");
} catch (error) {
  console.error("Impossible de charger le mode compact :", error);
  el.status.textContent = "Impossible de charger le mode compact.";
}

el.compact.onclick = () => {
  const compact = !document.body.classList.contains("compact-mode");
  setCompact(compact);
  sauvegarderPreferences();

  try {
    localStorage.setItem("techpulse-compact", String(compact));
  } catch (error) {
    console.error("Impossible d'enregistrer le mode compact :", error);
    showToast("Impossible de mémoriser le mode compact.");
  }
};

function renderSearchPanel() {
  const query = el.search.value.trim();

  if (document.activeElement !== el.search || query.length < 2) {
    el.searchPanel.innerHTML = "";
    return;
  }

  const availableArticles = historyOnly
    ? history.map((entry) => entry.article)
    : articles;
  const results = availableArticles
    .filter((article) =>
      normalizeSearchText(article.titre || "")
        .includes(normalizeSearchText(query))
    )
    .slice(0, 6);

  el.searchPanel.innerHTML = results.length
    ? results
        .map(
          (article) => `
            <button class="sp-item" type="button">
              <strong>${esc(article.titre)}</strong>
              <small>${esc(sourceSummary(article))} • ${date(article.date)}</small>
            </button>
          `
        )
        .join("")
    : `<p class="sp-empty">Aucun résultat pour « ${esc(query)} »</p>`;

  el.searchPanel
    .querySelectorAll(".sp-item")
    .forEach((button, index) => {
      button.onclick = () => {
        el.searchPanel.innerHTML = "";
        openModal(results[index]);
      };
    });
}

let toastTimer;

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(
    () => el.toast.classList.remove("show"),
    2200
  );
}

el.mSearch.onclick = () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
  el.search.focus();
};

el.mFavorites.onclick = () => el.favorites.click();

window.addEventListener(
  "scroll",
  () => el.toTop.classList.toggle("show", window.scrollY > 600),
  { passive: true }
);

el.toTop.onclick = () =>
  window.scrollTo({ top: 0, behavior: "smooth" });

function preferencesCourantes() {
  return {
    theme: document.body.classList.contains("light") ? "light" : "dark",
    compact: document.body.classList.contains("compact-mode"),
    periode: el.period.value,
    tri: el.sort.value,
    nouveaute: el.novelty.value,
    lecture: el.reading.value,
    sites: [...selectedSites],
    categories: [...selectedCategories]
  };
}

function sauvegarderPreferences() {
  if (!preferencesChargees) return;
  try {
    localStorage.setItem("techpulse-preferences", JSON.stringify(preferencesCourantes()));
  } catch (error) {
    console.error("Impossible de sauvegarder les préférences :", error);
    showToast("Préférences non sauvegardées.");
  }
}

function choisirOption(select, valeur) {
  if ([...select.options].some((option) => option.value === valeur)) {
    select.value = valeur;
  }
}

function appliquerPreferences(preferences) {
  const sitesConnus = new Set();
  const categoriesConnues = new Set();

  articles.forEach((article) => {
    publicationsOf(article).forEach((publication) => sitesConnus.add(publication.nom));
    categoriesOf(article).forEach((category) => categoriesConnues.add(category));
  });

  selectedSites.clear();
  (Array.isArray(preferences.sites) ? preferences.sites : [])
    .filter((site) => sitesConnus.has(site))
    .forEach((site) => selectedSites.add(site));

  selectedCategories.clear();
  (Array.isArray(preferences.categories) ? preferences.categories : [])
    .filter((category) => categoriesConnues.has(category))
    .forEach((category) => selectedCategories.add(category));

  choisirOption(el.period, preferences.periode);
  choisirOption(el.sort, preferences.tri);
  choisirOption(el.novelty, preferences.nouveaute);
  choisirOption(el.reading, preferences.lecture);

  setTheme(preferences.theme);
  setCompact(preferences.compact);

  visible = 9;
  buildMenus();
  apply();

}

async function initialiser() {
  const reussi = await load();
  if (!reussi) return false;
  try {
    const sauvegardees = localStorage.getItem("techpulse-preferences");
    if (sauvegardees) {
      const preferences = JSON.parse(sauvegardees);
      if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) {
        throw new Error("Préférences invalides");
      }
      appliquerPreferences(preferences);
    }
  } catch (error) {
    console.error("Impossible de charger les préférences :", error);
    el.status.textContent = "Impossible de charger les préférences.";
  }
  preferencesChargees = true;
  return true;
}

initialiser();
