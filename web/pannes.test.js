const test = require("node:test");
const assert = require("node:assert/strict");

test("récupère les incidents actifs, les actualités et signale les sources indisponibles", async (t) => {
  const originalFetch = global.fetch;
  const originalError = console.error;
  const originalWarn = console.warn;
  const calls = [];
  const warnings = [];
  const dateCert = new Date(Math.floor((Date.now() - 60000) / 1000) * 1000);
  const dateAvecFuseau = (date, offset, fuseau) =>
    new Date(date.getTime() + offset * 60 * 60 * 1000).toUTCString().replace("GMT", fuseau);
  t.after(() => {
    global.fetch = originalFetch;
    console.error = originalError;
    console.warn = originalWarn;
  });
  console.error = () => {};
  console.warn = (message) => warnings.push(message);
  global.fetch = async (url) => {
    calls.push(url);
    if (url.includes("githubstatus")) return { ok: false, status: 503 };
    if (url.includes("aws.amazon.com")) {
      return {
        ok: true,
        text: async () => `<?xml version="1.0"?><rss version="2.0"><channel>
          <title>AWS</title>
          <item><title>Service disruption</title><link>https://status.aws.amazon.com/incident</link><pubDate>${new Date().toUTCString()}</pubDate></item>
          <item><title>Ancien</title><link>https://status.aws.amazon.com/old</link><pubDate>Mon, 01 Jan 2001 00:00:00 GMT</pubDate></item>
        </channel></rss>`
      };
    }
    if (url.includes("cisa.gov")) {
      return {
        ok: true,
        text: async () => `<?xml version="1.0"?><rss version="2.0"><channel>
          <title>CISA</title>
          <item><title>Faille critique</title><link>https://www.cisa.gov/advisory</link><pubDate>${new Date().toUTCString()}</pubDate></item>
        </channel></rss>`
      };
    }
    if (url.includes("cert.europa.eu")) {
      return {
        ok: true,
        text: async () => `<?xml version="1.0"?><rss version="2.0"><channel>
          <title>CERT-EU</title>
          <item><title>Avis CET</title><link>https://cert.europa.eu/publications/cet/</link><guid>security-advisories-1</guid><pubDate>${dateAvecFuseau(dateCert, 1, "CET")}</pubDate></item>
          <item><title>Avis CEST</title><link>https://cert.europa.eu/publications/cest/</link><guid>security-advisories-2</guid><pubDate>${dateAvecFuseau(dateCert, 2, "CEST")}</pubDate></item>
          <item><title>Ancien avis</title><pubDate>Wed, 18 Nov 2020 18:30:42 CET</pubDate></item>
          <item><title>Sans date</title></item>
          <item><title>Date invalide</title><pubDate>invalide</pubDate></item>
        </channel></rss>`
      };
    }

    let data = { incidents: [] };
    if (url.includes("cloudflarestatus")) {
      data = { incidents: [
        { id: "a", name: "Réseau", status: "identified", impact: "major", updated_at: "2026-01-01", shortlink: "https://evil.example/incident" },
        { id: "b", name: "Résolu", status: "resolved", impact: "major" },
        { id: "c", name: "Maintenance", status: "in_progress", impact: "maintenance" },
        { id: "g", name: "Mineur", status: "investigating", impact: "minor" }
      ] };
    } else if (url.includes("status.openai.com")) {
      data = { incidents: [{ id: "d", name: "API", status: "investigating", impact: "critical" }] };
    } else if (url.includes("status.cloud.google.com")) {
      data = [
        { id: "e", begin: "2026-01-01", external_desc: "Cloud incident", status_impact: "SERVICE_OUTAGE", uri: "/incidents/e" },
        { id: "h", begin: "2026-01-01", external_desc: "Dégradation", status_impact: "SERVICE_DISRUPTION" },
        { id: "f", begin: "2026-01-01", end: "2026-01-02", external_desc: "Terminé", status_impact: "SERVICE_OUTAGE" }
      ];
    } else if (url.includes("appsstatus")) {
      data = [];
    } else if (url.includes("slack-status")) {
      data = { active_incidents: [
        { title: "Slack incident", status: "active", type: "incident" },
        { title: "Maintenance", status: "active", type: "maintenance" }
      ] };
    }
    return { ok: true, json: async () => data };
  };

  const { chargerPannes } = require("./pannes");
  const [result, concurrent] = await Promise.all([chargerPannes(), chargerPannes()]);
  assert.equal(result, concurrent);
  assert.equal(calls.length, 26);
  assert.equal((await chargerPannes()), result);
  assert.equal(calls.length, 26);
  assert.deepEqual(result.incidents.map((item) => item.titre).sort(),
    ["API", "Cloud incident", "Réseau"].sort());
  assert.equal(result.incidents.find((item) => item.titre === "Réseau").lien, "https://www.cloudflarestatus.com");
  assert.equal(result.incidents.find((item) => item.titre === "Cloud incident").lien, "https://status.cloud.google.com/incidents/e");
  assert.deepEqual(result.actualites.map((item) => item.titre), ["Service disruption"]);
  assert.deepEqual(result.veille.map((item) => item.titre).sort(), ["Avis CET", "Avis CEST", "Faille critique"].sort());
  for (const fuseau of ["CET", "CEST"]) {
    const avis = result.veille.find((item) => item.titre === `Avis ${fuseau}`);
    assert.equal(avis.source, "CERT-EU");
    assert.equal(avis.date, dateCert.toISOString());
    assert.equal(avis.lien, `https://cert.europa.eu/publications/${fuseau.toLowerCase()}/`);
  }
  assert.deepEqual(warnings, ["[Pannes] 2 date(s) RSS invalide(s) pour CERT-EU"]);
  assert.equal(result.sources.find((source) => source.nom === "CISA").mode, "veille");
  assert.equal(result.actualites[0].lien, "https://status.aws.amazon.com/incident");
  assert.equal(result.sources.find((source) => source.nom === "GitHub").disponible, false);
  assert.equal(result.sources.find((source) => source.nom === "AWS").mode, "actualites");
});
