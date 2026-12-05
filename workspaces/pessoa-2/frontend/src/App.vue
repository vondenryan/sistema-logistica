<script setup lang="ts">
import { computed, ref } from 'vue'
import { currentRole, isDevMode, session, clearSession, saveSession } from './devActor'
import { useRoute, useRouter } from 'vue-router'
import { api } from './api'
import { roleLabel } from '../../../ui/roles'
import { canManagePartners } from './partners/partnerPolicy'

const canManageFleet = computed(() =>
  canManagePartners(currentRole.value),
)

const integrated = import.meta.env.MODE === 'integration'
const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const signingIn = ref(false)
const loginError = ref('')

async function signIn() {
  signingIn.value = true
  loginError.value = ''
  try {
    const result = await api.signIn(email.value.trim(), password.value)
    saveSession(result)
    if (route.meta.requiresFleetAccess && !canManageFleet.value) await router.replace({ name: 'stores' })
  } catch (error) {
    loginError.value = error instanceof Error ? error.message : 'Não foi possível entrar.'
  } finally {
    password.value = ''
    signingIn.value = false
  }
}
</script>

<template>
  <div class="app-shell">
    <header class="top">
      <div class="brand"><span class="mark" aria-hidden="true"></span><div><strong>HexLog</strong><small>PARCEIROS E FROTA</small></div></div>
      <div class="identity">
        <a v-if="integrated" class="link" href="/">Módulos</a>
        <template v-if="session.actor">
          <span>{{ roleLabel(session.actor.role) }}</span>
          <button class="link" type="button" @click="clearSession">Sair</button>
        </template>
      </div>
    </header>
    <main>
      <nav v-if="isDevMode || session.actor" class="module-nav" aria-label="Navegação principal">
        <RouterLink to="/stores">Lojas</RouterLink>
        <RouterLink to="/origins">Origens</RouterLink>
        <RouterLink to="/suppliers">Fornecedores</RouterLink>
        <template v-if="canManageFleet">
          <RouterLink to="/carriers">Transportadoras</RouterLink>
          <RouterLink to="/drivers">Motoristas</RouterLink>
          <RouterLink to="/vehicles">Veículos</RouterLink>
          <RouterLink to="/fleet/assignments">Atribuição de frota</RouterLink>
        </template>

      </nav>
      <RouterView v-if="isDevMode || session.actor" />
      <section v-else class="card login">
        <div class="eyebrow">BEM-VINDO AO HEXLOG</div>
        <h1>Entrar</h1>
        <form @submit.prevent="signIn">
          <label for="login-email">E-mail</label>
          <input id="login-email" v-model="email" type="email" autocomplete="username" required />
          <label for="login-password">Senha</label>
          <input id="login-password" v-model="password" type="password" autocomplete="current-password" required />
          <p v-if="loginError" class="alert error" role="alert">{{ loginError }}</p>
          <button class="primary full" type="submit" :disabled="signingIn">Entrar</button>
        </form>
      </section>
    </main>
  </div>
</template>
