import * as db from '../../database/database.js';

// Listes de l'utilisateur (En cours, À suivre, Déjà vu), sans req/res : la route choisit le code HTTP.
// Une erreur inattendue (base...) est levée et arrive au middleware d'erreur centralisé.

export async function getEntries(userId, status) {
    return db.getEntriesByUserId(userId, status);
}

// renvoie l'entrée créée, ou null si l'œuvre est déjà dans les listes de l'utilisateur
export async function addEntry(userId, data) {
    try {
        return await db.createEntry(userId, data);
    } catch (err) {
        // P2002 : la contrainte unique userId/source/type/sourceId a détecté un doublon
        if (err.code === 'P2002') return null;
        throw err;
    }
}

// renvoie true si l'entrée existait et appartenait à l'utilisateur
export async function deleteEntry(userId, entryId) {
    const result = await db.deleteEntryById(userId, entryId);
    return result.count > 0;
}

// renvoie l'entrée modifiée, ou null si elle n'existe pas / appartient à un autre utilisateur
export async function updateEntry(userId, entryId, data) {
    return db.updateEntry(userId, entryId, data);
}
