<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ApiError,
  deliveriesApi,
  type DocumentReceipt,
  type DocumentType,
  type OrderOption
} from './api'

const orderId = ref('')
const documentType = ref<DocumentType>('CTE_SIMULATED')
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const receipt = ref<DocumentReceipt | null>(null)
const integrated = import.meta.env.MODE === 'integration'
// Pedidos confirmados para escolher na lista; sem a lista (falha ou modo isolado), o código é digitado.
const orders = ref<OrderOption[] | null>(null)
const manualId = ref(!integrated)
const confirmed = computed(() => (orders.value ?? []).filter(order => order.status === 'CONFIRMED'))
const shortId = (id: string) => `#${id.slice(0, 8)}`
const typeLabels: Record<DocumentType, string> = { CTE_SIMULATED: 'CT-e simulado', NFE_SIMULATED: 'NF-e simulada' }
const orderLabel = (id: string) => {
  const order = orders.value?.find(item => item.orderId === id)
  return order ? `${order.recipientName} · ${shortId(id)}` : id
}
onMounted(async () => {
  if (!integrated) return
  try {
    orders.value = await deliveriesApi.listRecentOrders()
  } catch {
    manualId.value = true
  }
})

async function generate() {
  errorMessage.value = null
  receipt.value = null

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId.value.trim())) {
    errorMessage.value = manualId.value ? 'Informe um código de pedido válido (UUID).' : 'Escolha um pedido.'
    return
  }

  loading.value = true
  try {
    receipt.value = await deliveriesApi.generateDocument(orderId.value, documentType.value)
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 422) {
        errorMessage.value = 'Frete ainda não cotado para este pedido.'
      } else if (err.status === 404) {
        errorMessage.value = 'Pedido não encontrado.'
      } else {
        errorMessage.value = err.message
      }
    } else {
      errorMessage.value = 'Erro ao gerar documento simulado.'
    }
  } finally {
    loading.value = false
  }
}
async function download() {
  if (!receipt.value) return
  const id = receipt.value.documentId
  try {
    const pdf = await deliveriesApi.documentPdf(id)
    const url = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = url
    link.download = `documento-${id}.pdf`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Não foi possível baixar o PDF.'
  }
}
</script>

<template>
  <section class="card" aria-label="Documentos Fiscais Simulados">
    <div class="alert error academic-warning">
      SIMULAÇÃO ACADÊMICA — SEM VALIDADE FISCAL
    </div>

    <h2>Documentos Simulados (NF-e / CT-e)</h2>
    <p>Emissão fictícia para demonstração acadêmica. Sem transmissão à SEFAZ.</p>

    <form class="actions-row" @submit.prevent="generate">
      <select v-if="!manualId" v-model="orderId" class="input" aria-label="Pedido">
        <option value="" disabled>{{ orders === null ? 'Carregando pedidos…' : 'Escolha um pedido confirmado' }}</option>
        <option
          v-for="order in confirmed"
          :key="order.orderId"
          :value="order.orderId"
          :disabled="order.freightAmount === null"
        >
          {{ order.recipientName }} · {{ shortId(order.orderId) }}{{ order.freightAmount === null ? ' (frete não cotado)' : '' }}
        </option>
      </select>
      <input
        v-else
        v-model="orderId"
        type="text"
        class="input"
        placeholder="Código do pedido (ex: 44444444-4444-4444-8444-444444444444)"
        aria-label="Código do pedido"
      />
      <select v-model="documentType" class="input" aria-label="Tipo de Documento">
        <option value="CTE_SIMULATED">CT-e Simulado</option>
        <option value="NFE_SIMULATED">NF-e Simulada</option>
      </select>
      <button type="submit" class="btn btn-primary" :disabled="loading">
        {{ loading ? 'Gerando...' : 'Gerar Documento' }}
      </button>
    </form>

    <p v-if="integrated && orders !== null" class="field-help">
      <label class="choice"><input v-model="manualId" type="checkbox" /> Informar o código do pedido</label>
      <span v-if="!manualId && orders.length >= 100"> Mostrando os 100 pedidos mais recentes.</span>
    </p>

    <div v-if="errorMessage" class="alert-error section-gap" role="alert">
      {{ errorMessage }}
    </div>

    <div v-if="receipt" class="card receipt">
      <div><strong>Documento:</strong> <span class="mono">{{ receipt.documentId }}</span></div>
      <div><strong>Pedido:</strong> {{ orderLabel(receipt.orderId) }}</div>
      <div><strong>Tipo:</strong> {{ typeLabels[receipt.documentType] ?? receipt.documentType }}</div>
      <div><strong>Situação:</strong> {{ receipt.status === 'GENERATED' ? 'Gerado' : receipt.status }}</div>
      <div class="actions-row">
        <button type="button" class="btn btn-success" @click="download">
          Baixar PDF
        </button>
      </div>
    </div>
  </section>
</template>
