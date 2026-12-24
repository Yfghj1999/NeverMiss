// Jour à Paris d'une date : les sorties et les alertes se comptent à l'heure française.
const parisFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }); // en-CA → AAAA-MM-JJ

/**
 * @param date Date ou chaîne ISO
 * @returns {string} 'AAAA-MM-JJ'
 */
export function parisDay(date) {
    return parisFormat.format(new Date(date));
}
