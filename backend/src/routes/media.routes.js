import express from 'express';
import { searchAll } from '../services/search.service.js';
import { getWork } from '../services/works.service.js';
import { getEpisodeSummary } from '../services/episodes.service.js';
import { computeCatchUp } from '../services/catchup.service.js';
import { validate } from '../middlewares/validate.js';
import { searchSchema, workParamsSchema, episodeParamsSchema, episodeQuerySchema } from '../schemas/media.schemas.js';

const mediaRouter = express.Router();

mediaRouter.get('/search', validate({ query: searchSchema }), async (req, res, next) => {
    try {
        const {success, msg, media} = await searchAll(req.query.q);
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
        // catchUp calculé à chaque appel : « déjà sorti » dépend de la date du jour, pas du cache
        if (result.success) return res.json({ ...result.work, catchUp: computeCatchUp(result.work) });
        const status = result.reason === 'not_found' ? 404 : 502;
        return res.status(status).json({ error: result.msg });
    } catch (err) {
        return next(err);
    }
});

// Résumé d'un épisode (onglet En cours : « résumé du dernier épisode vu »)
mediaRouter.get('/:source/:id/episodes/:number', validate({ params: episodeParamsSchema, query: episodeQuerySchema }), async (req, res, next) => {
    try {
        const { source, id, number } = req.params;
        const { season } = req.query;
        if (source === 'tmdb' && !season) return res.status(400).json({ error: 'season : saison requise pour une série' });
        const result = await getEpisodeSummary(source, id, source === 'tmdb' ? season : null, number);
        if (!result.success) return res.status(502).json({ error: result.msg });
        return res.json(result.summary);
    } catch (err) {
        return next(err);
    }
});

export default mediaRouter;
