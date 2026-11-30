const fs = require("node:fs");
const path = require("node:path");
const { genererArticlesStatiques } = require("./server");

async function generer() {
  const donnees = await genererArticlesStatiques();
  const destination = path.join(__dirname, "dist");
  fs.mkdirSync(destination, { recursive: true });
  for (const nom of ["index.html", "design.css", "app.js"]) {
    fs.copyFileSync(path.join(__dirname, "public", nom), path.join(destination, nom));
  }
  fs.writeFileSync(path.join(destination, "articles.json"), JSON.stringify(donnees));
  if (donnees.sourcesIndisponibles.length) {
    console.warn(`Sources indisponibles : ${donnees.sourcesIndisponibles.join(", ")}`);
  }
}

generer().catch((erreur) => {
  console.error("Génération statique impossible :", erreur.message);
  process.exitCode = 1;
});
