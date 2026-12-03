import express from "express"
import {createFavorite, deleteFavoriteById, getFavoritesByUserId, updateFavorite} from './database/database.js'
import { validate, favoriteSchema, favoriteIdSchema } from './validation.js'

const meRouter = express.Router();
const MAX_COMMENT = 280; // même limite que le front (FavoriteModal.vue)

meRouter.get('/favorites', async(req, res) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    try {
        const favorites = await getFavoritesByUserId(userId);
        return res.json(favorites);
    } catch (err) {
        console.error(err);
        return res.status(500).json({error: 'Erreur lors de la récupération des favoris'});
    }
});

meRouter.post('/favorites', validate({ body: favoriteSchema }), async(req, res) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    const { tmdbId, type, rating, comment, title, poster } = req.body;

    try {
        const favorite = await createFavorite(userId, tmdbId, type, rating, comment, title, poster);
        return res.status(201).json(favorite);
    } catch (err) {
        // P2002 indique que la contrainte unique userId/tmdbId/type a détecté un doublon.
        if (err.code === 'P2002') {
            return res.status(409).json({error: 'Cette œuvre est déjà dans vos favoris'});
        }

        console.error(err);
        return res.status(500).json({error: 'Erreur lors de l\'ajout du favori'});
    }
})

meRouter.delete('/favorites/:id', validate({ params: favoriteIdSchema }), async(req, res) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    const { id } = req.params;
    // if (!Number.isInteger(id) || id <= 0) {
    //     return res.status(404).json({error: 'Favori non trouvé'});
    // }

    try {
        const result = await deleteFavoriteById(userId, id);
        if (result.count > 0) {
            return res.status(204).send();
        } else {
            return res.status(404).json({error: 'Favori non trouvé'});
        }
    } catch (err) {
        console.error(err);
        return res.status(500).json({error: 'Erreur lors de la suppression du favori'});
    }
});
meRouter.patch('/favorites/:id', async (req, res) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(404).json({error: 'Favori non trouvé'});
    }

    // PATCH = modification partielle : on ne garde que les champs envoyés
    const { rating, comment } = req.body ?? {};
    const data = {};
    if (rating !== undefined) {
        if (!Number.isInteger(rating) || rating < 0 || rating > 5) {
            return res.status(400).json({error: 'rating doit être un entier entre 0 et 5'});
        }
        data.rating = rating;
    }
    if (comment !== undefined) {
        if (typeof comment !== 'string' || comment.length > MAX_COMMENT) {
            return res.status(400).json({error: `comment doit faire au plus ${MAX_COMMENT} caractères`});
        }
        data.comment = comment.trim();
    }
    if (Object.keys(data).length === 0) {
        return res.status(400).json({error: 'rien à modifier : envoyer rating et/ou comment'});
    }

    try {
        const favorite = await updateFavorite(userId, id, data);
        if (!favorite) {
            return res.status(404).json({error: 'Favori non trouvé'});
        }
        return res.json(favorite);
    } catch (err) {
        console.error(err);
        return res.status(500).json({error: 'Erreur lors de la modification du favori'});
    }
});

export default meRouter;