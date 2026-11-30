const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");

const fichierComptes = path.join(__dirname, "comptes.json");
const nomCookie = "techpulse_session";
const dureeSession = 30 * 24 * 60 * 60 * 1000;
const sessions = new Map();

function chargerComptes() {
  try {
    return JSON.parse(fs.readFileSync(fichierComptes, "utf8"));
  } catch (erreur) {
    if (erreur.code === "ENOENT") return [];
    throw erreur;
  }
}

let comptes = chargerComptes();

function sauvegarderComptes() {
  const temporaire = `${fichierComptes}.tmp`;

  fs.writeFileSync(temporaire, JSON.stringify(comptes, null, 2));
  fs.renameSync(temporaire, fichierComptes);
}

function hacher(motDePasse, sel) {
  return crypto.scryptSync(motDePasse, sel, 64).toString("hex");
}

function verifierMotDePasse(motDePasse, compte) {
  const attendu = Buffer.from(compte.hash, "hex");
  const obtenu = Buffer.from(hacher(motDePasse, compte.sel), "hex");

  return crypto.timingSafeEqual(attendu, obtenu);
}

const preferencesParDefaut = {
  theme: "dark",
  compact: false,
  periode: "all",
  tri: "recent",
  nouveaute: "all",
  lecture: "all",
  sites: [],
  categories: []
};

function nettoyerPreferences(valeur) {
  const source = valeur && typeof valeur === "object" ? valeur : {};
  const texte = (valeur, defaut) =>
    typeof valeur === "string" && valeur.length <= 50 ? valeur : defaut;
  const liste = (valeur) =>
    Array.isArray(valeur)
      ? valeur
          .filter((item) => typeof item === "string" && item.length <= 100)
          .slice(0, 100)
      : [];

  return {
    theme: source.theme === "light" ? "light" : "dark",
    compact: source.compact === true,
    periode: texte(source.periode, "all"),
    tri: texte(source.tri, "recent"),
    nouveaute: texte(source.nouveaute, "all"),
    lecture: texte(source.lecture, "all"),
    sites: liste(source.sites),
    categories: liste(source.categories)
  };
}

function lireCookie(entete, nom) {
  for (const morceau of (entete || "").split(";")) {
    const [cle, ...valeur] = morceau.trim().split("=");

    if (cle === nom) {
      return decodeURIComponent(valeur.join("="));
    }
  }

  return null;
}

function lireUtilisateur(req) {
  const token = lireCookie(req.headers.cookie, nomCookie);
  const session = token && sessions.get(token);

  if (!session) return null;

  if (session.expire < Date.now()) {
    sessions.delete(token);
    return null;
  }

  return comptes.find((compte) => compte.id === session.userId) || null;
}

function ouvrirSession(res, compte) {
  const token = crypto.randomBytes(32).toString("hex");

  sessions.set(token, {
    userId: compte.id,
    expire: Date.now() + dureeSession
  });

  res.setHeader(
    "Set-Cookie",
    `${nomCookie}=${token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${dureeSession / 1000}`
  );
}

function reponseCompte(compte) {
  return {
    connecte: true,
    email: compte.email,
    role: compte.role || "utilisateur",
    preferences: compte.preferences
  };
}

const routeur = express.Router();

routeur.use(express.json({ limit: "10kb" }));

routeur.post("/inscription", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const motDePasse = String(req.body?.motDePasse || "");

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ erreur: "Adresse email invalide." });
  }

  if (motDePasse.length < 8 || motDePasse.length > 200) {
    return res
      .status(400)
      .json({ erreur: "Le mot de passe doit contenir entre 8 et 200 caractères." });
  }

  if (comptes.some((compte) => compte.email === email)) {
    return res
      .status(409)
      .json({ erreur: "Un compte existe déjà avec cet email." });
  }

  const sel = crypto.randomBytes(16).toString("hex");
  const compte = {
    id: crypto.randomUUID(),
    email,
    role: "utilisateur",
    sel,
    hash: hacher(motDePasse, sel),
    preferences: { ...preferencesParDefaut },
    creeLe: new Date().toISOString()
  };

  comptes.push(compte);
  sauvegarderComptes();
  ouvrirSession(res, compte);

  res.status(201).json(reponseCompte(compte));
});

routeur.post("/connexion", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const motDePasse = String(req.body?.motDePasse || "");
  const compte = comptes.find((item) => item.email === email);

  if (!compte || !verifierMotDePasse(motDePasse, compte)) {
    return res
      .status(401)
      .json({ erreur: "Email ou mot de passe incorrect." });
  }

  ouvrirSession(res, compte);

  res.json(reponseCompte(compte));
});

routeur.post("/deconnexion", (req, res) => {
  const token = lireCookie(req.headers.cookie, nomCookie);

  if (token) sessions.delete(token);

  res.setHeader(
    "Set-Cookie",
    `${nomCookie}=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
  );

  res.json({ connecte: false });
});

routeur.get("/moi", (req, res) => {
  const compte = lireUtilisateur(req);

  res.setHeader("Cache-Control", "no-store");

  res.json(compte ? reponseCompte(compte) : { connecte: false });
});

routeur.put("/preferences", (req, res) => {
  const compte = lireUtilisateur(req);

  if (!compte) {
    return res.status(401).json({ erreur: "Connexion requise." });
  }

  compte.preferences = nettoyerPreferences(req.body);
  sauvegarderComptes();

  res.json({ preferences: compte.preferences });
});

routeur.use((erreur, req, res, next) => {
  if (erreur.type === "entity.parse.failed" || erreur.type === "entity.too.large") {
    return res.status(400).json({ erreur: "Requête invalide." });
  }

  next(erreur);
});

function exigerAdmin(req, res, next) {
  const compte = lireUtilisateur(req);

  if (!compte || compte.role !== "admin") {
    return res.status(403).json({ erreur: "Action réservée à l'administrateur." });
  }

  next();
}

module.exports = { routeur, exigerAdmin };
