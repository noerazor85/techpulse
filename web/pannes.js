const Parser = require("rss-parser");

const sources = [
  { nom: "Cloudflare", site: "https://www.cloudflarestatus.com", type: "statuspage" },
  { nom: "GitHub", site: "https://www.githubstatus.com", type: "statuspage" },
  { nom: "Discord", site: "https://discordstatus.com", type: "statuspage" },
  { nom: "Atlassian", site: "https://status.atlassian.com", type: "statuspage" },
  { nom: "Vercel", site: "https://www.vercel-status.com", type: "statuspage" },
  { nom: "DigitalOcean", site: "https://status.digitalocean.com", type: "statuspage" },
  { nom: "Dropbox", site: "https://status.dropbox.com", type: "statuspage" },
  { nom: "Notion", site: "https://www.notion-status.com", type: "statuspage", url: "https://www.notion-status.com/api/v2/incidents.json" },
  { nom: "Twilio", site: "https://status.twilio.com", type: "statuspage", url: "https://status.twilio.com/api/v2/incidents.json" },
  { nom: "Zoom", site: "https://status.zoom.us", type: "statuspage", url: "https://status.zoom.us/api/v2/incidents.json" },
  { nom: "OpenAI", site: "https://status.openai.com", type: "statuspage", url: "https://status.openai.com/api/v2/incidents.json" },
  { nom: "Google Cloud", site: "https://status.cloud.google.com", type: "google", url: "https://status.cloud.google.com/incidents.json" },
  { nom: "Google Workspace", site: "https://www.google.com/appsstatus/dashboard", type: "google", url: "https://www.google.com/appsstatus/dashboard/incidents.json" },
  { nom: "Slack", site: "https://slack-status.com", type: "slack", url: "https://slack-status.com/api/v2.0.0/current" },
  { nom: "AWS", site: "https://health.aws.amazon.com/health/status", type: "rss", url: "https://status.aws.amazon.com/rss/all.rss" },
  { nom: "Cloudflare Blog", site: "https://blog.cloudflare.com", type: "rss", url: "https://blog.cloudflare.com/rss/" },
  { nom: "Microsoft Security", site: "https://www.microsoft.com/en-us/security/blog", type: "rss", url: "https://www.microsoft.com/en-us/security/blog/feed/" },
  { nom: "Google Cloud Release Notes", site: "https://cloud.google.com", type: "rss", url: "https://cloud.google.com/feeds/gcp-release-notes.xml" },
  { nom: "GitHub Blog", site: "https://github.blog", type: "rss", url: "https://github.blog/feed/" },
  { nom: "NCSC (Royaume-Uni)", site: "https://www.ncsc.gov.uk", type: "rss", url: "https://www.ncsc.gov.uk/api/1/services/v1/report-rss-feed.xml" },
  { nom: "CISA", site: "https://www.cisa.gov", type: "rss", categorie: "veille", url: "https://www.cisa.gov/cybersecurity-advisories/all.xml" },
  { nom: "CERT-EU", site: "https://cert.europa.eu", type: "rss", categorie: "veille", url: "https://cert.europa.eu/publications/security-advisories-rss" },
  { nom: "The Hacker News", site: "https://thehackernews.com", type: "rss", categorie: "veille", url: "https://feeds.feedburner.com/TheHackersNews" },
  { nom: "SecurityWeek", site: "https://www.securityweek.com", type: "rss", categorie: "veille", url: "https://www.securityweek.com/feed/" },
  { nom: "Dark Reading", site: "https://www.darkreading.com", type: "rss", categorie: "veille", url: "https://www.darkreading.com/rss.xml" },
  { nom: "CNIL", site: "https://www.cnil.fr", type: "rss", categorie: "veille", url: "https://www.cnil.fr/fr/rss.xml" }
];

const parser = new Parser();
const dureeCache = 2 * 60 * 1000;
const dureeActualites = 7 * 24 * 60 * 60 * 1000;
let cache = null;
let chargement = null;

function lienIncident(source, valeur) {
  try {
    const url = new URL(valeur, source.site);
    const domaines = [new URL(source.site).hostname];
    if (source.url) domaines.push(new URL(source.url).hostname);
    if (url.protocol === "https:" && domaines.includes(url.hostname)) {
      return url.href;
    }
  } catch (erreur) {
    console.warn(`[Pannes] Lien invalide pour ${source.nom} : ${erreur.message}`);
  }
  return source.site;
}

function incidentsStatuspage(source, data) {
  if (!Array.isArray(data?.incidents)) throw new Error("Liste d'incidents invalide");

  return data.incidents
    .filter((incident) => {
      if (!incident || typeof incident.id !== "string" ||
          typeof incident.status !== "string" || typeof incident.name !== "string") {
        throw new Error("Incident invalide");
      }
      return !["resolved", "postmortem", "completed", "scheduled"].includes(incident.status) &&
        incident.impact !== "maintenance" && ["major", "critical"].includes(incident.impact);
    })
    .map((incident) => ({
      source: source.nom,
      titre: incident.name,
      etat: incident.status,
      date: incident.updated_at || incident.created_at,
      debut: incident.created_at,
      lien: lienIncident(source, incident.shortlink || `/incidents/${encodeURIComponent(incident.id)}`)
    }));
}

function incidentsGoogle(source, data) {
  if (!Array.isArray(data)) throw new Error("Liste d'incidents invalide");

  return data.filter((incident) => {
    if (!incident || typeof incident.id !== "string" || typeof incident.begin !== "string") {
      throw new Error("Incident invalide");
    }
    return !incident.end && incident.status_impact === "SERVICE_OUTAGE";
  }).map((incident) => {
    if (typeof incident.external_desc !== "string" || !incident.external_desc.trim()) {
      throw new Error("Description d'incident invalide");
    }
    return {
      source: source.nom,
      titre: incident.external_desc,
      etat: incident.status_impact || "incident",
      date: incident.modified || incident.begin,
      debut: incident.begin,
      lien: lienIncident(source, incident.uri || source.site)
    };
  });
}

function incidentsSlack(source, data) {
  if (!Array.isArray(data?.active_incidents)) throw new Error("Liste d'incidents invalide");

  // Slack ne fournit pas de niveau d'impact : aucun incident n'est retenu comme majeur.
  return [];
}

async function chargerSource(source) {
  const url = source.url || `${source.site}/api/v2/incidents/unresolved.json`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      "User-Agent": "TechPulse/1.0",
      Accept: "application/json, application/rss+xml, application/xml, text/xml"
    }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  if (source.type === "rss") {
    const feed = await parser.parseString(await response.text());
    if (!Array.isArray(feed.items)) throw new Error("Flux RSS invalide");
    const limite = Date.now() - dureeActualites;
    const actualites = [];
    let datesInvalides = 0;
    for (const item of feed.items) {
      if (typeof item.title !== "string" || !item.title.trim()) {
        throw new Error("Titre RSS invalide");
      }
      const dateBrute = item.isoDate || item.pubDate;
      const dateNormalisee = typeof dateBrute === "string"
        ? dateBrute.replace(/\b(CEST|CET)\s*$/i, (_, fuseau) => fuseau.toUpperCase() === "CEST" ? "+0200" : "+0100")
        : dateBrute;
      const date = Date.parse(dateNormalisee);
      if (!Number.isFinite(date)) {
        datesInvalides++;
        continue;
      }
      if (date >= limite && date <= Date.now()) {
        actualites.push({
          source: source.nom,
          titre: item.title,
          date: new Date(date).toISOString(),
          lien: lienIncident(source, item.link || item.guid || source.site)
        });
      }
    }
    if (datesInvalides) {
      console.warn(`[Pannes] ${datesInvalides} date(s) RSS invalide(s) pour ${source.nom}`);
    }
    const estVeille = source.categorie === "veille";
    return {
      incidents: [],
      actualites: estVeille ? [] : actualites,
      veille: estVeille ? actualites : []
    };
  }

  const data = await response.json();
  const incidents = source.type === "google"
    ? incidentsGoogle(source, data)
    : source.type === "slack"
      ? incidentsSlack(source, data)
      : incidentsStatuspage(source, data);
  return { incidents, actualites: [], veille: [] };
}

function modeDe(source) {
  if (source.type !== "rss") return "incidents";
  return source.categorie === "veille" ? "veille" : "actualites";
}

async function actualiserPannes() {
  const resultats = await Promise.all(sources.map(async (source) => {
    const description = { nom: source.nom, site: source.site, mode: modeDe(source) };
    try {
      const resultat = await chargerSource(source);
      return { source: { ...description, disponible: true }, ...resultat };
    } catch (erreur) {
      console.error(`[Pannes] ${source.nom} : ${erreur.message}`);
      return { source: { ...description, disponible: false }, incidents: [], actualites: [], veille: [] };
    }
  }));

  const trier = (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
  return {
    actualiseLe: new Date().toISOString(),
    sources: resultats.map((resultat) => resultat.source),
    incidents: resultats.flatMap((resultat) => resultat.incidents).sort(trier),
    actualites: resultats.flatMap((resultat) => resultat.actualites).sort(trier),
    veille: resultats.flatMap((resultat) => resultat.veille).sort(trier)
  };
}

async function chargerPannes() {
  if (cache && Date.now() - cache.temps < dureeCache) return cache.donnees;
  if (!chargement) {
    chargement = actualiserPannes().then((donnees) => {
      cache = { temps: Date.now(), donnees };
      return donnees;
    }).finally(() => {
      chargement = null;
    });
  }
  return chargement;
}

module.exports = { chargerPannes };
