const express = require("express");
const https = require("https");
const { validerUrl, resoudreAdresse } = require("./flux-partages");

const tailleMaximale = 5 * 1024 * 1024;

function typeImage(image) {
  if (image.length >= 8 && image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff) return "image/jpeg";
  if (image.length >= 6 && ["GIF87a", "GIF89a"].includes(image.toString("ascii", 0, 6))) return "image/gif";
  if (image.length >= 12 && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (image.length >= 12 && image.toString("ascii", 4, 8) === "ftyp" && ["avif", "avis"].includes(image.toString("ascii", 8, 12))) return "image/avif";
  return null;
}

function creerRouteurImage({ resoudre = resoudreAdresse, requeteHttps = https.get } = {}) {
  const routeur = express.Router();

  async function telecharger(valeur, redirections = 0) {
    const url = validerUrl(valeur);
    const adresse = await resoudre(url.hostname);
    const resultat = await new Promise((resolve, reject) => {
      const requete = requeteHttps(url, {
        family: 4,
        signal: AbortSignal.timeout(10000),
        lookup: (_hostname, _options, callback) => callback(null, adresse, 4),
        headers: { "User-Agent": "TechPulse/1.0", Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif" }
      }, (reponse) => {
        if ([301, 302, 303, 307, 308].includes(reponse.statusCode)) {
          reponse.resume();
          if (!reponse.headers.location || redirections >= 3) {
            reject(new Error("Redirection d'image invalide ou trop nombreuse."));
            return;
          }
          try {
            resolve({ redirection: new URL(reponse.headers.location, url).href });
          } catch {
            reject(new Error("Redirection d'image invalide."));
          }
          return;
        }
        if (reponse.statusCode < 200 || reponse.statusCode >= 300) {
          reponse.resume();
          reject(new Error(`Image inaccessible : HTTP ${reponse.statusCode}.`));
          return;
        }
        const morceaux = [];
        let taille = 0;
        reponse.on("data", (morceau) => {
          taille += morceau.length;
          if (taille > tailleMaximale) {
            requete.destroy(new Error("L'image dépasse 5 Mo."));
            return;
          }
          morceaux.push(morceau);
        });
        reponse.on("error", reject);
        reponse.on("aborted", () => reject(new Error("Téléchargement de l'image interrompu.")));
        reponse.on("end", () => resolve({ image: Buffer.concat(morceaux) }));
      });
      requete.setTimeout(8000, () => requete.destroy(new Error("Délai de chargement de l'image dépassé.")));
      requete.on("error", reject);
    });
    return resultat.redirection ? telecharger(resultat.redirection, redirections + 1) : resultat.image;
  }

  routeur.get("/", async (req, res) => {
    if (typeof req.query.url !== "string") return res.status(400).end();
    try {
      const image = await telecharger(req.query.url);
      const type = typeImage(image);
      if (!type) throw new Error("Format d'image non pris en charge.");
      res.setHeader("Content-Type", type);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      res.end(image);
    } catch (erreur) {
      console.warn(`[Images] Chargement impossible : ${erreur.message}`);
      res.status(404).end();
    }
  });

  return routeur;
}

module.exports = { creerRouteurImage };
