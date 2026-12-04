import path from 'node:path';
import dotenv from 'dotenv';

// config des variables d'environnement : le .env est à la racine du dépôt
// (chemin calculé depuis ce fichier, et non depuis le dossier où l'on lance la commande)
dotenv.config({ path: path.join(import.meta.dirname, '..', '..', '.env') });

// config port d'écoute
export const PORT = process.env.PORT ?? 3000;

// Les secrets (JWT_SECRET, JWT_REFRESH_SECRET, API_READ_ACCESS_TOKEN) ne sont PAS recopiés ici :
// ils sont lus dans process.env au moment de l'usage, car les tests les remplacent avec vi.stubEnv.
