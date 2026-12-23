import path from 'node:path';
import dotenv from 'dotenv';

// config des variables d'environnement : le .env est à la racine du dépôt
// (chemin calculé depuis ce fichier, et non depuis le dossier où l'on lance la commande)
dotenv.config({ path: path.join(import.meta.dirname, '..', '..', '.env') });

// config port d'écoute
export const PORT = process.env.PORT ?? 3000;
// adresse d'écoute : fournie par alwaysdata en production, toutes les interfaces sinon (undefined)
export const HOST = process.env.HOST;

// front construit (npm run build dans frontend/), servi par le site de production
export const DIST_DIR = path.join(import.meta.dirname, '..', '..', 'frontend', 'dist');

// touché par deploy.sh : le site de production s'arrête, alwaysdata le relance (restart.js)
export const RESTART_FILE = path.join(import.meta.dirname, '..', '..', '.restart');

// Les secrets (JWT_SECRET, JWT_REFRESH_SECRET, API_READ_ACCESS_TOKEN) ne sont PAS recopiés ici :
// ils sont lus dans process.env au moment de l'usage, car les tests les remplacent avec vi.stubEnv.
