import fs from 'node:fs';

/**
 * Appelle onChange quand le fichier est créé ou touché (date de modification qui change).
 * Sert au redémarrage après un déploiement : deploy.sh touche le fichier, le site s'arrête,
 * alwaysdata le relance à la requête suivante (comme après une période d'inactivité).
 * fs.watchFile vérifie la date à intervalle régulier : le serveur SSH et le serveur web
 * sont deux machines qui partagent le même disque réseau, où fs.watch (notification
 * immédiate) ne voit pas les changements faits depuis l'autre machine.
 * @param file chemin du fichier surveillé (il peut ne pas exister encore)
 * @param onChange appelé à chaque changement
 * @param intervalMs intervalle entre deux vérifications
 * @returns {() => void} arrête la surveillance
 */
export function watchRestartFile(file, onChange, intervalMs = 5000) {
    const listener = (current, previous) => {
        // fichier absent : mtimeMs vaut 0 (supprimé → pas de redémarrage)
        if (current.mtimeMs !== 0 && current.mtimeMs !== previous.mtimeMs) onChange();
    };
    fs.watchFile(file, { interval: intervalMs }, listener);
    return () => fs.unwatchFile(file, listener);
}
