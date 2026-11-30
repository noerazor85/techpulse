const express = require("express");
const Parser = require("rss-parser");
const fs = require("fs");
const path = require("path");
const { routeur: routeurComptes, exigerAdmin } = require("./comptes");
const { creerRouteurImage } = require("./images");

const app = express();
const parser = new Parser();

const PORT = 3000;

const fichierArticles = path.join(
  __dirname,
  "articles-semaine.json"
);

const fichierLiensMasques = path.join(
  __dirname,
  "liens-masques.json"
);

let liensMasques = new Set();

const fichierEpingles = path.join(__dirname, "epingles.json");
const fichierModifications = path.join(__dirname, "modifications-articles.json");
const fichierCorbeille = path.join(__dirname, "corbeille-articles.json");

let epingles = new Set();
let modifications = {};
let corbeille = [];

const dureeConservation =
  7 * 24 * 60 * 60 * 1000;

const nombreMaximumArticles = 500;

const delaiMaximumFlux =
  20 * 1000;

const flux = [
  {
    nom: "Korben",
    categorie: "dev",
    url: "https://korben.info/feed"
  },
  {
    nom: "Microsoft Blog",
    categorie: "ia",
    url: "https://blogs.microsoft.com/feed/"
  },
  {
    nom: "Journal du Geek",
    categorie: "materiel",
    url: "https://www.journaldugeek.com/feed/"
  },
  {
    nom: "CERT-FR Alertes",
    categorie: "cyber",
    url: "https://cert.cyber.gouv.fr/alerte/feed/"
  },
  {
    nom: "CERT-FR Avis",
    categorie: "cyber",
    url: "https://cert.cyber.gouv.fr/avis/feed/"
  },
  {
    nom: "ANSSI",
    categorie: "cyber",
    url: "https://cyber.gouv.fr/actualites/rss/"
  },
  {
    nom: "Le Monde Informatique Cyber",
    categorie: "cyber",
    url: "https://www.lemondeinformatique.fr/flux/cybersecurite-conformite.xml"
  },
  {
    nom: "BleepingComputer",
    categorie: "cyber",
    url: "https://www.bleepingcomputer.com/feed/"
  },
  {
    nom: "Krebs on Security",
    categorie: "cyber",
    url: "https://krebsonsecurity.com/feed/"
  },
  {
    nom: "OpenAI News",
    categorie: "ia",
    url: "https://openai.com/news/rss.xml"
  },
  {
    nom: "Microsoft AI",
    categorie: "ia",
    url: "https://news.microsoft.com/source/topics/ai/feed/"
  },
  {
    nom: "Google DeepMind",
    categorie: "ia",
    url: "https://deepmind.google/blog/rss.xml"
  },
  {
    nom: "Numerama",
    categorie: "autre",
    url: "https://www.numerama.com/feed/"
  },
  {
    nom: "Frandroid",
    categorie: "materiel",
    url: "https://www.frandroid.com/feed"
  },
  {
    nom: "Clubic",
    categorie: "materiel",
    url: "https://www.clubic.com/feed/rss"
  },
  {
    nom: "Next.ink",
    categorie: "autre",
    url: "https://next.ink/feed/"
  },
  {
    nom: "Génération-NT",
    categorie: "materiel",
    url: "https://www.generation-nt.com/export/rss.xml"
  },
  {
    nom: "ZDNet France",
    categorie: "dev",
    url: "https://www.zdnet.fr/feeds/rss/actualites/"
  },
  {
    nom: "Tom's Guide",
    categorie: "materiel",
    url: "https://www.tomsguide.fr/feed/"
  },
  {
    nom: "Tom's Hardware",
    categorie: "materiel",
    url: "https://www.tomshardware.fr/feeds/rss2/all.xml"
  },
  {
    nom: "Presse-citron",
    categorie: "autre",
    url: "https://www.presse-citron.net/feed/"
  },
  {
    nom: "Futura Tech",
    categorie: "ia",
    url: "https://www.futura-sciences.com/rss/high-tech/actualites.xml"
  },
  {
    nom: "Developpez.com",
    categorie: "dev",
    url: "https://www.developpez.com/index/rss"
  },
  {
    nom: "iGeneration",
    categorie: "materiel",
    url: "https://rss.igen.fr/"
  },
  {
    nom: "Siècle Digital",
    categorie: "ia",
    url: "https://siecledigital.fr/feed-light/"
  },
  {
    nom: "PhonAndroid",
    categorie: "materiel",
    url: "https://www.phonandroid.com/feed"
  },
  {
    nom: "Be Geek",
    categorie: "autre",
    url: "https://www.begeek.fr/feed"
  },
  {
    nom: "FrenchWeb",
    categorie: "autre",
    url: "https://www.frenchweb.fr/feed"
  },
  {
    nom: "01net",
    categorie: "autre",
    url: "https://www.01net.com/feed/"
  },
  {
    nom: "Rotek",
    categorie: "materiel",
    url: "https://rotek.fr/feed/"
  },
  {
    nom: "Silicon.fr",
    categorie: "autre",
    url: "https://www.silicon.fr/feed"
  },
  {
    nom: "Mac4Ever",
    categorie: "materiel",
    url: "https://www.mac4ever.com/flux/rss/content/actu"
  },
  {
    nom: "LeMagIT",
    categorie: "autre",
    url: "https://www.lemagit.fr/rss/ContentSyndication.xml"
  },
  {
    nom: "ZATAZ",
    categorie: "cyber",
    url: "https://www.zataz.com/feed/"
  },
  {
    nom: "Maddyness",
    categorie: "autre",
    url: "https://www.maddyness.com/feed/"
  },
  {
    nom: "Programmez!",
    categorie: "dev",
    url: "https://www.programmez.com/rss.xml"
  }
];

const sourcesAutorisees = new Set(
  flux.map((source) => source.nom)
);

const motsGeneriquesTitres = new Set([
  "a", "au", "aux", "avec", "ce", "ces", "chez", "comme", "dans",
  "de", "des", "du", "elle", "en", "et", "eux", "il", "ils", "je",
  "la", "le", "les", "leur", "lui", "ma", "mais", "me", "mes", "moi",
  "mon", "ne", "nos", "notre", "nous", "on", "ou", "par", "pas",
  "pour", "pourquoi", "que", "qui", "sa", "se", "ses", "son", "sur",
  "ta", "te", "tes", "ton", "tu", "un", "une", "vos", "votre", "vous",
  "apres", "avant", "plus", "moins", "tout", "toute", "tous", "autre",
  "autres", "cette", "donc", "car", "voici", "comment", "aujourd",
  "tres", "nouveau", "nouvelle", "nouveaux", "nouvelles", "meilleur",
  "meilleure", "meilleurs", "meilleures", "article", "articles",
  "actualite", "actualites", "offre", "offres", "promo", "promos",
  "promotion", "promotions", "reduction", "reductions", "prix",
  "achat", "acheter", "black", "friday", "vendredi", "direct", "tech",
  "multiples", "vulnerabilite", "vulnerabilites", "produit", "produits"
]);

const fenetreDoublons = 48 * 60 * 60 * 1000;

let articles = [];
let miseAJourEnCours = false;
let derniereMiseAJour = null;
let erreursDerniereMiseAJour = [];

/**
 * Retourne l'heure actuelle.
 */
function heureActuelle() {
  return new Date().toLocaleString("fr-FR");
}

/**
 * Nettoie le texte provenant d'un flux RSS.
 */
function nettoyerTexte(texte, longueurMax = 300) {
  return String(texte || "")
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, longueurMax);
}

/**
 * Compte les mots du texte le plus long disponible (avant troncature).
 */
function compterMots(...textes) {
  const texte = textes
    .map((valeur) => String(valeur || "").replace(/<[^>]*>/g, " "))
    .reduce((plusLong, valeur) => (valeur.length > plusLong.length ? valeur : plusLong), "");

  return texte.split(/\s+/).filter(Boolean).length;
}

function normaliserTitre(titre) {
  return String(titre || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(
      /\b\d{1,2}\s+(?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+\d{4}\b/g,
      " "
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function titresCorrespondent(titreA, titreB) {
  const normaliseA = normaliserTitre(titreA);
  const normaliseB = normaliserTitre(titreB);

  if (!normaliseA || !normaliseB) {
    return false;
  }

  if (normaliseA === normaliseB) {
    return true;
  }

  const motsA = new Set(
    normaliseA
      .split(/\s+/)
      .filter((mot) =>
        mot.length > 1 &&
        !/^\d+$/.test(mot) &&
        !motsGeneriquesTitres.has(mot)
      )
  );
  const motsB = new Set(
    normaliseB
      .split(/\s+/)
      .filter((mot) =>
        mot.length > 1 &&
        !/^\d+$/.test(mot) &&
        !motsGeneriquesTitres.has(mot)
      )
  );

  if (motsA.size < 3 || motsB.size < 3) {
    return false;
  }

  let motsCommuns = 0;

  motsA.forEach((mot) => {
    if (motsB.has(mot)) {
      motsCommuns += 1;
    }
  });

  const similarite =
    motsCommuns / (motsA.size + motsB.size - motsCommuns);

  return motsCommuns >= 4 && similarite >= 0.4;
}

function urlCanoniqueArticle(lien) {
  try {
    const url = new URL(lien);

    if (
      url.protocol !== "http:" &&
      url.protocol !== "https:"
    ) {
      return "";
    }

    url.hash = "";

    Array.from(url.searchParams.keys()).forEach((parametre) => {
      if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid|xtor)$/i.test(parametre)) {
        url.searchParams.delete(parametre);
      }
    });

    url.pathname =
      url.pathname.replace(/\/+$/, "") || "/";

    return url.toString();
  } catch {
    return "";
  }
}

function publicationsArticle(article) {
  const publications =
    Array.isArray(article.sources) && article.sources.length
      ? article.sources
      : [{
          nom: article.source,
          lien: article.lien,
          categorie: article.categorie,
          date: article.date,
          titre: article.titre
        }];

  return publications
    .filter((publication) => publication && publication.nom)
    .map((publication) => ({
      nom: publication.nom,
      lien: publication.lien || article.lien || "#",
      categorie: publication.categorie || article.categorie,
      date: publication.date || article.date,
      titre: publication.titre || article.titre,
      resume: publication.resume || article.resume
    }));
}

function regrouperArticles(liste) {
  const groupes = [];
  const groupesParUrl = new Map();

  liste.forEach((article) => {
    if (!article) {
      return;
    }

    publicationsArticle(article).forEach((publication) => {
      const candidat = {
        ...article,
        source: publication.nom,
        lien: publication.lien,
        categorie: publication.categorie,
        date: publication.date,
        titre: publication.titre
      };

      delete candidat.sources;
      delete candidat.categories;

      const cleUrl = urlCanoniqueArticle(candidat.lien);
      let groupe = cleUrl
        ? groupesParUrl.get(cleUrl)
        : null;

      if (!groupe) {
        const dateCandidate = new Date(candidat.date).getTime();

        groupe = groupes.find((groupeExistant) => {
          const dateExistante =
            new Date(groupeExistant.article.date).getTime();

          return (
            groupeExistant.article.source !== candidat.source &&
            Number.isFinite(dateCandidate) &&
            Number.isFinite(dateExistante) &&
            Math.abs(dateCandidate - dateExistante) <= fenetreDoublons &&
            titresCorrespondent(
              candidat.titre,
              groupeExistant.article.titre
            )
          );
        });
      }

      if (!groupe) {
        groupe = {
          article: {
            ...candidat,
            sources: [],
            categories: []
          }
        };
        groupes.push(groupe);
      }

      const sourceExistante = groupe.article.sources.find(
        (source) => source.nom === publication.nom
      );

      if (!sourceExistante) {
        groupe.article.sources.push(publication);
      } else {
        const resumePublication =
          String(publication.resume || "");
        const resumeExistant =
          String(sourceExistante.resume || "");
        const resumeSource =
          resumePublication.length > resumeExistant.length
            ? publication.resume
            : sourceExistante.resume;

        if (
          new Date(publication.date).getTime() >
          new Date(sourceExistante.date).getTime()
        ) {
          Object.assign(sourceExistante, publication);
        }

        if (resumeSource) {
          sourceExistante.resume = resumeSource;
        }
      }

      if (cleUrl) {
        groupesParUrl.set(cleUrl, groupe);
      }

      const dateCandidate = new Date(candidat.date).getTime();
      const dateArticle = new Date(groupe.article.date).getTime();

      if (
        Number.isFinite(dateCandidate) &&
        (!Number.isFinite(dateArticle) || dateCandidate > dateArticle)
      ) {
        groupe.article.date = candidat.date;
      }

      if (
        candidat.resume?.length >
        (groupe.article.resume || "").length
      ) {
        groupe.article.resume = candidat.resume;
      }

      if (!groupe.article.image && candidat.image) {
        groupe.article.image = candidat.image;
      }

      groupe.article.categories = Array.from(
        new Set(
          groupe.article.sources
            .map((source) => source.categorie)
            .filter(Boolean)
        )
      );
    });
  });

  return groupes.map((groupe) => groupe.article);
}

/**
 * Récupère une URL depuis différentes structures RSS.
 */
function extraireUrl(valeur) {
  if (!valeur) {
    return "";
  }

  if (typeof valeur === "string") {
    return valeur;
  }

  if (Array.isArray(valeur)) {
    return extraireUrl(valeur[0]);
  }

  if (typeof valeur === "object") {
    return (
      valeur.url ||
      valeur.href ||
      valeur.$?.url ||
      valeur.$?.href ||
      ""
    );
  }

  return "";
}

/**
 * Recherche l'image d'un article.
 */
function trouverImage(article) {
  return (
    extraireUrl(article.enclosure) ||
    extraireUrl(article["media:content"]) ||
    extraireUrl(article["media:thumbnail"]) ||
    extraireUrl(article.image) ||
    ""
  );
}

/**
 * Retourne une date valide.
 */
function trouverDate(article) {
  const datesPossibles = [
    article.isoDate,
    article.pubDate,
    article["dc:date"],
    article.date
  ];

  for (const valeur of datesPossibles) {
    if (!valeur) {
      continue;
    }

    const date = new Date(valeur);

    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }

  return new Date().toISOString();
}

/**
 * Supprime les articles trop anciens.
 */
function supprimerArticlesAnciens() {
  const maintenant = Date.now();

  articles = articles.filter((article) => {
    if (!article) {
      return false;
    }

    const expiration = dateExpiration(article);

    if (expiration !== null && maintenant > expiration) {
      return false;
    }

    if (Array.isArray(article.sources)) {
      article.sources = article.sources.filter((source) => {
        if (!source || !sourcesAutorisees.has(source.nom)) {
          return false;
        }

        const dateSource = new Date(
          source.date || article.date
        ).getTime();

        return (
          !Number.isNaN(dateSource) &&
          maintenant - dateSource <= dureeConservation
        );
      });

      if (!article.sources.length) {
        return false;
      }

      const sourcePrincipale =
        article.sources.find((source) =>
          source.nom === article.source &&
          source.lien === article.lien
        ) || article.sources[0];

      article.source = sourcePrincipale.nom;
      article.lien = sourcePrincipale.lien;
      article.categorie = sourcePrincipale.categorie;
      article.titre = sourcePrincipale.titre || article.titre;
      article.date = article.sources.reduce(
        (dateLaPlusRecente, source) =>
          new Date(source.date || article.date).getTime() >
          new Date(dateLaPlusRecente).getTime()
            ? source.date || article.date
            : dateLaPlusRecente,
        article.sources[0].date || article.date
      );
      article.categories = Array.from(
        new Set(
          article.sources
            .map((source) => source.categorie)
            .filter(Boolean)
        )
      );
    } else if (
      !article.manuel &&
      !sourcesAutorisees.has(article.source)
    ) {
      return false;
    }

    const dateArticle = new Date(article.date).getTime();

    if (Number.isNaN(dateArticle)) {
      return false;
    }

    return (
      maintenant - dateArticle <= dureeConservation
    );
  });
}

/**
 * Sauvegarde les articles.
 */
function sauvegarderArticles() {
  fs.writeFileSync(
    fichierArticles,
    JSON.stringify(articles, null, 2),
    "utf8"
  );
}

/**
 * Charge les articles sauvegardés.
 */
function chargerLiensMasques() {
  try {
    if (!fs.existsSync(fichierLiensMasques)) {
      liensMasques = new Set();
      return;
    }

    const donnees = JSON.parse(
      fs.readFileSync(fichierLiensMasques, "utf8")
    );

    liensMasques = new Set(
      Array.isArray(donnees) ? donnees : []
    );
  } catch (erreur) {
    liensMasques = new Set();

    console.log(
      `[${heureActuelle()}] Erreur liens masqués : ${erreur.message}`
    );
  }
}

function sauvegarderLiensMasques() {
  fs.writeFileSync(
    fichierLiensMasques,
    JSON.stringify([...liensMasques], null, 2)
  );
}

function estArticleMasque(article) {
  const publications = publicationsArticle(article);

  return (
    publications.length > 0 &&
    publications.every((publication) => {
      const cle = urlCanoniqueArticle(publication.lien);

      return Boolean(cle) && liensMasques.has(cle);
    })
  );
}

function lireJson(chemin, defaut) {
  try {
    return fs.existsSync(chemin)
      ? JSON.parse(fs.readFileSync(chemin, "utf8"))
      : defaut;
  } catch {
    return defaut;
  }
}

/**
 * Charge les données ajoutées par l'administrateur.
 */
function chargerDonneesAdmin() {
  epingles = new Set(lireJson(fichierEpingles, []));
  modifications = lireJson(fichierModifications, {});
  corbeille = lireJson(fichierCorbeille, []);
}

function sauvegarderEpingles() {
  fs.writeFileSync(fichierEpingles, JSON.stringify([...epingles], null, 2));
}

function sauvegarderModifications() {
  fs.writeFileSync(fichierModifications, JSON.stringify(modifications, null, 2));
}

function sauvegarderCorbeille() {
  fs.writeFileSync(fichierCorbeille, JSON.stringify(corbeille, null, 2));
}

/**
 * Convertit une date saisie en ISO. Retourne null si vide, false si invalide.
 */
function lireExpiration(valeur) {
  if (!valeur) {
    return null;
  }

  const date = new Date(valeur);

  return Number.isNaN(date.getTime()) ? false : date.toISOString();
}

/**
 * Retourne l'heure d'expiration d'un article, ou null.
 */
function dateExpiration(article) {
  const cle = urlCanoniqueArticle(article.lien);
  const modification = modifications[cle];
  const expire =
    modification && "expire" in modification
      ? modification.expire
      : article.expire;
  const temps = expire ? new Date(expire).getTime() : NaN;

  return Number.isNaN(temps) ? null : temps;
}

/**
 * Applique les modifications et épingles à un article affiché.
 */
function articleAffiche(article) {
  const cle = urlCanoniqueArticle(article.lien);

  return {
    ...article,
    ...(modifications[cle] || {}),
    epingle: epingles.has(cle)
  };
}

function chargerArticlesSauvegardes() {
  chargerLiensMasques();
  chargerDonneesAdmin();

  try {
    if (!fs.existsSync(fichierArticles)) {
      articles = [];
      return;
    }

    const contenu = fs.readFileSync(
      fichierArticles,
      "utf8"
    );

    const donnees = JSON.parse(contenu);

    articles = Array.isArray(donnees)
      ? regrouperArticles(
          donnees.filter(
            (article) => !estArticleMasque(article)
          )
        )
      : [];

    supprimerArticlesAnciens();

    articles.sort((articleA, articleB) => {
      return (
        new Date(articleB.date).getTime() -
        new Date(articleA.date).getTime()
      );
    });

    articles = articles.slice(0, nombreMaximumArticles);

    console.log(
      `[${heureActuelle()}] ${articles.length} article(s) chargé(s)`
    );
  } catch (erreur) {
    articles = [];

    console.log(
      `[${heureActuelle()}] Erreur de chargement : ${erreur.message}`
    );
  }
}

/**
 * Récupère un flux RSS.
 */
async function chargerFlux(source) {
  const controleur = new AbortController();

  const minuterie = setTimeout(() => {
    controleur.abort();
  }, delaiMaximumFlux);

  try {
    const reponse = await fetch(source.url, {
      method: "GET",
      signal: controleur.signal,
      headers: {
        "User-Agent": "TechPulse/1.0 RSS Reader",
        "Accept": [
          "application/rss+xml",
          "application/atom+xml",
          "application/xml",
          "text/xml",
          "*/*"
        ].join(", ")
      }
    });

    if (!reponse.ok) {
      throw new Error(
        `HTTP ${reponse.status} ${reponse.statusText}`
      );
    }

    const xml = await reponse.text();

    if (!xml.trim()) {
      throw new Error("Réponse vide");
    }

    const resultat = await parser.parseString(xml);

    return (resultat.items || []).map((article) => {
      const lien =
        article.link ||
        article.guid ||
        "#";

      const titre =
        nettoyerTexte(article.title) ||
        "Article sans titre";

      return {
        titre,
        lien,
        source: source.nom,
        categorie: source.categorie,
        date: trouverDate(article),
        resume: nettoyerTexte(
          article.contentSnippet ||
          article.content ||
          article["content:encoded"] ||
          article.summary ||
          article.description,
          900
        ),
        mots: compterMots(
          article["content:encoded"],
          article.content,
          article.contentSnippet,
          article.summary,
          article.description
        ),
        image: trouverImage(article)
      };
    });
  } finally {
    clearTimeout(minuterie);
  }
}

/**
 * Actualise tous les flux.
 */
async function actualiserTousLesFlux({ persister = true } = {}) {
  if (miseAJourEnCours) {
    console.log(
      `[${heureActuelle()}] Mise à jour déjà en cours`
    );

    return articles;
  }

  miseAJourEnCours = true;
  erreursDerniereMiseAJour = [];

  console.log(
    `[${heureActuelle()}] Début de la mise à jour`
  );

  const articlesRecuperes = [];

  try {
    for (const source of flux) {
      try {
        const nouveauxArticles =
          await chargerFlux(source);

        articlesRecuperes.push(
          ...nouveauxArticles.filter(
            (article) => !estArticleMasque(article)
          )
        );

        console.log(
          `[${heureActuelle()}] ${source.nom} : ` +
          `${nouveauxArticles.length} article(s)`
        );
      } catch (erreur) {
        const message =
          erreur.name === "AbortError"
            ? "Délai dépassé après 20 secondes"
            : erreur.message;

        erreursDerniereMiseAJour.push({
          source: source.nom,
          url: source.url,
          erreur: message
        });

        console.log(
          `[${heureActuelle()}] Erreur ${source.nom} : ${message}`
        );
      }
    }

    articles = regrouperArticles(
      articles.concat(articlesRecuperes)
    );

    supprimerArticlesAnciens();

    articles.sort((articleA, articleB) => {
      return (
        new Date(articleB.date).getTime() -
        new Date(articleA.date).getTime()
      );
    });

    articles = articles.slice(0, nombreMaximumArticles);

    if (persister) sauvegarderArticles();

    derniereMiseAJour =
      new Date().toISOString();

    console.log(
      `[${heureActuelle()}] Mise à jour terminée`
    );

    console.log(
      `[${heureActuelle()}] Total : ${articles.length} article(s)`
    );

    return articles;
  } finally {
    miseAJourEnCours = false;
  }
}

/**
 * Sert les fichiers du dossier public.
 */
app.use(
  express.static(
    path.join(__dirname, "dist")
  )
);

/**
 * Retourne les articles.
 */
app.get("/api/articles", (req, res) => {
  supprimerArticlesAnciens();

  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate"
  );

  const affiches = articles.map(articleAffiche);

  affiches.sort((articleA, articleB) =>
    Number(articleB.epingle) - Number(articleA.epingle)
  );

  res.json(affiches);
});

/**
 * Ajoute un article saisi par l'administrateur.
 */
app.post(
  "/api/admin/articles",
  exigerAdmin,
  express.json({ limit: "10kb" }),
  (req, res) => {
    const titre = nettoyerTexte(req.body?.titre, 300);
    const lien = String(req.body?.lien || "").trim();
    const source = nettoyerTexte(req.body?.source, 100) || "Ajout manuel";
    const resume = nettoyerTexte(req.body?.resume, 900);
    const date = req.body?.date ? new Date(req.body.date) : new Date();
    const expire = lireExpiration(req.body?.expire);

    let lienValide = false;

    try {
      lienValide = ["http:", "https:"].includes(new URL(lien).protocol);
    } catch {
      lienValide = false;
    }

    if (!titre || !lienValide || Number.isNaN(date.getTime()) || expire === false) {
      return res.status(400).json({
        erreur: "Titre, lien http(s), date et expiration valides sont requis."
      });
    }

    const cle = urlCanoniqueArticle(lien);

    if (
      articles.some((article) =>
        publicationsArticle(article).some(
          (publication) => urlCanoniqueArticle(publication.lien) === cle
        )
      )
    ) {
      return res.status(409).json({ erreur: "Cet article existe déjà." });
    }

    liensMasques.delete(cle);
    sauvegarderLiensMasques();

    articles.push({
      titre,
      lien,
      source,
      categorie: "Ajout manuel",
      date: date.toISOString(),
      resume,
      mots: compterMots(resume),
      image: null,
      manuel: true,
      expire
    });

    articles.sort((articleA, articleB) => {
      return (
        new Date(articleB.date).getTime() -
        new Date(articleA.date).getTime()
      );
    });

    articles = articles.slice(0, nombreMaximumArticles);
    sauvegarderArticles();

    res.status(201).json({ ajoute: true, titre });
  }
);

/**
 * Supprime un article et bloque ses liens pour qu'il ne revienne pas.
 */
app.delete(
  "/api/admin/articles",
  exigerAdmin,
  express.json({ limit: "10kb" }),
  (req, res) => {
    const cle = urlCanoniqueArticle(String(req.body?.lien || "").trim());

    if (!cle) {
      return res.status(400).json({ erreur: "Lien invalide." });
    }

    const cible = articles.find((article) =>
      urlCanoniqueArticle(article.lien) === cle ||
      publicationsArticle(article).some(
        (publication) => urlCanoniqueArticle(publication.lien) === cle
      )
    );

    if (!cible) {
      return res.status(404).json({ erreur: "Article introuvable." });
    }

    liensMasques.add(cle);

    publicationsArticle(cible).forEach((publication) => {
      const cleLien = urlCanoniqueArticle(publication.lien);

      if (cleLien) liensMasques.add(cleLien);
    });

    articles = articles.filter((article) => article !== cible);

    if (cible.manuel) {
      corbeille.unshift({ ...cible, supprimeLe: new Date().toISOString() });
      corbeille = corbeille.slice(0, 200);
      sauvegarderCorbeille();
    }

    sauvegarderLiensMasques();
    sauvegarderArticles();

    res.json({ supprime: true, titre: cible.titre });
  }
);

/**
 * Trouve un article affiché à partir de n'importe lequel de ses liens.
 */
function trouverArticle(cle) {
  return articles.find((article) =>
    urlCanoniqueArticle(article.lien) === cle ||
    publicationsArticle(article).some(
      (publication) => urlCanoniqueArticle(publication.lien) === cle
    )
  );
}

/**
 * Modifie titre, résumé, source ou expiration d'un article.
 */
app.put(
  "/api/admin/articles",
  exigerAdmin,
  express.json({ limit: "10kb" }),
  (req, res) => {
    const cle = urlCanoniqueArticle(String(req.body?.lien || "").trim());
    const cible = cle ? trouverArticle(cle) : null;

    if (!cible) {
      return res.status(404).json({ erreur: "Article introuvable." });
    }

    const modif = { ...(modifications[cle] || {}) };

    if ("titre" in req.body) {
      const titre = nettoyerTexte(req.body.titre, 300);

      if (!titre) {
        return res.status(400).json({ erreur: "Titre invalide." });
      }

      modif.titre = titre;
    }

    if ("resume" in req.body) {
      modif.resume = nettoyerTexte(req.body.resume, 900);
    }

    if ("source" in req.body) {
      modif.source = nettoyerTexte(req.body.source, 100) || "Ajout manuel";
    }

    if ("expire" in req.body) {
      const expire = lireExpiration(req.body.expire);

      if (expire === false) {
        return res.status(400).json({ erreur: "Date d'expiration invalide." });
      }

      modif.expire = expire;
    }

    modifications[cle] = modif;
    sauvegarderModifications();

    res.json({ modifie: true, titre: modif.titre || cible.titre });
  }
);

/**
 * Épingle ou désépingle un article en tête de liste.
 */
app.post(
  "/api/admin/epingle",
  exigerAdmin,
  express.json({ limit: "10kb" }),
  (req, res) => {
    const cle = urlCanoniqueArticle(String(req.body?.lien || "").trim());

    if (!cle || !trouverArticle(cle)) {
      return res.status(404).json({ erreur: "Article introuvable." });
    }

    if (req.body?.epingle === false) {
      epingles.delete(cle);
    } else {
      epingles.add(cle);
    }

    sauvegarderEpingles();

    res.json({ epingle: epingles.has(cle) });
  }
);

/**
 * Liste les liens bloqués et les articles manuels présents dans la corbeille.
 */
app.get("/api/admin/masques", exigerAdmin, (req, res) => {
  const titres = new Map(
    corbeille.map((article) => [urlCanoniqueArticle(article.lien), article.titre])
  );

  res.json({
    masques: [...liensMasques].map((cle) => ({
      lien: cle,
      titre: titres.get(cle) || cle
    })),
    corbeille: corbeille.map((article) => ({
      lien: article.lien,
      titre: article.titre,
      supprimeLe: article.supprimeLe
    }))
  });
});

/**
 * Restaure un lien bloqué. Un article manuel supprimé revient dans la liste.
 */
app.post(
  "/api/admin/masques/restaurer",
  exigerAdmin,
  express.json({ limit: "10kb" }),
  (req, res) => {
    const cle = urlCanoniqueArticle(String(req.body?.lien || "").trim());

    if (!cle || (!liensMasques.has(cle) && !corbeille.some((article) => urlCanoniqueArticle(article.lien) === cle))) {
      return res.status(404).json({ erreur: "Lien masqué introuvable." });
    }

    liensMasques.delete(cle);
    sauvegarderLiensMasques();

    const index = corbeille.findIndex((article) => urlCanoniqueArticle(article.lien) === cle);
    let titre = cle;

    if (index !== -1) {
      const [{ supprimeLe, ...article }] = corbeille.splice(index, 1);

      titre = article.titre;
      articles.push(article);
      articles.sort((articleA, articleB) =>
        new Date(articleB.date).getTime() - new Date(articleA.date).getTime()
      );
      articles = articles.slice(0, nombreMaximumArticles);
      sauvegarderArticles();
      sauvegarderCorbeille();
    }

    res.json({ restaure: true, titre });
  }
);

/**
 * Statistiques de l'espace administrateur.
 */
app.get("/api/admin/stats", exigerAdmin, (req, res) => {
  res.json({
    articles: articles.length,
    manuels: articles.filter((article) => article.manuel).length,
    epingles: epingles.size,
    masques: liensMasques.size,
    corbeille: corbeille.length,
    derniereMiseAJour,
    miseAJourEnCours
  });
});

/**
 * Force une actualisation.
 */
app.get("/api/actualiser", async (req, res) => {
  try {
    await actualiserTousLesFlux();

    res.setHeader(
      "Cache-Control",
      "no-store, no-cache, must-revalidate"
    );

    res.json(articles);
  } catch (erreur) {
    res.status(500).json({
      erreur: erreur.message,
      articles
    });
  }
});

/**
 * Donne l'état des flux.
 */
app.get("/api/statut", (req, res) => {
  res.json({
    nombreArticles: articles.length,
    miseAJourEnCours,
    derniereMiseAJour,
    erreurs: erreursDerniereMiseAJour,
    sources: flux
  });
});

app.use("/api/comptes", routeurComptes);
app.use("/api/image", creerRouteurImage());

async function genererArticlesStatiques() {
  articles = [];
  liensMasques = new Set();
  epingles = new Set();
  modifications = {};
  corbeille = [];
  const resultat = await actualiserTousLesFlux({ persister: false });
  if (!resultat.length) {
    throw new Error("Aucun article disponible : publication statique annulée.");
  }
  return {
    actualiseLe: derniereMiseAJour,
    articles: resultat,
    sourcesIndisponibles: erreursDerniereMiseAJour.map(({ source }) => source)
  };
}

if (require.main === module) {
  chargerArticlesSauvegardes();

  app.listen(PORT, "127.0.0.1", () => {
    console.log(
      `Site disponible sur http://localhost:${PORT}`
    );

    actualiserTousLesFlux().catch((erreur) => {
      console.log(
        `[${heureActuelle()}] Erreur au démarrage : ${erreur.message}`
      );
    });
  });

  setInterval(
    () => actualiserTousLesFlux(),
    5 * 60 * 1000
  );
}

module.exports = { genererArticlesStatiques };