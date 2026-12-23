<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter() // pour rediriger après connexion
const route = useRoute() // page actuelle

// formulaire affiché : 'login' (connexion) ou 'register' (inscription)
const mode = ref('login')
const pending = ref(false) // requête en cours : on bloque le bouton

const email = ref('')
const password = ref('')
const error = ref('')

const registerEmail = ref('')
const registerPassword = ref('')
const registerError = ref('')

function switchMode() {
  mode.value = mode.value === 'login' ? 'register' : 'login'
  error.value = ''
  registerError.value = ''
}

async function login() {
  error.value = ''
  if (!email.value || !password.value) {
    error.value = 'Email et mot de passe obligatoires'
    return
  }
  pending.value = true
  try {
    await auth.login(email.value, password.value)
    router.push(route.query.redirect || '/search')
  } catch (e) {
    error.value = e.message
  } finally {
    pending.value = false
  }
}

async function register() {
  registerError.value = ''
  if (!registerEmail.value || !registerPassword.value) {
    registerError.value = 'Email et mot de passe obligatoires'
    return
  }
  if (registerPassword.value.length < 8) {
    registerError.value = 'Le mot de passe doit faire au moins 8 caractères'
    return
  }
  pending.value = true
  try {
    await auth.register(registerEmail.value, registerPassword.value)
    await auth.login(registerEmail.value, registerPassword.value)
    router.push(route.query.redirect || '/search')
  } catch (e) {
    registerError.value = e.message
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="card auth">
    <!-- ---- Connexion ---- -->
    <template v-if="mode === 'login'">
      <h1>Connexion</h1>
      <form class="stack" @submit.prevent="login">
        <input
          v-model="email"
          type="email"
          placeholder="Email"
          aria-label="Email"
          autocomplete="email"
        />
        <input
          v-model="password"
          type="password"
          placeholder="Mot de passe"
          aria-label="Mot de passe"
          autocomplete="current-password"
        />
        <button type="submit" :disabled="pending">
          {{ pending ? 'Connexion…' : 'Se connecter' }}
        </button>
      </form>
      <p v-if="error" class="error">{{ error }}</p>
      <p class="switch">
        Pas encore de compte ?
        <button type="button" class="link-like switch-link" @click="switchMode">Créer un compte</button>
      </p>
    </template>

    <!-- ---- Inscription ---- -->
    <template v-else>
      <h1>Inscription</h1>
      <form class="stack" @submit.prevent="register">
        <input
          v-model="registerEmail"
          type="email"
          placeholder="Email"
          aria-label="Email"
          autocomplete="email"
        />
        <input
          v-model="registerPassword"
          type="password"
          placeholder="Mot de passe (8 caractères min.)"
          aria-label="Mot de passe"
          autocomplete="new-password"
        />
        <button type="submit" :disabled="pending">
          {{ pending ? 'Création…' : "S'inscrire" }}
        </button>
      </form>
      <p v-if="registerError" class="error">{{ registerError }}</p>
      <p class="switch">
        Déjà un compte ?
        <button type="button" class="link-like switch-link" @click="switchMode">Se connecter</button>
      </p>
    </template>
  </section>
</template>

<style scoped>
/* Carte centrée */
.auth {
  max-width: 400px;
  margin: clamp(1.5rem, 8vh, 4rem) auto 0;
  padding: 1.75rem 1.5rem;
}

.auth h1 {
  margin: 0 0 1.25rem;
  font-size: 1.5rem;
}

/* Champs et bouton empilés */
.stack {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.stack input {
  background: var(--bg);         /* sinon même couleur que la carte : champ peu visible */
  min-height: 46px;
}

.stack button {
  min-height: 46px;
  margin-top: 0.4rem;
}

.switch {
  margin: 1.25rem 0 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.switch-link {
  padding: 0;
  color: var(--accent-soft);
}
</style>
