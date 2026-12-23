import express from 'express';
import * as db from '../../database/database.js';
import { validate } from '../middlewares/validate.js';
import { settingsSchema, unsubscribeSchema } from '../schemas/mail.schemas.js';

// Champ de la base coupé par chaque type de mail
const FIELD = { alerts: 'alertsEnabled', recap: 'recapEnabled' };

// « alice@example.org » → « a***@example.org » : la page confirme le compte sans tout afficher
const maskEmail = (email) => email.replace(/^(.)[^@]*/, '$1***');

// ---- Désinscription : publique, le jeton secret du lien suffit (aucune connexion) ----
// POST seulement : un antivirus de messagerie qui ouvre le lien (GET) ne désinscrit personne.
export const unsubscribeRouter = express.Router();

unsubscribeRouter.post('/', validate({ query: unsubscribeSchema }), async (req, res, next) => {
    try {
        const { token, type } = req.query;
        const user = await db.getUserByUnsubscribeToken(token);
        if (!user) return res.status(404).json({ error: 'Lien de désinscription inconnu' });
        await db.updateSettings(user.id, { [FIELD[type]]: false });
        return res.json({ type, email: maskEmail(user.email) });
    } catch (err) {
        return next(err);
    }
});

// GET : une messagerie sans désinscription en un clic peut ouvrir l'adresse de l'en-tête
// List-Unsubscribe dans le navigateur. On n'y change rien : direction la page de confirmation.
unsubscribeRouter.get('/', (req, res) => {
    const params = new URLSearchParams({ token: String(req.query.token ?? ''), type: String(req.query.type ?? '') });
    return res.redirect(302, `/desinscription?${params}`);
});

// ---- Réglages du compte connecté (monté derrière authenticate dans app.js) ----
export const settingsRouter = express.Router();

settingsRouter.use((req, res, next) => {
    if (!Number.isInteger(req.user?.id)) return res.status(401).json({ error: 'Authentification requise' });
    next();
});

settingsRouter.get('/', async (req, res, next) => {
    try {
        return res.json(await db.getSettings(req.user.id));
    } catch (err) {
        return next(err);
    }
});

settingsRouter.patch('/', validate({ body: settingsSchema }), async (req, res, next) => {
    try {
        return res.json(await db.updateSettings(req.user.id, req.body));
    } catch (err) {
        return next(err);
    }
});
