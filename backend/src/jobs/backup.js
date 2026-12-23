// Sauvegarde de la base : une copie datée par jour, les 7 plus récentes gardées.
// Lancé chaque nuit par une tâche planifiée alwaysdata, et par deploy.sh avant les migrations :
//   node backend/src/jobs/backup.js
import '../config.js'; // en premier : charge le .env (BACKUP_DIR)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backupTo } from '../../database/database.js';

export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(os.homedir(), 'data', 'backups');

// Seuls les fichiers nommés ainsi sont des sauvegardes : le ménage ne touche à rien d'autre.
const BACKUP_NAME = /^nevermiss-\d{4}-\d{2}-\d{2}\.db$/;

/**
 * Sauvegardes à supprimer pour n'en garder que `keep`.
 * Le nom contient la date au format AAAA-MM-JJ : l'ordre alphabétique est l'ordre chronologique.
 * @param fileNames contenu du dossier
 * @param keep nombre de sauvegardes gardées
 * @returns {string[]} les plus anciennes au-delà de `keep`
 */
export function backupsToDelete(fileNames, keep = 7) {
    const backups = fileNames.filter((name) => BACKUP_NAME.test(name)).sort();
    return backups.slice(0, Math.max(0, backups.length - keep));
}

/**
 * Écrit la sauvegarde du jour puis fait le ménage.
 * @param dir dossier des sauvegardes (créé s'il manque)
 * @param now date du jour (UTC)
 * @returns {Promise<string>} chemin de la sauvegarde écrite
 */
export async function runBackup(dir = BACKUP_DIR, now = new Date()) {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `nevermiss-${now.toISOString().slice(0, 10)}.db`);
    // deuxième sauvegarde du même jour (déploiement + nuit) : VACUUM INTO refuse d'écraser
    fs.rmSync(file, { force: true });
    await backupTo(file);
    for (const name of backupsToDelete(fs.readdirSync(dir))) {
        fs.rmSync(path.join(dir, name));
    }
    return file;
}

// Lancé directement (pas importé par un test) : process.exit, sinon la connexion à la base
// garderait le processus en vie.
if (import.meta.main) {
    try {
        console.log(`Sauvegarde : ${await runBackup()}`);
        process.exit(0);
    } catch (error) {
        console.error('Sauvegarde impossible :', error);
        process.exit(1);
    }
}
