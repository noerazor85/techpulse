const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const { creerRouteurFluxPartages, adressePublique, validerUrl } = require("./flux-partages");

test("refuse les adresses locales et les URL RSS non publiques", () => {
  for (const adresse of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "224.0.0.1", "::1"]) {
    assert.equal(adressePublique(adresse), false, adresse);
  }
  assert.equal(adressePublique("8.8.8.8"), true);
  for (const url of ["http://example.com/feed", "https://127.0.0.1/feed", "https://[::1]/feed", "https://localhost/feed", "https://user:secret@example.com/feed", "https://example.com:8443/feed"]) {
    assert.throws(() => validerUrl(url), undefined, url);
  }
  assert.equal(validerUrl("https://example.com/feed#section").href, "https://example.com/feed");
});

test("les flux sont partagés, persistants et supprimables uniquement par un administrateur", async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "techpulse-flux-"));
  const fichier = path.join(dossier, "flux.json");
  let chargements = 0;
  const charger = async () => {
    chargements += 1;
    return { nom: "Flux de test", articles: [{ titre: "Article", lien: "https://example.com/article" }] };
  };
  const exigerAdmin = (req, res, next) => req.headers["x-test-admin"] === "oui"
    ? next()
    : res.status(403).json({ erreur: "Action réservée à l'administrateur." });
  const app = express();
  app.use("/flux", creerRouteurFluxPartages({ fichier, exigerAdmin, charger }));
  const serveur = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const base = `http://127.0.0.1:${serveur.address().port}/flux`;
  try {
    const ajouter = () => fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://example.com/feed" })
    });
    const creation = await ajouter();
    assert.equal(creation.status, 201);
    const source = await creation.json();
    assert.equal((await ajouter()).status, 409);
    assert.deepEqual(await (await fetch(base)).json(), [source]);
    assert.equal((await (await fetch(`${base}/${source.id}/articles`)).json()).articles[0].titre, "Article");
    assert.equal(chargements, 1);
    assert.equal((await fetch(`${base}/${source.id}`, { method: "DELETE" })).status, 403);
    assert.deepEqual(JSON.parse(fs.readFileSync(fichier, "utf8")), [source]);
    assert.equal((await fetch(`${base}/${source.id}`, { method: "DELETE", headers: { "x-test-admin": "oui" } })).status, 200);
    assert.deepEqual(await (await fetch(base)).json(), []);
    assert.equal((await fetch(`${base}/${source.id}/articles`)).status, 404);
  } finally {
    await new Promise((resolve, reject) => serveur.close((error) => error ? reject(error) : resolve()));
    if (fs.existsSync(fichier)) fs.unlinkSync(fichier);
    fs.rmdirSync(dossier);
  }
});
