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
// nevermiss-AAAA-MM-JJ-HHMMSS.db (heure UTC) : la nuit et un déploiement le même jour
// donnent deux fichiers, la copie d'avant migration n'écrase jamais une autre.
const BACKUP_NAME = /^nevermiss-(\d{4}-\d{2}-\d{2})-\d{6}\.db$/;

/**
 * Sauvegardes à supprimer pour ne garder que les `keepDays` derniers jours
 * (toutes les sauvegardes d'un jour gardé restent).
 * Le nom commence par la date : l'ordre alphabétique est l'ordre chronologique.
 * @param fileNames contenu du dossier
 * @param keepDays nombre de jours gardés
 * @returns {string[]} les sauvegardes des jours plus anciens
 */
export function backupsToDelete(fileNames, keepDays = 7) {
    const backups = fileNames.filter((name) => BACKUP_NAME.test(name)).sort();
    const days = [...new Set(backups.map((name) => name.match(BACKUP_NAME)[1]))];
    const keptDays = new Set(days.slice(-keepDays));
    return backups.filter((name) => !keptDays.has(name.match(BACKUP_NAME)[1]));
}

/**
 * Écrit une sauvegarde datée puis fait le ménage.
 * @param dir dossier des sauvegardes (créé s'il manque)
 * @param now date de la sauvegarde (UTC)
 * @returns {Promise<string>} chemin de la sauvegarde écrite
 */
export async function runBackup(dir = BACKUP_DIR, now = new Date()) {
    fs.mkdirSync(dir, { recursive: true });
    const stamp = now.toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '');
    const file = path.join(dir, `nevermiss-${stamp}.db`);
    // copie dans un fichier temporaire puis renommage : une copie ratée (disque plein...)
    // ne laisse jamais un fichier à moitié écrit sous un nom de sauvegarde
    const tmp = `${file}.tmp`;
    fs.rmSync(tmp, { force: true }); // VACUUM INTO refuse un fichier existant
    try {
        await backupTo(tmp);
        fs.renameSync(tmp, file);
    } catch (error) {
        fs.rmSync(tmp, { force: true });
        throw error;
    }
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
