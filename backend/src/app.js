import './config.js'; // en premier : charge le .env avant le reste
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import authRouter from './routes/auth.routes.js';
import mediaRouter from './routes/media.routes.js';
import meRouter from './routes/entries.routes.js';
import { settingsRouter, unsubscribeRouter } from './routes/mail.routes.js';
import { authenticate } from './middlewares/authenticate.js';
import { notFound, errorHandler } from './middlewares/errorHandlers.js';

// Initialisation serveur
const app = express();
app.use(express.json());
// Sécurité
app.use(cors());
// Documentation de l'API : page HTML autonome générée depuis openapi.yaml (npm run docs:build).
// sendFile plutôt que express.static : static redirige /docs vers /docs/, ce qui casse
// en production derrière le préfixe /api (la redirection perdrait ce préfixe).
app.get('/docs', (req, res) => {
    res.sendFile(path.join(import.meta.dirname, '..', 'docs', 'index.html'));
});
// création des routes
app.use('/auth', authRouter);
app.use('/media', mediaRouter);
app.use('/unsubscribe', unsubscribeRouter);            // public : le jeton du lien suffit
app.use('/me/settings', authenticate, settingsRouter);
app.use('/me', authenticate, meRouter);
app.use(notFound); // doit être après toutes les routes
app.use(errorHandler); // doit être après toutes les routes et après notFound

// L'app est exportée sans écouter de port : les tests l'utilisent directement avec supertest.
// C'est server.js qui la lance.
export { app };
