// Libellés partagés par les pages et les composants (En cours, À suivre, cartes, modale)

export const TYPE_LABELS = { movie: 'Film', tv: 'Série', anime: 'Anime' }

// « ép. 4 » pour un anime, « S2 ép. 4 » pour une série
export function episodeLabel(season, number) {
  return season ? `S${season} ép. ${number}` : `ép. ${number}`
}

// AniList donne l'heure exacte ; TMDB seulement le jour (lu à minuit UTC : l'heure serait fausse)
export function formatDate(airsAt, withTime) {
  const options = { weekday: 'long', day: 'numeric', month: 'short' }
  if (withTime) Object.assign(options, { hour: '2-digit', minute: '2-digit' })
  return new Intl.DateTimeFormat('fr-FR', options).format(new Date(airsAt))
}

// « ép. 11 · jeudi 11 déc. 15:00 » ou « ép. 1 · pas encore daté » ; '' si aucun épisode annoncé
export function nextEpisodeLabel(entry, work) {
  const next = work?.nextEpisode?.value
  if (!next) return ''
  const when = next.airsAt ? formatDate(next.airsAt, entry.source === 'anilist') : 'pas encore daté'
  return `${episodeLabel(next.season, next.number)} · ${when}`
}

// Film À suivre : « au cinéma en France le jeudi 18 févr. » ; la date TMDB n'a pas d'heure
export function frenchReleaseLabel(work) {
  if (!work?.frReleaseDate) return 'En France : pas encore de date'
  const date = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return `au cinéma en France le ${date.format(new Date(work.frReleaseDate))}`
}

// Indice de confiance du prochain épisode (spec §5) : affiché seulement s'il y a un doute
const CONFIDENCE_LABELS = {
  unconfirmed: 'à confirmer',
  conflict: 'les sources ne sont pas d’accord',
}

export function confidenceLabel(work) {
  if (!work?.nextEpisode?.value) return ''
  return CONFIDENCE_LABELS[work.nextEpisode.confidence] ?? ''
}
