<script setup>
// Page ouverte depuis le lien « Couper ces alertes » / « Ne plus recevoir le récap » d'un mail.
// Il faut cliquer pour confirmer : un antivirus de messagerie qui ouvre le lien ne désinscrit personne.
import { ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const token = String(route.query.token ?? '')
const type = route.query.type === 'recap' ? 'recap' : route.query.type === 'alerts' ? 'alerts' : null
const WHAT = { alerts: 'les alertes', recap: 'le récap du lundi' }

// 'ask' (question) → 'done' (coupé) ; 'invalid' : lien incomplet ou inconnu
const state = ref(token && type ? 'ask' : 'invalid')
const pending = ref(false)
const error = ref('')
const email = ref('')

async function confirm() {
  pending.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ token, type })
    const res = await fetch(`/api/unsubscribe?${params}`, { method: 'POST' })
    if (res.status === 404 || res.status === 400) {
      state.value = 'invalid'
      return
    }
    if (!res.ok) throw new Error(`Erreur ${res.status}`)
    email.value = (await res.json()).email
    state.value = 'done'
  } catch (e) {
    error.value = e.message
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="card box">
    <template v-if="state === 'ask'">
      <h1>Ne plus recevoir {{ WHAT[type] }} ?</h1>
      <p>Tes listes ne changent pas, seuls ces mails s'arrêtent.</p>
      <button :disabled="pending" @click="confirm">{{ pending ? '…' : 'Ne plus recevoir' }}</button>
      <p v-if="error" class="error">{{ error }}</p>
    </template>

    <template v-else-if="state === 'done'">
      <h1>C'est fait.</h1>
      <p>{{ email }} ne recevra plus {{ WHAT[type] }}. Tu peux tout réactiver dans les
        <RouterLink to="/reglages">Réglages</RouterLink>.</p>
    </template>

    <template v-else>
      <h1>Ce lien n'est plus valable.</h1>
      <p>Tu peux choisir tes mails dans les <RouterLink to="/reglages">Réglages</RouterLink>.</p>
    </template>
  </section>
</template>

<style scoped>
.box {
  max-width: 440px;
  margin: clamp(1.5rem, 8vh, 4rem) auto 0;
  padding: 1.75rem 1.5rem;
}

.box h1 {
  margin: 0 0 0.6rem;
  font-size: 1.35rem;
}

.box p {
  margin: 0 0 1.1rem;
  color: var(--text-muted);
}

.box p:last-child {
  margin-bottom: 0;
}

.box a {
  color: var(--accent-soft);
}
</style>
