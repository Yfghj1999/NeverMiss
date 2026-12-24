// Vérification de nuit : lancée chaque nuit à 4 h par une tâche planifiée alwaysdata.
//   node backend/src/jobs/nightly.js
// Relançable sans risque : chaque événement a une clé unique, rien n'est fait deux fois.
import '../config.js'; // en premier : charge le .env
import { setTimeout as sleep } from 'node:timers/promises';
import * as db from '../../database/database.js';
import { runBackup } from './backup.js';
import { applyEvents, detectEvents, parisDay, refreshAll, snapshotOf } from '../services/surveillance.service.js';
import { getWaiting } from '../services/watching.service.js';
import { sendAlerts } from '../services/alerts.service.js';

const countWaiting = async () => (await db.getAllEntries()).filter((e) => e.status === 'waiting').length;

/**
 * Une nuit complète. Les paramètres servent aux tests (pas d'attente, pas de réseau).
 * @returns {Promise<{works: number, failed: number, events: number, promoted: number, mails: {sent: number, failed: number}}>}
 */
export async function runNightly({ now = new Date(), wait = sleep, backup = runBackup, refresh = refreshAll, alerts = sendAlerts } = {}) {
    await backup();
    // Lues AVANT les passages en En cours : une œuvre À suivre qui démarre aujourd'hui garde son jour J
    const entries = await db.getAllEntries();
    const followed = await db.getFollowedWorks();
    const { works, failed: failedFirst } = await refresh(followed, { wait });
    const snapshots = await db.getSnapshots();
    const events = await applyEvents(detectEvents({ entries, works, snapshots, now }));

    // Suites ajoutées cette nuit : rafraîchies au même rythme que le reste (et mises en cache)
    // avant les passages, sinon elles seraient toutes demandées à AniList d'un coup
    const key = (w) => `${w.source}:${w.sourceId}`;
    const before = new Set(followed.map(key));
    const followedNow = await db.getFollowedWorks();
    const newWorks = followedNow.filter((w) => !before.has(key(w)));
    const added = newWorks.length > 0 ? await refresh(newWorks, { wait }) : { works: new Map(), failed: 0 };
    for (const [workKey, work] of added.works) works.set(workKey, work);
    const failed = failedFirst + added.failed;

    // Photo prise seulement pour les œuvres rafraîchies : une panne ne doit pas effacer ce qu'on savait.
    // Celles que plus personne ne suit sont effacées (une vieille photo fausserait un retour).
    for (const work of works.values()) await db.saveSnapshot(work.source, work.id, snapshotOf(work));
    await db.deleteSnapshotsExcept(followedNow.map(key));

    // Passages À suivre → En cours (film : → À voir) pour tout le monde (même règle qu'à l'ouverture des listes)
    const waitingBefore = await countWaiting();
    for (const userId of await db.getUserIdsWithEntries('waiting')) await getWaiting(userId);
    const promoted = waitingBefore - (await countWaiting());

    // En dernier : les listes ont fini de bouger. Un mail raté ne fait pas échouer la nuit,
    // ses événements restent en attente et repartent la nuit suivante.
    const mails = await alerts({ now });

    return { works: works.size + failed, failed, events, promoted, mails };
}

// Lancé directement : journal dans les logs de la tâche alwaysdata, puis process.exit
// (sinon la connexion à la base garderait le processus en vie).
if (import.meta.main) {
    const start = Date.now();
    console.log(`Nuit du ${parisDay(new Date())} : début`);
    try {
        const s = await runNightly();
        const seconds = Math.round((Date.now() - start) / 1000);
        console.log(`Nuit : ${s.works} œuvres, ${s.failed} en panne, ${s.events} événements, ${s.promoted} sortis d'À suivre (vers En cours ou À voir), ${s.mails.sent} mails envoyés, ${s.mails.failed} en échec (${seconds} s)`);
        process.exit(0);
    } catch (error) {
        console.error('Nuit interrompue :', error);
        process.exit(1);
    }
}
