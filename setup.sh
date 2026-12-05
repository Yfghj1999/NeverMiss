#!/usr/bin/env bash
# Installation complète de NeverMiss en local.
# Usage (depuis la racine du dépôt ; Git Bash sous Windows) : bash setup.sh
# Relançable sans risque : les .env existants sont conservés, le seed ne crée pas de doublons.
set -euo pipefail          # la moindre erreur arrête le script
cd "$(dirname "$0")"       # toujours exécuté depuis la racine du dépôt

echo "==> Vérification de Node.js"
if ! command -v node >/dev/null; then
  echo "Node.js n'est pas installé (version 22.18+ ou 24 requise) : https://nodejs.org"
  exit 1
fi
# database.js importe directement un fichier .ts : il faut Node 22.18 minimum
if ! node -e "
  const [major, minor] = process.versions.node.split('.').map(Number);
  process.exit(major > 22 || (major === 22 && minor >= 18) ? 0 : 1);
"; then
  echo "Node $(node -v) détecté : il faut la version 22.18+ ou 24."
  echo "Sur Mac : brew install node  (ou https://nodejs.org)"
  exit 1
fi
echo "    Node $(node -v)"

echo "==> Variables d'environnement"
if [ ! -f .env ]; then
  cp .env.example .env
  # Secrets JWT : deux valeurs aléatoires différentes, écrites directement dans .env
  # (avec Node plutôt que sed -i, dont la syntaxe diffère entre Mac et Linux)
  node -e "
    const fs = require('fs'), crypto = require('crypto');
    let content = fs.readFileSync('.env', 'utf8');
    for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
      content = content.replace(new RegExp('^' + key + '=\$', 'm'),
        key + '=' + crypto.randomBytes(32).toString('hex'));
    }
    fs.writeFileSync('.env', content);
  "
  echo "    .env créé, secrets JWT générés"
else
  echo "    .env déjà présent : conservé"
fi
if [ ! -f backend/database/.env ]; then
  cp backend/database/.env.example backend/database/.env
  echo "    backend/database/.env créé"
else
  echo "    backend/database/.env déjà présent : conservé"
fi

echo "==> Base de données + compte de démo"
(cd backend/database && npm ci && npx prisma generate && npx prisma migrate deploy && npm run seed)

echo "==> API"
(cd backend && npm ci && npm run docs:build)

echo "==> Frontend"
(cd frontend && npm ci)

echo
echo "Installation terminée."
if grep -q '^API_READ_ACCESS_TOKEN=$' .env; then
  echo "⚠️  Il reste à renseigner API_READ_ACCESS_TOKEN dans .env :"
  echo "    https://www.themoviedb.org/settings/api (la recherche ne marchera pas sans)"
fi
echo "Lancer l'API      : cd backend && npm run dev"
echo "Lancer le front   : cd frontend && npm run dev   → http://localhost:5173"
echo "Compte de démo    : alice@example.org / Passw0rd!"
