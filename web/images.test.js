const test = require("node:test");
const assert = require("node:assert/strict");
const dns = require("node:dns");
const { EventEmitter } = require("node:events");
const { Readable } = require("node:stream");
const express = require("express");
const { creerRouteurImage } = require("./images");
const { resoudreAdresse } = require("./flux-partages");

test("la résolution DNS refuse les adresses privées, même mélangées aux adresses publiques", async (t) => {
  let adresses = ["8.8.8.8", "127.0.0.1"];
  t.mock.method(dns.promises.Resolver.prototype, "resolve4", async () => adresses);
  await assert.rejects(resoudreAdresse("example.com"), /adresse publique/);
  adresses = ["169.254.169.254"];
  await assert.rejects(resoudreAdresse("example.com"), /adresse publique/);
  adresses = ["8.8.8.8"];
  assert.equal(await resoudreAdresse("example.com"), "8.8.8.8");
});

test("le proxy limite les destinations, les redirections et le contenu retourné", async (t) => {
  const appels = [];
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const requeteHttps = (url, options, callback) => {
    const requete = new EventEmitter();
    requete.setTimeout = () => {};
    requete.destroy = (erreur) => requete.emit("error", erreur);
    options.lookup(url.hostname, {}, (_erreur, adresse) => appels.push([url.href, adresse]));
    process.nextTick(() => {
      let corps = png;
      let status = 200;
      let headers = { "content-type": "text/html" };
      if (url.pathname === "/interne") {
        status = 302;
        headers = { location: "https://127.0.0.1/private" };
      } else if (url.pathname === "/redirect") {
        status = 302;
        headers = { location: "https://second.example/image" };
      } else if (url.pathname === "/html") {
        corps = Buffer.from("<script>alert(1)</script>");
        headers = { "content-type": "image/png" };
      } else if (url.pathname === "/large") {
        corps = Buffer.alloc(5 * 1024 * 1024 + 1);
      }
      const reponse = Readable.from([corps]);
      reponse.statusCode = status;
      reponse.headers = headers;
      callback(reponse);
    });
    return requete;
  };
  const app = express();
  app.use("/api/image", creerRouteurImage({
    resoudre: async (nom) => nom === "second.example" ? "8.8.4.4" : "8.8.8.8",
    requeteHttps
  }));
  const serveur = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => new Promise((resolve, reject) => serveur.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${serveur.address().port}/api/image?url=`;
  const charger = (url) => fetch(base + encodeURIComponent(url));

  assert.equal((await charger("https://127.0.0.1/secret")).status, 404);
  assert.equal((await charger("https://public.example/interne")).status, 404);
  assert.equal((await charger("https://public.example/html")).status, 404);
  assert.equal((await charger("https://public.example/large")).status, 404);
  const image = await charger("https://public.example/redirect");
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.equal(image.headers.get("x-content-type-options"), "nosniff");
  assert.match(image.headers.get("content-security-policy"), /sandbox/);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.deepEqual(appels.slice(-2), [
    ["https://public.example/redirect", "8.8.8.8"],
    ["https://second.example/image", "8.8.4.4"]
  ]);
});
