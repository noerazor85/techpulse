const test = require("node:test");
const assert = require("node:assert/strict");
const { genererArticlesStatiques } = require("./server");

test("la génération échoue sans articles et indique les sources indisponibles", async (t) => {
  let disponible = false;
  t.mock.method(console, "log", () => {});
  t.mock.method(global, "fetch", async (url) => {
    if (!disponible || !url.includes("korben.info")) {
      return { ok: false, status: 503, statusText: "Unavailable" };
    }
    return {
      ok: true,
      text: async () => `<rss version="2.0"><channel><title>Test</title><item>
        <title>Article de test</title><link>https://korben.info/test</link>
        <pubDate>${new Date().toUTCString()}</pubDate>
      </item></channel></rss>`
    };
  });

  await assert.rejects(genererArticlesStatiques(), /Aucun article/);
  disponible = true;
  const resultat = await genererArticlesStatiques();
  assert.equal(resultat.articles.length, 1);
  assert.equal(resultat.articles[0].titre, "Article de test");
  assert.equal(resultat.sourcesIndisponibles.length, 35);
  assert.ok(Number.isFinite(Date.parse(resultat.actualiseLe)));
  disponible = false;
  await assert.rejects(genererArticlesStatiques(), /Aucun article/);
});
