#!/usr/bin/env bash
# Met en ligne la version de main poussée sur GitHub (https://nevermiss.emaigne.fr).
# Usage (depuis la racine du dépôt, Git Bash sous Windows) : bash deploy.sh
# Prérequis : accès SSH par clé au compte alwaysdata, et sur le serveur le fichier
# ~/.nevermiss-deploy (ALWAYSDATA_API_KEY, ALWAYSDATA_SITE_ID), qui sert au redémarrage.
set -euo pipefail          # la moindre erreur arrête le script
cd "$(dirname "$0")"

SERVER=artisan-tech@ssh-artisan-tech.alwaysdata.net

# Le serveur récupère origin/main : si main local en diffère, on déploierait autre chose
# que ce qu'on croit (commits pas encore poussés, ou retard sur GitHub).
echo "==> Vérification : main local = origin/main"
git fetch --quiet origin
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  echo "main local et origin/main diffèrent : pousse (git push) avant de déployer."
  exit 1
fi

# Tout ce qui suit s'exécute sur le serveur ('EOF' entre apostrophes : rien n'est
# remplacé sur le PC, les variables sont lues là-bas).
ssh "$SERVER" 'bash -s' <<'EOF'
set -euo pipefail
cd ~/nevermiss

echo "==> Récupération du code"
git pull --ff-only

echo "==> Dépendances de l'API et page de documentation"
# avec les devDependencies : Redocly construit la page /api/docs (backend/docs/index.html, non versionnée)
(cd backend && npm ci --include=dev && npm run docs:build)

echo "==> Base de données : dépendances et client Prisma"
# --include=dev : la CLI Prisma (comme Vite côté front) est une devDependency
(cd backend/database && npm ci --include=dev && npx --no-install prisma generate)

echo "==> Sauvegarde de la base avant migration"
node backend/src/jobs/backup.js

echo "==> Migrations"
(cd backend/database && npx --no-install prisma migrate deploy)

echo "==> Construction du front"
(cd frontend && npm ci --include=dev && npm run build)

echo "==> Redémarrage du site"
source ~/.nevermiss-deploy
curl -fsS -X POST --basic --user "$ALWAYSDATA_API_KEY account=artisan-tech:" \
  "https://api.alwaysdata.com/v1/site/$ALWAYSDATA_SITE_ID/restart/" > /dev/null

echo "==> Déployé"
EOF
