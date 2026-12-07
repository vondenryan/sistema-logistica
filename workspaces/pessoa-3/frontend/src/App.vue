<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import DriverPanelView from './DriverPanelView.vue'
import TrackingView from './TrackingView.vue'
import DocumentsView from './DocumentsView.vue'
import { clearDeliverySession, deliveryAuthenticated, deliveryRole, setDeliverySession, signIn } from './api'
import { roleLabel } from '../../../ui/roles'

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
// Abas internas conforme o perfil: o painel é só do motorista; documentos, de quem
// administra pedidos (o motorista não tem acesso). Sem perfil conhecido, mostra as duas.
const tabs = computed<Tab[]>(() => {
  const role = deliveryRole.value
  if (role === 'DRIVER') return ['driver', 'tracking']
  if (role === 'ADMIN' || role === 'OPERATOR' || role === 'STORE') return ['documents', 'tracking']
  return ['driver', 'documents', 'tracking']
})
const tabLabels: Record<Tab, string> = { driver: 'Painel do Motorista', documents: 'Documentos', tracking: 'Rastreamento' }
watch([tabs, deliveryAuthenticated], () => {
  if (deliveryAuthenticated.value && !tabs.value.includes(activeTab.value)) selectTab(tabs.value[0])
}, { immediate: true })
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
        <template v-if="deliveryAuthenticated">
          <span v-if="deliveryRole">{{ roleLabel(deliveryRole) }}</span>
          <button class="link" type="button" @click="clearDeliverySession">Sair</button>
        </template>
      </div>
    </header>

    <main>
      <nav v-if="!integrated || deliveryAuthenticated" class="module-nav" aria-label="Navegação">
        <button
          v-for="tab in tabs"
          :key="tab"
          :class="{ active: activeTab === tab }"
          :aria-pressed="activeTab === tab"
          @click="selectTab(tab)"
        >
          {{ tabLabels[tab] }}
        </button>
      </nav>

      <template v-if="activeTab === 'tracking'">
        <TrackingView />
        <p v-if="integrated && !deliveryAuthenticated" class="staff-link">
          Faz parte da equipe? <button class="link" type="button" @click="selectTab('driver')">Entrar</button>
        </p>
      </template>
      <section v-else-if="integrated && !deliveryAuthenticated" class="card login">
        <div class="eyebrow">BEM-VINDO AO HEXLOG</div>
        <h1>Entrar</h1>
        <form @submit.prevent="login">
          <label for="email">E-mail</label>
          <input id="email" v-model="email" class="input" type="email" autocomplete="username" required />
          <label for="password">Senha</label>
          <input id="password" v-model="password" class="input" type="password" autocomplete="current-password" required />
          <p v-if="loginError" class="alert error" role="alert">{{ loginError }}</p>
          <button class="primary full" type="submit" :disabled="loggingIn">Entrar</button>
        </form>
        <p class="staff-link">Quer acompanhar uma entrega? <button class="link" type="button" @click="selectTab('tracking')">Rastrear pedido</button></p>
      </section>
      <DriverPanelView v-else-if="activeTab === 'driver'" />
      <DocumentsView v-else />
    </main>
  </div>
</template>
