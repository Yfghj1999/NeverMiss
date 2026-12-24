<script setup>
// Page « Réglages » : quels mails je reçois (chaque interrupteur s'enregistre au clic), et la
// déconnexion (sortie de la barre du haut : la place y manquait sur téléphone).
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const settings = ref(null)        // { alertsEnabled, recapEnabled } ; null = pas encore chargé
const error = ref('')
const saved = ref('')             // réglage qui vient d'être enregistré (« ✓ Enregistré » 2 s)
const pending = ref('')           // réglage en cours d'enregistrement : son interrupteur attend la réponse

const OPTIONS = [
  { key: 'alertsEnabled', title: 'Alertes', text: 'Un mail le matin quand il se passe quelque chose : suite annoncée, date fixée, sortie dans la semaine ou le jour même.' },
  { key: 'recapEnabled', title: 'Récap du lundi', text: 'Chaque lundi à 8 h : les épisodes de ta semaine, le résumé du dernier vu, les nouveautés.' },
]

async function logout() {
  await auth.signOut()
  router.push('/')
}

function sessionExpired() {
  auth.logout()
  router.push({ name: 'auth', query: { redirect: '/reglages' } })
}

onMounted(async () => {
  try {
    const res = await auth.authFetch('/api/me/settings')
    if (res.status === 401) return sessionExpired()
    if (!res.ok) throw new Error(`Erreur ${res.status}`)
    settings.value = await res.json()
  } catch (e) {
    error.value = e.message
  }
})

async function toggle(key) {
  // un double clic rapide enverrait deux demandes qui peuvent revenir dans le désordre
  if (pending.value === key) return
  pending.value = key
  const value = !settings.value[key]
  settings.value[key] = value      // l'interrupteur bouge tout de suite…
  error.value = ''
  try {
    const res = await auth.authFetch('/api/me/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: value }),
    })
    if (res.status === 401) return sessionExpired()
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      throw new Error(data?.error ?? `Erreur ${res.status}`)
    }
    settings.value = await res.json()
    saved.value = key
    setTimeout(() => { if (saved.value === key) saved.value = '' }, 2000)
  } catch (e) {
    settings.value[key] = !value   // …et revient si l'enregistrement a échoué
    error.value = e.message
  } finally {
    pending.value = ''
  }
}
</script>

<template>
  <h1>Réglages</h1>
  <p class="intro">Les mails que NeverMiss t'envoie.</p>

  <p v-if="error" class="error">{{ error }}</p>
  <p v-if="!settings && !error" class="info">Chargement…</p>

  <ul v-if="settings" class="options">
    <li v-for="option in OPTIONS" :key="option.key" class="card option">
      <div class="text">
        <h2>{{ option.title }}</h2>
        <p>{{ option.text }}</p>
      </div>
      <div class="control">
        <!-- un vrai bouton : lu « activé / désactivé » par les lecteurs d'écran (role switch) -->
        <button
          type="button"
          role="switch"
          :aria-checked="settings[option.key]"
          :aria-label="option.title"
          :class="['switch', { on: settings[option.key] }]"
          :aria-busy="pending === option.key"
          @click="toggle(option.key)"
        >
          <span class="knob" />
        </button>
        <span class="saved" :class="{ visible: saved === option.key }">✓ Enregistré</span>
      </div>
    </li>
  </ul>

  <h2 class="account-title">Compte</h2>
  <button type="button" class="btn-ghost" @click="logout">Se déconnecter</button>
</template>

<style scoped>
.account-title {
  margin: 2rem 0 0.75rem;
  font-size: 1.05rem;
}

.intro {
  margin: -0.5rem 0 1.25rem;
  color: var(--text-muted);
}

.options {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  max-width: 640px;
}

.option {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.9rem 1rem;
}

.text {
  flex: 1;
  min-width: 0;
}

.text h2 {
  margin: 0 0 0.2rem;
  font-size: 1rem;
}

.text p {
  margin: 0;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.control {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  flex-shrink: 0;
}

/* Interrupteur : une piste, une pastille qui glisse à droite quand c'est activé */
.switch {
  position: relative;
  width: 52px;
  min-height: 0;
  height: 30px;
  padding: 0;
  border-radius: 999px;
  background: var(--border-strong);
  transition: background-color 0.15s;
}

.switch:hover {
  background: var(--text-faint);
}

.switch.on {
  background: var(--accent);
}

.knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--text);
  transition: transform 0.15s;
}

.switch.on .knob {
  transform: translateX(22px);
  background: var(--accent-ink);
}

.saved {
  font-size: 0.72rem;
  color: var(--ok);
  opacity: 0;                    /* garde sa place : rien ne saute quand il apparaît */
  transition: opacity 0.2s;
}

.saved.visible {
  opacity: 1;
}
</style>
