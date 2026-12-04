import express from "express"
import * as favoritesService from '../services/favorites.service.js'
import { validate } from '../middlewares/validate.js'
import { favoriteSchema, favoriteIdSchema, favoriteUpdateSchema } from '../schemas/favorite.schemas.js'

const meRouter = express.Router();

meRouter.get('/favorites', async (req, res, next) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    try {
        const favorites = await favoritesService.getFavorites(userId);
        return res.json(favorites);
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

meRouter.post('/favorites', validate({ body: favoriteSchema }), async (req, res, next) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    try {
        // null = doublon (même utilisateur, même tmdbId, même type)
        const favorite = await favoritesService.addFavorite(userId, req.body);
        if (!favorite) {
            return res.status(409).json({error: 'Cette œuvre est déjà dans vos favoris'});
        }
        return res.status(201).json(favorite);
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
})

meRouter.delete('/favorites/:id', validate({ params: favoriteIdSchema }), async (req, res, next) => {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({error: 'Authentification requise'});
    }

    const { id } = req.params;

    try {
        const deleted = await favoritesService.deleteFavorite(userId, id);
        if (deleted) {
            return res.status(204).send();
        } else {
            return res.status(404).json({error: 'Favori non trouvé'});
        }
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

meRouter.patch('/favorites/:id',
    validate({ params: favoriteIdSchema, body: favoriteUpdateSchema }),
    async (req, res, next) => {
        const userId = req.user?.id;
        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(401).json({error: 'Authentification requise'});
        }

        try {
            // req.body ne contient que les champs envoyés, déjà validés et nettoyés par Zod
            const favorite = await favoritesService.updateFavorite(userId, req.params.id, req.body);
            if (!favorite) {
                return res.status(404).json({error: 'Favori non trouvé'});
            }
            return res.json(favorite);
        } catch (err) {
            return next(err); // le middleware d'erreur centralisé journalise et répond
        }
    });

export default meRouter;