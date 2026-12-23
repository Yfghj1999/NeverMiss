import path from 'node:path';
import express from 'express';

/**
 * Site de production : une seule app Node sert tout (pas de Nginx sur alwaysdata).
 * L'ordre compte :
 *  1. /api/* va à l'API, qui répond toujours elle-même (y compris sa 404 JSON via notFound) :
 *     une adresse d'API inconnue ne doit jamais renvoyer la page du front ;
 *  2. les fichiers construits du front (index.html, assets/...) ;
 *  3. toute autre adresse GET renvoie index.html : c'est le routeur Vue qui affiche la bonne page
 *     (ex. /a-suivre ouvert directement ou rechargé).
 * @param api l'app Express de l'API (app.js), montée telle quelle sous /api
 * @param distDir dossier du front construit (frontend/dist)
 * @returns {express.Express}
 */
export function buildSite(api, distDir) {
    const site = express();
    site.use('/api', api);
    site.use(express.static(distDir));
    site.get('*', (req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
    });
    return site;
}
