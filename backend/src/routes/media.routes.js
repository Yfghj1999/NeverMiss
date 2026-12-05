import express from 'express';
import { searchMedia } from '../services/tmdb.service.js';
import { getWork } from '../services/works.service.js';
import { validate } from '../middlewares/validate.js';
import { searchSchema, workParamsSchema } from '../schemas/media.schemas.js';

const mediaRouter = express.Router();

mediaRouter.get('/search', validate({ query: searchSchema }), async (req, res, next) => {
    try {
        const {success, msg, media} = await searchMedia(req.query.q);
        if (!success) return res.status(502).json({error: msg});
        res.json(media);
    } catch (err) {
        return next(err); // le middleware d'erreur centralisé journalise et répond
    }
});

// Fiche d'une série vérifiée sur deux sources, avec un indice de confiance par info.
// Déclarée après /search : sinon « search » serait pris pour une source.
mediaRouter.get('/:source/:id', validate({ params: workParamsSchema }), async (req, res, next) => {
    try {
        const { source, id } = req.params;
        const result = await getWork(source, id);
        if (result.success) return res.json(result.work);
        const status = result.reason === 'not_found' ? 404 : 502;
        return res.status(status).json({ error: result.msg });
    } catch (err) {
        return next(err);
    }
});

export default mediaRouter;
