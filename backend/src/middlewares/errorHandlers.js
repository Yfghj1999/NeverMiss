// Route inconnue : réponse JSON au lieu de la page HTML "Cannot GET ..." d'Express.
export function notFound(req, res) {
    res.status(404).json({ error: `route introuvable : ${req.method} ${req.path}` });
}

// Middleware d'erreur centralisé.
// Express le reconnaît comme gestionnaire d'erreurs parce qu'il a 4 paramètres :
// il ne s'exécute que si une erreur a été signalée avec next(err), ou levée par un middleware.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
    // corps de requête illisible : erreur levée par express.json()
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'corps de requête : JSON invalide' });
    }
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'corps de requête trop volumineux' });
    }

    // tout le reste est une erreur inattendue : on la journalise ici, et nulle part ailleurs
    console.error(err);
    res.status(500).json({ error: 'erreur serveur' });
}