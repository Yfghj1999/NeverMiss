import express from 'express';
import * as entriesService from '../services/entries.service.js';
import { getWatching, getWaiting } from '../services/watching.service.js';
import { validate } from '../middlewares/validate.js';
import { entrySchema, entryIdSchema, entryUpdateSchema, entryListSchema } from '../schemas/entry.schemas.js';

// Routes /me/entries : les listes de l'utilisateur connecté (montées derrière authenticate dans app.js)
const meRouter = express.Router();

// Vérification de secours : authenticate doit avoir rempli req.user
function requireUser(req, res, next) {
    const userId = req.user?.id;
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({ error: 'Authentification requise' });
    }
    next();
}

meRouter.use(requireUser);

meRouter.get('/entries', validate({ query: entryListSchema }), async (req, res, next) => {
    try {
        return res.json(await entriesService.getEntries(req.user.id, req.query.status));
    } catch (err) {
        return next(err);
    }
});

// Onglet En cours : entrées « watching » avec l'état des sorties et la progression calculée
meRouter.get('/watching', async (req, res, next) => {
    try {
        return res.json(await getWatching(req.user.id));
    } catch (err) {
        return next(err);
    }
});

// Onglet À suivre : entrées « waiting » pas encore sorties (celles qui ont démarré passent en En cours)
meRouter.get('/waiting', async (req, res, next) => {
    try {
        return res.json(await getWaiting(req.user.id));
    } catch (err) {
        return next(err);
    }
});

meRouter.post('/entries', validate({ body: entrySchema }), async (req, res, next) => {
    try {
        const entry = await entriesService.addEntry(req.user.id, req.body);
        if (!entry) return res.status(409).json({ error: 'Cette œuvre est déjà dans vos listes' });
        return res.status(201).json(entry);
    } catch (err) {
        return next(err);
    }
});

meRouter.patch('/entries/:id', validate({ params: entryIdSchema, body: entryUpdateSchema }), async (req, res, next) => {
    try {
        // req.body ne contient que les champs envoyés, déjà validés et nettoyés par Zod
        const entry = await entriesService.updateEntry(req.user.id, req.params.id, req.body);
        if (!entry) return res.status(404).json({ error: 'Entrée non trouvée' });
        return res.json(entry);
    } catch (err) {
        return next(err);
    }
});

meRouter.delete('/entries/:id', validate({ params: entryIdSchema }), async (req, res, next) => {
    try {
        const deleted = await entriesService.deleteEntry(req.user.id, req.params.id);
        if (!deleted) return res.status(404).json({ error: 'Entrée non trouvée' });
        return res.status(204).send();
    } catch (err) {
        return next(err);
    }
});

export default meRouter;
