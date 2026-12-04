import express from "express"
import {createFavorite, deleteFavoriteById, getFavoritesByUserId, updateFavorite} from './database/database.js'
import { validate, favoriteSchema, favoriteIdSchema, favoriteUpdateSchema } from './validation.js'

const meRouter = express.Router();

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

meRouter.patch('/favorites/:id',
    validate({ params: favoriteIdSchema, body: favoriteUpdateSchema }),
    async (req, res) => {
        const userId = req.user?.id;
        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(401).json({error: 'Authentification requise'});
        }

        try {
            // req.body ne contient que les champs envoyés, déjà validés et nettoyés par Zod
            const favorite = await updateFavorite(userId, req.params.id, req.body);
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