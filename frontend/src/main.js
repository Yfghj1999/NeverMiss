import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
// Archivo, largeur variable (titres étroits) : seuls les caractères latins sont téléchargés
import '@fontsource-variable/archivo/wdth.css'
import './assets/main.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
