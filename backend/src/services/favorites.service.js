import * as db from '../../database/database.js';

// Gestion des favoris d'un utilisateur, sans req/res : la route choisit le code HTTP.
// Une erreur inattendue (base...) est levée et arrive au middleware d'erreur centralisé.

export async function getFavorites(userId) {
    return db.getFavoritesByUserId(userId);
}

// renvoie le favori créé, ou null si l'œuvre est déjà dans les favoris
export async function addFavorite(userId, {tmdbId, type, rating, comment, title, poster}) {
    try {
        return await db.createFavorite(userId, tmdbId, type, rating, comment, title, poster);
    } catch (err) {
        // P2002 indique que la contrainte unique userId/tmdbId/type a détecté un doublon.
        if (err.code === 'P2002') {
            return null;
        }
        throw err;
    }
}

// renvoie true si le favori existait et appartenait à l'utilisateur
export async function deleteFavorite(userId, favoriteId) {
    const result = await db.deleteFavoriteById(userId, favoriteId);
    return result.count > 0;
}

// renvoie le favori modifié, ou null s'il n'existe pas / n'appartient pas à l'utilisateur
export async function updateFavorite(userId, favoriteId, data) {
    return db.updateFavorite(userId, favoriteId, data);
}
