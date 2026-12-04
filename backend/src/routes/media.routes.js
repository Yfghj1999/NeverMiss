import express from 'express';
import { searchMedia } from '../services/tmdb.service.js';
import { validate } from '../middlewares/validate.js';
import { searchSchema } from '../schemas/media.schemas.js';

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

export default mediaRouter;
