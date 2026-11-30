const crypto = require("crypto");
const dns = require("dns");
const fs = require("fs");
const https = require("https");
const net = require("net");
const express = require("express");
const Parser = require("rss-parser");

const adressesInterdites = new net.BlockList();
[
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
  ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]
].forEach(([adresse, prefixe]) => adressesInterdites.addSubnet(adresse, prefixe));

function adressePublique(adresse) {
  return net.isIP(adresse) === 4 && !adressesInterdites.check(adresse, "ipv4");
}

function validerUrl(valeur) {
  let url;
  try {
    url = new URL(valeur);
  } catch {
    throw new Error("Adresse RSS invalide.");
  }
  if (url.protocol !== "https:" || url.username || url.password ||
      url.port || net.isIP(url.hostname.replace(/^\[|\]$/g, "")) || url.hostname === "localhost" ||
      url.hostname.endsWith(".localhost") || url.hostname.length > 253 ||
      url.href.length > 2048) {
    throw new Error("Utilisez une adresse HTTPS publique sans identifiants ni port personnalisé.");
  }
  url.hash = "";
  return url;
}

async function resoudreAdresse(hostname) {
  const resolver = new dns.promises.Resolver({ timeout: 3000, tries: 1 });
  let adresses;
  try {
    adresses = await resolver.resolve4(hostname);
  } catch {
    throw new Error("Impossible de résoudre le domaine public du flux.");
  }
  if (!adresses.length || adresses.some((adresse) => !adressePublique(adresse))) {
    throw new Error("Le flux doit être hébergé sur une adresse publique.");
  }
  return adresses[0];
}

async function telechargerFlux(valeur, redirections = 0) {
  const url = validerUrl(valeur);
  const adresse = await resoudreAdresse(url.hostname);

  const resultat = await new Promise((resolve, reject) => {
    const requete = https.get(url, {
      family: 4,
      signal: AbortSignal.timeout(10000),
      lookup: (_hostname, _options, callback) => callback(null, adresse, 4),
      headers: { "User-Agent": "TechPulse/1.0 RSS Reader", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" }
    }, (reponse) => {
      if ([301, 302, 303, 307, 308].includes(reponse.statusCode)) {
        reponse.resume();
        if (!reponse.headers.location || redirections >= 3) {
          reject(new Error("Redirection du flux invalide ou trop nombreuse."));
          return;
        }
        try {
          resolve({ redirection: new URL(reponse.headers.location, url).href });
        } catch {
          reject(new Error("Redirection du flux invalide."));
        }
        return;
      }
      if (reponse.statusCode < 200 || reponse.statusCode >= 300) {
        reponse.resume();
        reject(new Error(`Le flux a répondu HTTP ${reponse.statusCode}.`));
        return;
      }
      const morceaux = [];
      let taille = 0;
      reponse.on("data", (morceau) => {
        taille += morceau.length;
        if (taille > 2 * 1024 * 1024) {
          requete.destroy(new Error("Le flux dépasse 2 Mo."));
          return;
        }
        morceaux.push(morceau);
      });
      reponse.on("error", reject);
      reponse.on("aborted", () => reject(new Error("Téléchargement du flux interrompu.")));
      reponse.on("end", () => resolve({ xml: Buffer.concat(morceaux).toString("utf8"), url: url.href }));
    });
    requete.setTimeout(8000, () => requete.destroy(new Error("Délai de chargement du flux dépassé.")));
    requete.on("error", reject);
  });

  return resultat.redirection
    ? telechargerFlux(resultat.redirection, redirections + 1)
    : resultat;
}

const texte = (valeur, max) => String(valeur || "")
  .replace(/<[^>]*>/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, max);

async function chargerFluxPartage(url) {
  const resultat = await telechargerFlux(url);
  const feed = await new Parser().parseString(resultat.xml);
  if (!Array.isArray(feed.items)) throw new Error("Flux RSS ou Atom invalide.");

  const articles = feed.items.slice(0, 30).flatMap((item) => {
    let lien;
    try {
      lien = new URL(item.link, resultat.url);
    } catch {
      return [];
    }
    if (!["http:", "https:"].includes(lien.protocol) || lien.username || lien.password) return [];
    const titre = texte(item.title, 300);
    if (!titre) return [];
    const date = new Date(item.isoDate || item.pubDate);
    return [{
      titre,
      lien: lien.href,
      date: Number.isNaN(date.getTime()) ? null : date.toISOString(),
      resume: texte(item.contentSnippet || item.summary || item.content, 900)
    }];
  });

  return { nom: texte(feed.title, 100) || new URL(url).hostname, articles };
}

function creerRouteurFluxPartages({ fichier, exigerAdmin, charger = chargerFluxPartage }) {
  const routeur = express.Router();
  let flux;
  try {
    flux = JSON.parse(fs.readFileSync(fichier, "utf8"));
    if (!Array.isArray(flux)) throw new Error("Liste de flux invalide.");
  } catch (erreur) {
    if (erreur.code !== "ENOENT") throw erreur;
    flux = [];
  }
  const cache = new Map();
  const chargements = new Map();
  let ajoutEnCours = false;

  function sauvegarder(nouveauxFlux) {
    const temporaire = `${fichier}.tmp`;
    fs.writeFileSync(temporaire, JSON.stringify(nouveauxFlux, null, 2));
    fs.renameSync(temporaire, fichier);
    flux = nouveauxFlux;
  }

  async function chargerEnCache(source) {
    const entree = cache.get(source.id);
    if (entree && Date.now() - entree.date < 120000) return entree.donnees;
    if (!chargements.has(source.id)) {
      chargements.set(source.id, charger(source.url).then((donnees) => {
        if (flux.some((item) => item.id === source.id)) {
          cache.set(source.id, { date: Date.now(), donnees });
        }
        return donnees;
      }).finally(() => chargements.delete(source.id)));
    }
    return chargements.get(source.id);
  }

  routeur.use(express.json({ limit: "4kb" }));
  routeur.get("/", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(flux);
  });

  routeur.post("/", async (req, res) => {
    let url;
    try {
      url = validerUrl(typeof req.body?.url === "string" ? req.body.url.trim() : "").href;
    } catch (erreur) {
      return res.status(400).json({ erreur: erreur.message });
    }
    if (flux.some((source) => source.url === url)) return res.status(409).json({ erreur: "Ce flux est déjà partagé." });
    if (flux.length >= 50) return res.status(400).json({ erreur: "La limite de 50 flux partagés est atteinte." });
    if (ajoutEnCours) return res.status(429).json({ erreur: "Un ajout est déjà en cours. Réessayez." });
    ajoutEnCours = true;
    try {
      const donnees = await charger(url);
      const source = { id: crypto.randomUUID(), nom: donnees.nom, url };
      try {
        sauvegarder([...flux, source]);
      } catch (erreur) {
        console.error("[Flux partagés] Enregistrement impossible :", erreur.message);
        return res.status(500).json({ erreur: "Impossible d'enregistrer le flux." });
      }
      cache.set(source.id, { date: Date.now(), donnees });
      res.status(201).json(source);
    } catch (erreur) {
      console.error("[Flux partagés] Ajout impossible :", erreur.message);
      res.status(400).json({ erreur: `Impossible d'ajouter ce flux : ${erreur.message}` });
    } finally {
      ajoutEnCours = false;
    }
  });

  routeur.get("/:id/articles", async (req, res) => {
    const source = flux.find((item) => item.id === req.params.id);
    if (!source) return res.status(404).json({ erreur: "Flux introuvable." });
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json(await chargerEnCache(source));
    } catch (erreur) {
      console.error(`[Flux partagés] ${source.nom} : ${erreur.message}`);
      res.status(502).json({ erreur: `Impossible de charger ce flux : ${erreur.message}` });
    }
  });

  routeur.delete("/:id", exigerAdmin, (req, res) => {
    if (!flux.some((source) => source.id === req.params.id)) {
      return res.status(404).json({ erreur: "Flux introuvable." });
    }
    try {
      sauvegarder(flux.filter((source) => source.id !== req.params.id));
      cache.delete(req.params.id);
      res.json({ supprime: true });
    } catch (erreur) {
      console.error("[Flux partagés] Suppression impossible :", erreur.message);
      res.status(500).json({ erreur: "Impossible de supprimer ce flux." });
    }
  });

  return routeur;
}

module.exports = { creerRouteurFluxPartages, adressePublique, validerUrl, resoudreAdresse };
