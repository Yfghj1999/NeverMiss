import path from 'node:path'
import dotenv from 'dotenv'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from './generated/prisma/client.ts'
import bcrypt from 'bcrypt'
import crypto from 'node:crypto'

dotenv.config({ path: path.join(import.meta.dirname, '.env') })

//region Client BDD

// PATH vers la base de données SQLite
const databaseUrl = process.env.DATABASE_URL
// Initialisation de l'adaptateur SQLite pour Prisma avec l'URL de la base de données
const dbPath = path.resolve(import.meta.dirname, databaseUrl.replace('file:', ''))
const adapter = new PrismaBetterSqlite3({ url: dbPath })
// Client Prisma pour interagir avec la base de données
const prisma = new PrismaClient({ adapter })

//endregion

//region Fonctions BDD

/**
 * Crée un nouvel utilisateur en base
 * @param email
 * @param password
 * @returns {Promise<*>}
 */
export async function createUser(email, password) {
    const userExists = await prisma.user.findUnique({ where: { email } });
    if (userExists) {
        return false;
    }
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
        data: {
            email,
            passwordHash,
            // jeton secret du lien de désinscription des mails (aucune connexion demandée)
            unsubscribeToken: crypto.randomBytes(24).toString('hex'),
        },
    });
    return user.id;
}

/**
 * Vérifie les informations de connexion d'un utilisateur
 * @param email
 * @param password
 * @returns {Promise<{success: boolean, msg: string}>} success: true si la connexion est réussie, false sinon. msg contient un message d'erreur ou de succès.
 */
export async function login(email, password) {
    const user = await prisma.user.findUnique({ where: { email } });

    if(!user)
        return {
            success: false,
            msg: 'email ou mot de passe incorrect',
        };

    const isMatch = await comparePassword(password, user.passwordHash);

    if (!isMatch) {
        return {
            success: false,
            msg: 'email ou mot de passe incorrect',
        }
    }

    return {
        success: true,
        msg: 'Connexion réussie',
        userId: user.id,
    }
}

/**
 * Enregistre le refresh token courant d'un utilisateur (écrase l'ancien).
 * Passer null pour le supprimer (ex : logout).
 * @param userId
 * @param refreshToken
 * @returns {Promise<*>}
 */
export async function saveRefreshToken(userId, refreshToken) {
    return prisma.user.update({
        where: { id: userId },
        data: { refreshToken },
    });
}

/**
 * Récupère le refresh token courant d'un utilisateur
 * @param userId
 * @returns {Promise<string|null>} le token stocké, ou null si aucun / utilisateur inexistant
 */
export async function getRefreshToken(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    return user?.refreshToken ?? null;
}

/**
 * Ajoute une œuvre dans une liste de l'utilisateur
 * @param userId
 * @param data { source, sourceId, type, title, poster, status, rating, comment, progressSeason, progressEpisode }
 * @returns {Promise<*>} l'entrée créée (erreur P2002 si l'œuvre est déjà dans ses listes)
 */
export async function createEntry(userId, data) {
    return prisma.entry.create({ data: { userId, ...data } });
}

/**
 * Entrées d'un utilisateur, les plus récemment modifiées d'abord
 * @param userId
 * @param status facultatif : 'watching' | 'waiting' | 'watched' | 'wishlist'
 * @returns {Promise<*>}
 */
export async function getEntriesByUserId(userId, status) {
    return prisma.entry.findMany({
        where: { userId, ...(status && { status }) },
        orderBy: { updatedAt: 'desc' },
    });
}

/**
 * Supprime une entrée de l'utilisateur (rien si elle appartient à un autre)
 * @param userId
 * @param entryId
 * @returns {PrismaPromise<BatchPayload>} count = 0 si rien n'a été supprimé
 */
export async function deleteEntryById(userId, entryId) {
    return prisma.entry.deleteMany({ where: { id: entryId, userId } });
}

/**
 * Modifie une entrée de l'utilisateur (statut, progression, note, commentaire)
 * @param userId
 * @param entryId
 * @param data champs à modifier
 * @returns {Promise<*|null>} l'entrée à jour, ou null si elle n'existe pas / appartient à un autre
 */
export async function updateEntry(userId, entryId, data) {
    const result = await prisma.entry.updateMany({ where: { id: entryId, userId }, data });
    if (result.count === 0) return null;
    return prisma.entry.findUnique({ where: { id: entryId } });
}

//endregion

//region Correspondances et cache

/**
 * Remplace toute la table de correspondance AniList ↔ TMDB (dans une transaction :
 * en cas d'erreur, l'ancienne table est conservée)
 * @param rows [{ anilistId, tmdbId, tmdbSeason, tmdbEpisodeOffset }]
 * @returns {Promise<void>}
 */
export async function replaceAnimeMappings(rows) {
    await prisma.$transaction([
        prisma.animeMapping.deleteMany(),
        prisma.animeMapping.createMany({ data: rows }),
    ]);
}

/**
 * Correspondance TMDB d'un anime AniList
 * @param anilistId
 * @returns {Promise<*|null>} la ligne, ou null si l'anime n'est pas dans la liste
 */
export async function getAnimeMapping(anilistId) {
    return prisma.animeMapping.findUnique({ where: { anilistId } });
}

/**
 * Œuvres AniList (une par saison) reliées à une série TMDB
 * @param tmdbId
 * @returns {Promise<number[]>}
 */
export async function getAnilistIdsForTmdb(tmdbId) {
    const rows = await prisma.animeMapping.findMany({ where: { tmdbId }, select: { anilistId: true } });
    return rows.map((row) => row.anilistId);
}

/**
 * Date de la dernière mise à jour de la table de correspondance
 * @returns {Promise<Date|null>} null si la table est vide
 */
export async function getAnimeMappingsUpdatedAt() {
    const result = await prisma.animeMapping.aggregate({ _max: { updatedAt: true } });
    return result._max.updatedAt;
}

/**
 * Fiche œuvre en cache
 * @param source 'anilist' | 'tmdb'
 * @param sourceId
 * @returns {Promise<{data: object, fetchedAt: Date}|null>}
 */
export async function getCachedWork(source, sourceId) {
    const row = await prisma.workCache.findUnique({ where: { source_sourceId: { source, sourceId } } });
    if (!row) return null;
    return { data: JSON.parse(row.data), fetchedAt: row.fetchedAt };
}

/**
 * Enregistre (ou remplace) une fiche œuvre en cache, datée de maintenant
 * @param source
 * @param sourceId
 * @param data
 * @returns {Promise<void>}
 */
export async function saveCachedWork(source, sourceId, data) {
    const fields = { data: JSON.stringify(data), fetchedAt: new Date() };
    await prisma.workCache.upsert({
        where: { source_sourceId: { source, sourceId } },
        create: { source, sourceId, ...fields },
        update: fields,
    });
}

//endregion

//region Vérification de nuit

/**
 * Œuvres à vérifier la nuit, sans doublon : séries et anime des listes sauf À voir, films À suivre
 * seulement (ce qui est dans À voir est déjà sorti : rien à surveiller). Un film est rangé sous 'tmdb-movie'
 * (même règle que workSource dans works.service.js) : TMDB numérote films et séries séparément.
 * @returns {Promise<{source: string, sourceId: number, type: string}[]>}
 */
export async function getFollowedWorks() {
    const rows = await prisma.entry.findMany({
        where: { OR: [{ type: { not: 'movie' }, status: { not: 'wishlist' } }, { type: 'movie', status: 'waiting' }] },
        distinct: ['source', 'sourceId', 'type'],
        select: { source: true, sourceId: true, type: true },
    });
    return rows.map((row) => (row.type === 'movie' ? { ...row, source: 'tmdb-movie' } : row));
}

/**
 * Toutes les entrées de tous les utilisateurs
 * @returns {Promise<*[]>}
 */
export async function getAllEntries() {
    return prisma.entry.findMany();
}

/**
 * Utilisateurs qui ont au moins une entrée dans une liste
 * @param status 'watching' | 'waiting' | 'watched' | 'wishlist'
 * @returns {Promise<number[]>}
 */
export async function getUserIdsWithEntries(status) {
    const rows = await prisma.entry.findMany({ where: { status }, distinct: ['userId'], select: { userId: true } });
    return rows.map((row) => row.userId);
}

/**
 * Photos des œuvres prises la nuit précédente
 * @returns {Promise<Map<string, {seasons: number[], nextAirsAt: string|null}>>} clé 'source:sourceId'
 */
export async function getSnapshots() {
    const rows = await prisma.workSnapshot.findMany();
    return new Map(rows.map((row) => [
        `${row.source}:${row.sourceId}`,
        { seasons: JSON.parse(row.seasons), nextAirsAt: row.nextAirsAt },
    ]));
}

/**
 * Enregistre (ou remplace) la photo d'une œuvre, datée de maintenant
 * @param source
 * @param sourceId
 * @param snapshot { seasons: number[], nextAirsAt: string|null }
 * @returns {Promise<void>}
 */
export async function saveSnapshot(source, sourceId, { seasons, nextAirsAt }) {
    const fields = { seasons: JSON.stringify(seasons), nextAirsAt, takenAt: new Date() };
    await prisma.workSnapshot.upsert({
        where: { source_sourceId: { source, sourceId } },
        create: { source, sourceId, ...fields },
        update: fields,
    });
}

/**
 * Efface les photos des œuvres que plus personne ne suit : si quelqu'un les ajoute plus tard,
 * une vieille photo ferait passer toutes les saisons sorties entre-temps pour nouvelles.
 * @param keep clés 'source:sourceId' des œuvres encore suivies
 * @returns {Promise<void>}
 */
export async function deleteSnapshotsExcept(keep) {
    const kept = new Set(keep);
    const rows = await prisma.workSnapshot.findMany({ select: { source: true, sourceId: true } });
    for (const { source, sourceId } of rows) {
        if (!kept.has(`${source}:${sourceId}`)) {
            await prisma.workSnapshot.delete({ where: { source_sourceId: { source, sourceId } } });
        }
    }
}

/**
 * Enregistre un événement, sauf s'il l'est déjà (même utilisateur, type, œuvre et ref)
 * @param event { userId, type, source, sourceId, ref, data }
 * @returns {Promise<boolean>} true si créé, false s'il existait déjà
 */
export async function recordEvent({ userId, type, source, sourceId, ref = '', data }) {
    try {
        await prisma.event.create({ data: { userId, type, source, sourceId, ref, data: JSON.stringify(data) } });
        return true;
    } catch (err) {
        if (err.code === 'P2002') return false; // clé unique déjà prise : déjà enregistré
        throw err;
    }
}

/**
 * Événements pas encore envoyés par mail, avec leur utilisateur (adresse, réglages, jeton)
 * @returns {Promise<Array>} data déjà décodé (objet), du plus ancien au plus récent
 */
export async function getPendingEvents() {
    const events = await prisma.event.findMany({
        where: { sentAt: null },
        include: { user: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return events.map((event) => ({ ...event, data: JSON.parse(event.data) }));
}

/**
 * Réserve des événements pour un envoi : chacun n'est pris que s'il n'est pas déjà envoyé (ou réservé
 * par une autre nuit lancée en même temps). Une mise à jour par événement : SQLite la fait d'un bloc.
 * @returns {Promise<number[]>} les ids réservés par CET appel
 */
export async function claimEvents(ids, at) {
    const claimed = [];
    for (const id of ids) {
        const { count } = await prisma.event.updateMany({ where: { id, sentAt: null }, data: { sentAt: at } });
        if (count === 1) claimed.push(id);
    }
    return claimed;
}

/** Rend des événements réservés (mail raté) : ils repartiront la nuit suivante */
export async function releaseEvents(ids) {
    if (ids.length === 0) return;
    await prisma.event.updateMany({ where: { id: { in: ids } }, data: { sentAt: null } });
}

//endregion

//region Réglages des mails

const SETTINGS = { alertsEnabled: true, recapEnabled: true };

/** Compte d'un lien de désinscription, ou null si le jeton est inconnu */
export async function getUserByUnsubscribeToken(token) {
    return prisma.user.findUnique({ where: { unsubscribeToken: token } });
}

/** @returns {Promise<{alertsEnabled: boolean, recapEnabled: boolean}>} */
export async function getSettings(userId) {
    return prisma.user.findUnique({ where: { id: userId }, select: SETTINGS });
}

/** @param data { alertsEnabled?, recapEnabled? } @returns les réglages après modification */
export async function updateSettings(userId, data) {
    return prisma.user.update({ where: { id: userId }, data, select: SETTINGS });
}

/** Comptes qui reçoivent le récap du lundi */
export async function getUsersForRecap() {
    return prisma.user.findMany({ where: { recapEnabled: true }, orderBy: { id: 'asc' } });
}

/** Événements d'un compte depuis une date (envoyés ou non), data décodé */
export async function getRecentEvents(userId, since) {
    const events = await prisma.event.findMany({
        where: { userId, createdAt: { gte: since } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return events.map((event) => ({ ...event, data: JSON.parse(event.data) }));
}

//endregion

//region Sauvegarde

/**
 * Copie complète et cohérente de la base dans un fichier, même pendant que l'app l'utilise
 * (VACUUM INTO de SQLite). Le fichier ne doit pas exister : SQLite refuse de l'écraser.
 * @param file chemin absolu du fichier à créer
 * @returns {Promise<void>}
 */
export async function backupTo(file) {
    await prisma.$executeRaw`VACUUM INTO ${file}`;
}

//endregion

//region Fonction Bcrypt

/**
 * Hash un mot de passe avec bcrypt
 * @param password
 * @returns {Promise<string>} le hash du mot de passe
 */
async function hashPassword(password) {
    return bcrypt.hash(password, 10); // le salt est généré automatiquement et stocké dans le hash
}

/**
 * Compare un mot de passe avec son hash
 * @param password
 * @param passwordHash
 * @returns {Promise<boolean>} true si le mot de passe correspond au hash, false sinon
 */
async function comparePassword(password, passwordHash) {
    return bcrypt.compare(password, passwordHash);
}

//endregion