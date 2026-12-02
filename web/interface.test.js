const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const puppeteer = require("puppeteer-core");

const navigateur = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser"
].find((chemin) => chemin && fs.existsSync(chemin));

test("navigation et filtres restent utilisables sur ordinateur et mobile", {
  skip: navigateur ? false : "Chrome ou Chromium introuvable ; définir CHROME_PATH."
}, async (t) => {
  const app = express();
  const date = new Date().toISOString();
  let erreurChargement = false;
  app.get("/projet/articles.json", (_req, res) => {
    if (erreurChargement) return res.sendStatus(503);
    res.json({
      actualiseLe: date,
      sourcesIndisponibles: [],
      articles: [
        { titre: "Article IA", lien: "https://example.com/ia", source: "Source IA", categorie: "ia", date },
        { titre: "Article matériel", lien: "https://example.com/materiel", source: "Source matériel", categorie: "materiel", date: new Date(Date.now() - 86400000).toISOString(), epingle: true }
      ]
    });
  });
  app.use("/projet", express.static(path.join(__dirname, "public")));
  const serveur = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });

  await t.test("la session sécurisée fonctionne en HTTP sur localhost", {
    skip: navigateur ? false : "Chrome ou Chromium introuvable ; définir CHROME_PATH."
  }, async (t) => {
    const fichierComptes = path.join(__dirname, "comptes.json");
    const lire = fs.readFileSync;
    const ecrire = fs.writeFileSync;
    const renommer = fs.renameSync;
    t.mock.method(fs, "readFileSync", (fichier, ...args) =>
      fichier === fichierComptes ? "[]" : lire(fichier, ...args));
    t.mock.method(fs, "writeFileSync", (fichier, ...args) =>
      fichier === `${fichierComptes}.tmp` ? undefined : ecrire(fichier, ...args));
    t.mock.method(fs, "renameSync", (ancien, nouveau) =>
      ancien === `${fichierComptes}.tmp` && nouveau === fichierComptes ? undefined : renommer(ancien, nouveau));

    const { routeur } = require("./comptes");
    const app = express();
    app.use("/api/comptes", routeur);
    app.get("/", (_req, res) => res.send("TechPulse"));
    const serveur = await new Promise((resolve) => {
      const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });
    t.after(() => new Promise((resolve, reject) => serveur.close((error) => error ? reject(error) : resolve())));
    const browser = await puppeteer.launch({ executablePath: navigateur, headless: true });
    t.after(() => browser.close());

    for (const host of ["127.0.0.1", "localhost"]) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.goto(`http://${host}:${serveur.address().port}/`);
        const resultats = await page.evaluate(async (nom) => {
          const inscription = await fetch("/api/comptes/inscription", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: `${nom}@example.com`, motDePasse: "mot-de-passe-test" })
          });
          const moi = await (await fetch("/api/comptes/moi")).json();
          await fetch("/api/comptes/deconnexion", { method: "POST" });
          const apresDeconnexion = await (await fetch("/api/comptes/moi")).json();
          return { status: inscription.status, moi, apresDeconnexion };
        }, host);
        assert.equal(resultats.status, 201);
        assert.equal(resultats.moi.connecte, true);
        assert.equal(resultats.apresDeconnexion.connecte, false);
      } finally {
        await context.close();
      }
    }
  });
  t.after(() => new Promise((resolve, reject) => serveur.close((error) => error ? reject(error) : resolve())));
  const browser = await puppeteer.launch({ executablePath: navigateur, headless: true });
  t.after(() => browser.close());

  for (const width of [1440, 1024, 768, 390]) {
    const context = await browser.createBrowserContext();
    try {
      const page = await context.newPage();
      const erreurs = [];
      const requetesApi = [];
      page.on("pageerror", (erreur) => erreurs.push(erreur.message));
      page.on("request", (requete) => {
        if (new URL(requete.url()).pathname.startsWith("/api/")) requetesApi.push(requete.url());
      });
      await page.setViewport({ width, height: 900 });
      await page.goto(`http://127.0.0.1:${serveur.address().port}/projet/`, { waitUntil: "networkidle2" });
      assert.equal(await page.$("#digestTab"), null);
      for (const id of ["personalTab", "sharedTab", "outageTab", "sharedView", "outageFeed"]) {
        assert.equal(await page.$(`#${id}`), null);
      }
      assert.equal(await page.$eval("#newsView", (vue) => vue.hidden), false);
      assert.equal(await page.$$eval("#articles .card", (cartes) => cartes.length), 2);
      assert.equal(await page.$eval("#articles .day-sep", (titre) => titre.textContent), "Articles épinglés");
      assert.match(await page.$eval("#articles .card h3", (titre) => titre.textContent), /Article matériel/);
      assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
      assert.equal(await page.$eval("#articles", (section) => section.getAttribute("aria-labelledby")), "feedHeading");
      const positions = await page.evaluate(() => {
        const bounds = (selector) => {
          const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect();
          return { left, right, top, bottom };
        };
        const trends = document.querySelector("#trends");
        const wasHidden = trends.hidden;
        trends.hidden = false;
        const result = {
          sidebar: bounds(".sidebar"),
          topbar: bounds(".topbar"),
          heading: bounds(".page-head"),
          trends: bounds("#trends")
        };
        trends.hidden = wasHidden;
        return result;
      });
      assert.ok(positions.heading.top >= positions.topbar.bottom);
      assert.ok(positions.trends.top >= positions.heading.bottom);
      if (width > 860) assert.ok(positions.heading.left >= positions.sidebar.right);

      const menu = width <= 640 ? '.mobile-bar [data-menu="sites"]' : '.menu-btn[data-menu="sites"]';
      await page.click(menu);
      await page.click('#sites .check-row[data-label="Source IA"] input');
      assert.deepEqual(await page.$$eval("#articles .card h3", (titres) =>
        titres.map((titre) => titre.textContent.trim())), ["Article IA"]);
      await page.keyboard.press("Escape");
      assert.equal(await page.$("#sites.open"), null);
      await page.reload({ waitUntil: "networkidle2" });
      assert.deepEqual(await page.$$eval("#articles .card h3", (titres) =>
        titres.map((titre) => titre.textContent.trim())), ["Article IA"]);

      await page.click("#reset");
      await page.click("#compact");
      assert.equal(await page.$eval("body", (body) => body.classList.contains("compact-mode")), true);
      await page.click("#theme");
      assert.equal(await page.$eval("body", (body) => body.classList.contains("light")), true);
      await page.click(width <= 640 ? "#mFavorites" : "#favoris");
      assert.equal(await page.$eval("#favoris", (bouton) => bouton.classList.contains("active")), true);
      erreurChargement = true;
      await page.click("#actualiser");
      await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Impossible de charger"));
      erreurChargement = false;
      assert.deepEqual(erreurs, []);
      assert.deepEqual(requetesApi, []);
    } finally {
      await context.close();
    }
  }
});
