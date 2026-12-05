import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  createFavorite,
  createUser,
  deleteFavoriteById,
  getFavoritesByUserId,
  login,
  replaceAnimeMappings,
  getAnimeMapping,
  getAnilistIdsForTmdb,
  getAnimeMappingsUpdatedAt,
  getCachedWork,
  saveCachedWork,
} from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

describe('Base de données', () => {
  beforeEach(async () => {
    await testDatabase.favorite.deleteMany()
    await testDatabase.user.deleteMany()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('crée un utilisateur avec un mot de passe hashé', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')
    const user = await testDatabase.user.findUnique({ where: { id: userId } })

    expect(userId).toBeGreaterThan(0)
    expect(user.passwordHash).not.toBe('MotDePasse123!')
    await expect(login('alice@example.org', 'MotDePasse123!')).resolves.toMatchObject({
      success: true,
    })
  })

  it('refuse de créer un second utilisateur avec la même adresse', async () => {
    await createUser('alice@example.org', 'MotDePasse123!')

    await expect(createUser('alice@example.org', 'AutreMotDePasse123!')).resolves.toBe(false)
  })

  it('accepte les bons identifiants de connexion', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')

    await expect(login('alice@example.org', 'MotDePasse123!')).resolves.toEqual({
      success: true,
      msg: 'Connexion réussie',
      userId,
    })
  })

  it('refuse un mauvais mot de passe ou une adresse inconnue', async () => {
    await createUser('alice@example.org', 'MotDePasse123!')

    await expect(login('alice@example.org', 'incorrect')).resolves.toMatchObject({
      success: false,
    })
    await expect(login('inconnu@example.org', 'MotDePasse123!')).resolves.toMatchObject({
      success: false,
    })
  })

  it('crée un favori et ne retourne que ceux de son utilisateur', async () => {
    const aliceId = await createUser('alice@example.org', 'MotDePasse123!')
    const bobId = await createUser('bob@example.org', 'MotDePasse123!')

    const favorite = await createFavorite(
      aliceId,
      550,
      'movie',
      5,
      'Excellent film',
      'Fight Club',
      'https://example.org/fight-club.jpg',
    )
    await createFavorite(bobId, 550, 'movie', 4, '', 'Fight Club', null)

    await expect(getFavoritesByUserId(aliceId)).resolves.toEqual([favorite])
  })

  it('empêche les doublons pour un utilisateur et une œuvre', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')
    const favorite = [
      userId,
      550,
      'movie',
      5,
      '',
      'Fight Club',
      null,
    ]
    await createFavorite(...favorite)

    await expect(createFavorite(...favorite)).rejects.toMatchObject({ code: 'P2002' })
  })

  it('supprime uniquement un favori appartenant à l’utilisateur indiqué', async () => {
    const aliceId = await createUser('alice@example.org', 'MotDePasse123!')
    const bobId = await createUser('bob@example.org', 'MotDePasse123!')
    const favorite = await createFavorite(aliceId, 550, 'movie', 0, '', 'Fight Club', null)

    await expect(deleteFavoriteById(bobId, favorite.id)).resolves.toEqual({ count: 0 })
    await expect(deleteFavoriteById(aliceId, favorite.id)).resolves.toEqual({ count: 1 })
  })
})

describe('Correspondances anime et cache des fiches', () => {
  beforeEach(async () => {
    await testDatabase.animeMapping.deleteMany()
    await testDatabase.workCache.deleteMany()
  })

  it('remplace toute la table de correspondance', async () => {
    await replaceAnimeMappings([
      { anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 },
      { anilistId: 2, tmdbId: 20, tmdbSeason: 1, tmdbEpisodeOffset: 0 },
    ])
    await replaceAnimeMappings([
      { anilistId: 3, tmdbId: 30, tmdbSeason: 1, tmdbEpisodeOffset: 48 },
    ])

    await expect(getAnimeMapping(1)).resolves.toBeNull()
    await expect(getAnimeMapping(3)).resolves.toMatchObject({ tmdbId: 30, tmdbEpisodeOffset: 48 })
  })

  it('retrouve les saisons AniList d’une série TMDB', async () => {
    await replaceAnimeMappings([
      { anilistId: 154587, tmdbId: 209867, tmdbSeason: 1, tmdbEpisodeOffset: 0 },
      { anilistId: 209939, tmdbId: 209867, tmdbSeason: 1, tmdbEpisodeOffset: 38 },
      { anilistId: 20, tmdbId: 46260, tmdbSeason: null, tmdbEpisodeOffset: 0 },
    ])

    const ids = await getAnilistIdsForTmdb(209867)

    expect(ids.sort()).toEqual([154587, 209939])
  })

  it('date de mise à jour nulle si la table est vide', async () => {
    await expect(getAnimeMappingsUpdatedAt()).resolves.toBeNull()
  })

  it('date de mise à jour renseignée après un remplacement', async () => {
    await replaceAnimeMappings([{ anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 }])

    await expect(getAnimeMappingsUpdatedAt()).resolves.toBeInstanceOf(Date)
  })

  it('sauvegarde puis relit une fiche en cache', async () => {
    await saveCachedWork('anilist', 20, { title: 'Naruto' })
    await saveCachedWork('anilist', 20, { title: 'Naruto (maj)' })

    const cached = await getCachedWork('anilist', 20)

    expect(cached.data).toEqual({ title: 'Naruto (maj)' })
    expect(cached.fetchedAt).toBeInstanceOf(Date)
    await expect(getCachedWork('tmdb', 20)).resolves.toBeNull()
  })
})
