<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import DriverPanelView from './DriverPanelView.vue'
import TrackingView from './TrackingView.vue'
import DocumentsView from './DocumentsView.vue'
import { clearDeliverySession, deliveryAuthenticated, setDeliverySession, signIn } from './api'

const integrated = import.meta.env.MODE === 'integration'
const email = ref('')
const password = ref('')
const loggingIn = ref(false)
const loginError = ref('')

async function login() {
  loggingIn.value = true
  loginError.value = ''
  try {
    const session = await signIn(email.value.trim(), password.value)
    setDeliverySession(session)
  } catch (error) {
    loginError.value = error instanceof Error ? error.message : 'Não foi possível entrar.'
  } finally {
    password.value = ''
    loggingIn.value = false
  }
}

type Tab = 'driver' | 'tracking' | 'documents'
function tabFromLocation(): Tab {
  if (!integrated) return 'driver'
  if (window.location.hash === '#rastreamento') return 'tracking'
  if (window.location.hash === '#documentos') return 'documents'
  return 'driver'
}
const activeTab = ref<Tab>(tabFromLocation())
const hashes = { driver: '#motorista', tracking: '#rastreamento', documents: '#documentos' }
function selectTab(tab: Tab) {
  activeTab.value = tab
  if (integrated) window.location.hash = hashes[tab]
}
function syncTab() { activeTab.value = tabFromLocation() }
onMounted(() => { if (integrated) window.addEventListener('hashchange', syncTab) })
onUnmounted(() => window.removeEventListener('hashchange', syncTab))
</script>

<template>
  <div class="app-shell">
    <header class="top">
      <div class="brand"><span class="mark" aria-hidden="true"></span><div><strong>HexLog</strong><small>ENTREGAS E RASTREAMENTO</small></div></div>
      <div class="identity">
        <a v-if="integrated" class="link" href="/">Módulos</a>
        <button v-if="deliveryAuthenticated" class="link" type="button" @click="clearDeliverySession">Sair</button>
      </div>
    </header>

    <main>
      <nav class="module-nav" aria-label="Navegação">
        <button
          :class="{ active: activeTab === 'driver' }"
          :aria-pressed="activeTab === 'driver'"
          @click="selectTab('driver')"
        >
          Painel do Motorista
        </button>
        <button
          :class="{ active: activeTab === 'tracking' }"
          :aria-pressed="activeTab === 'tracking'"
          @click="selectTab('tracking')"
        >
          Rastreamento Público
        </button>
        <button
          :class="{ active: activeTab === 'documents' }"
          :aria-pressed="activeTab === 'documents'"
          @click="selectTab('documents')"
        >
          Documentos Simulados
        </button>
      </nav>

      <TrackingView v-if="activeTab === 'tracking'" />
      <section v-else-if="integrated && !deliveryAuthenticated" class="card login">
        <h1>Entrar</h1>
        <form @submit.prevent="login">
          <label for="email">E-mail</label>
          <input id="email" v-model="email" class="input" type="email" autocomplete="username" required />
          <label for="password">Senha</label>
          <input id="password" v-model="password" class="input" type="password" autocomplete="current-password" required />
          <p v-if="loginError" class="alert error" role="alert">{{ loginError }}</p>
          <button class="primary full" type="submit" :disabled="loggingIn">Entrar</button>
        </form>
      </section>
      <DriverPanelView v-else-if="activeTab === 'driver'" />
      <DocumentsView v-else />
    </main>
  </div>
</template>
