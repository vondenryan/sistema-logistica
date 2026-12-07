<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { ApiError, formatDateTime, originLabel, routeStatusLabels as statuses, shortId, type Api, type Order, type RouteSnapshot, type RouteSummary } from './api'
const props = defineProps<{ api: Api; role: string; initialRouteId?: string }>()
const emit = defineEmits<{ expired: [] }>()
const canEdit = computed(() => ['ADMIN', 'OPERATOR'].includes(props.role))
const orders = ref<Order[]>([]); const page = ref(0); const total = ref(0); const chosen = ref<Order[]>([])
const routeId = ref(''); const route = ref<RouteSnapshot | null>(null); const sequence = ref<string[]>([])
const routeHeading = ref<HTMLHeadingElement | null>(null)
const savedRoutes = ref<RouteSummary[] | null>(null)
const routePage = ref(0)
const hasMoreRoutes = ref(false)
const integrated = import.meta.env.MODE === 'integration'
// Pedidos da página que já estão em alguma rota: não podem entrar em outra.
const routed = ref<Record<string, string>>({})
// Nomes exibidos no detalhe da rota; enquanto não chegam (ou se a consulta falhar), aparece o código curto.
const names = ref<{ routeId: string; store?: string; origin?: string; driver?: string; vehicle?: string }>({ routeId: '' })
const recipients = ref<Record<string, string>>({})
const stopName = (id: string) => recipients.value[id] ?? orders.value.find(o => o.orderId === id)?.recipientName
const distance = ref(''); const busy = ref(false); const error = ref(''); const notice = ref('')
let operationVersion = 0; let disposed = false
onBeforeUnmount(() => { disposed = true; operationVersion++ })
function routeError(error: unknown) {
  if (error instanceof ApiError) {
    const pending = error.problem.details?.find(detail => detail.reason === 'DELIVERY_PENDING')
    if (pending) return `Conclua a entrega do pedido ${pending.field.slice('orders.'.length)} no Painel do Motorista antes de concluir a rota.`
    if (error.problem.details?.some(detail => detail.reason === 'ROUTE_NOT_IN_PROGRESS')) {
      return 'Inicie a rota antes de tentar concluí-la.'
    }
  }
  return error instanceof Error ? error.message : 'Não foi possível concluir a operação.'
}
async function run(fn: () => Promise<void>) { const operation = ++operationVersion; busy.value = true; error.value = ''; notice.value = ''; try { await fn() } catch (e) { if (!disposed && operation === operationVersion) { if (e instanceof ApiError && e.problem.status === 401) emit('expired'); error.value = routeError(e) } } finally { if (!disposed && operation === operationVersion) busy.value = false } }
async function load(n = page.value) {
  const p = await props.api.list(n)
  page.value = n
  orders.value = p.items
  total.value = p.totalItems
  await loadRouted()
}
async function loadRouted() {
  const ids = orders.value.filter(o => o.status === 'CONFIRMED').map(o => o.orderId)
  if (!ids.length) return
  try {
    const result = await props.api.routedOrders(ids)
    routed.value = Object.fromEntries((result.items ?? []).filter(item => item.routeId).map(item => [item.orderId, item.routeId]))
  } catch { /* sem a consulta, o servidor ainda recusa o pedido repetido ao criar a rota */ }
}
async function loadNames(r: RouteSnapshot) {
  if (!canEdit.value) return
  const routeId = r.routeId
  names.value = { routeId }
  const optional = async <T,>(fn: () => Promise<T>) => { try { return await fn() } catch { return undefined } }
  const missing = r.orderIds.filter(id => !stopName(id))
  const [store, origin, driver, vehicle, ...stops] = await Promise.all([
    integrated ? optional(() => props.api.store(r.storeId)) : undefined,
    integrated ? optional(() => props.api.origin(r.originId)) : undefined,
    integrated && r.driverId ? optional(() => props.api.driver(r.driverId!)) : undefined,
    integrated && r.vehicleId ? optional(() => props.api.vehicle(r.vehicleId!)) : undefined,
    ...missing.map(id => optional(() => props.api.get(id))),
  ])
  if (disposed || route.value?.routeId !== routeId) return
  names.value = { routeId, store: store?.name, origin: origin ? originLabel(origin) : undefined, driver: driver?.name, vehicle: vehicle?.identifier }
  const found = { ...recipients.value }
  for (const stop of stops) if (stop?.recipientName) found[stop.orderId] = stop.recipientName
  recipients.value = found
}
async function loadSavedRoutes(n = routePage.value) {
  const p = await props.api.listRoutes(n)
  savedRoutes.value = p.items
  routePage.value = n
  hasMoreRoutes.value = p.hasNext
}
if (canEdit.value) void run(async () => {
  const results = await Promise.allSettled([load(), loadSavedRoutes()])
  for (const result of results) if (result.status === 'rejected') throw result.reason
}).then(() => { if (props.initialRouteId && !disposed) void lookup(props.initialRouteId) })
function toggle(o: Order, checked: boolean) { distance.value = ''; notice.value = '';  if (checked && routed.value[o.orderId]) { error.value = 'Este pedido já está em uma rota.'; return } if (!checked) { chosen.value = chosen.value.filter(x => x.orderId !== o.orderId); return } if (chosen.value.length >= 10) { error.value = 'Selecione no máximo 10 pedidos.'; return } if (chosen.value.length && (chosen.value[0].originId !== o.originId || chosen.value[0].storeId !== o.storeId)) { error.value = 'Os pedidos devem ter a mesma origem e loja.'; return } error.value = ''; chosen.value.push(o) }
function move(list: string[], index: number, delta: number) { const target = index + delta; if (target < 0 || target >= list.length) return; [list[index], list[target]] = [list[target], list[index]] }
const chosenIds = computed(() => chosen.value.map(o => o.orderId))
function moveChosen(index: number, delta: number) { distance.value = ''; notice.value = '';  const target = index + delta; if (target >= 0 && target < chosen.value.length) [chosen.value[index], chosen.value[target]] = [chosen.value[target], chosen.value[index]] }
async function suggest() { await run(async () => { const s = await props.api.suggest(chosen.value[0].originId, chosenIds.value); if (s.orderedOrderIds.length !== chosen.value.length || new Set(s.orderedOrderIds).size !== chosen.value.length || s.orderedOrderIds.some(id => !chosenIds.value.includes(id))) throw new Error('Sugestão inválida recebida do servidor.'); chosen.value = s.orderedOrderIds.map(id => chosen.value.find(o => o.orderId === id)!); distance.value = s.estimatedDistanceKm; notice.value = 'Sugestão aplicada; você ainda pode alterar a ordem.' }) }
function setRoute(r: RouteSnapshot) { const changed = route.value?.routeId !== r.routeId || route.value?.driverId !== r.driverId || route.value?.vehicleId !== r.vehicleId; route.value = r; routeId.value = r.routeId; sequence.value = [...r.orderIds]; if (changed) void loadNames(r) }
async function create() { await run(async () => { const created = await props.api.createRoute(chosen.value[0].originId, chosenIds.value); for (const id of created.orderIds) routed.value[id] = created.routeId; setRoute(created); chosen.value = []; distance.value = ''; notice.value = 'Rota criada.'; await loadSavedRoutes(0); await nextTick(); routeHeading.value?.focus() }) }
async function lookup(id = routeId.value.trim()) {
  routeId.value = id
  route.value = null
  sequence.value = []
  await run(async () => {
    setRoute(await props.api.getRoute(id))
    await nextTick()
    routeHeading.value?.focus()
  })
}
async function assign() { if (route.value) await run(async () => { setRoute(await props.api.assignRoute(route.value!.routeId)); notice.value = 'Rota atribuída.'; await loadSavedRoutes() }) }
async function complete() { if (route.value) await run(async () => { setRoute(await props.api.completeRoute(route.value!.routeId)); notice.value = 'Rota concluída.'; await loadSavedRoutes() }) }
async function start() { if (route.value) await run(async () => { setRoute(await props.api.startRoute(route.value!.routeId)); notice.value = 'Rota iniciada.'; await loadSavedRoutes() }) }
async function saveOrder() { if (route.value) await run(async () => { setRoute(await props.api.reorderRoute(route.value!.routeId, sequence.value)); notice.value = 'Ordem atualizada.' }) }
</script>
<template><section><div class="page-head"><div><div class="eyebrow">OPERAÇÃO / ROTAS</div><h1>Rotas</h1><p v-if="canEdit">Planeje até 10 pedidos confirmados por rota e acompanhe as rotas cadastradas.</p><p v-else>Consulte uma rota pelo código.</p></div></div>
<p v-if="busy" role="status">Carregando…</p><div v-if="error" class="alert error" role="alert">{{ error }}</div><div v-if="notice" class="alert success" role="status">{{ notice }}</div>
<div v-if="canEdit" class="card">
  <h2>Rotas cadastradas</h2>
  <button v-if="savedRoutes === null && !busy" class="secondary" @click="run(() => loadSavedRoutes())">Recarregar rotas</button>
  <p v-if="savedRoutes?.length === 0">Nenhuma rota cadastrada nesta página.</p>
  <div v-if="savedRoutes?.length" class="table-wrap">
    <table>
      <thead><tr><th>Rota</th><th>Status</th><th></th></tr></thead>
      <tbody>
        <tr v-for="saved in savedRoutes" :key="saved.routeId" :class="{ current: route?.routeId === saved.routeId }">
          <td class="mono" :title="saved.routeId">{{ shortId(saved.routeId) }}</td>
          <td>{{ statuses[saved.status] }}</td>
          <td><button class="link" :disabled="busy" @click="lookup(saved.routeId)">Abrir rota<span class="sr-only"> {{ saved.routeId }}</span></button></td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-if="routePage || hasMoreRoutes" class="pagination">
    <button class="secondary" :disabled="busy || routePage === 0" @click="run(() => loadSavedRoutes(routePage - 1))">Anterior</button>
    <span>Página {{ routePage + 1 }}</span>
    <button class="secondary" :disabled="busy || !hasMoreRoutes" @click="run(() => loadSavedRoutes(routePage + 1))">Próxima</button>
  </div>
  <details class="lookup"><summary>Consultar rota pelo código</summary><form @submit.prevent="lookup()"><label>Código da rota<input v-model="routeId" required></label><button class="secondary" :disabled="busy">Consultar</button></form></details>
</div>
<div v-else class="card"><h2>Consultar rota</h2><form @submit.prevent="lookup()"><label>Código da rota<input v-model="routeId" required></label><button class="secondary" :disabled="busy">Consultar</button></form></div>
<div v-if="route" class="card route-card"><div class="card-head"><div><span class="badge" :class="route.status">{{ statuses[route.status] }}</span><h2 ref="routeHeading" tabindex="-1">Rota {{ shortId(route.routeId) }}</h2><p class="mono">{{ route.routeId }}</p></div><button v-if="canEdit" class="link" @click="route = null">Fechar</button></div>
<dl><div><dt>Loja</dt><dd v-if="names.store">{{ names.store }}</dd><dd v-else class="mono">{{ shortId(route.storeId) }}</dd></div><div><dt>Origem</dt><dd v-if="names.origin">{{ names.origin }}</dd><dd v-else class="mono">{{ shortId(route.originId) }}</dd></div><div><dt>Motorista</dt><dd v-if="!route.driverId">Não atribuído</dd><dd v-else-if="names.driver">{{ names.driver }}</dd><dd v-else class="mono">{{ shortId(route.driverId) }}</dd></div><div><dt>Veículo</dt><dd v-if="!route.vehicleId">Não atribuído</dd><dd v-else-if="names.vehicle">{{ names.vehicle }}</dd><dd v-else class="mono">{{ shortId(route.vehicleId) }}</dd></div><div><dt>Início</dt><dd>{{ formatDateTime(route.startedAt) || 'Não iniciada' }}</dd></div></dl>
<h3>Paradas</h3><ol><li v-for="(id, i) in sequence" :key="id"><span v-if="stopName(id)">{{ stopName(id) }} <span class="mono muted">{{ shortId(id) }}</span></span><span v-else class="mono">{{ shortId(id) }}</span> <template v-if="canEdit && ['PLANNED','ASSIGNED'].includes(route.status)"><button class="link" :disabled="busy || i === 0" :aria-label="`Subir parada ${stopName(id) ?? id}`" @click="move(sequence, i, -1)">↑</button><button class="link" :disabled="busy || i === sequence.length - 1" :aria-label="`Descer parada ${stopName(id) ?? id}`" @click="move(sequence, i, 1)">↓</button></template></li></ol><template v-if="canEdit"><button v-if="['PLANNED','ASSIGNED'].includes(route.status)" class="secondary" :disabled="busy" @click="saveOrder">Salvar ordem</button> <button v-if="route.status === 'PLANNED'" class="secondary" :disabled="busy" @click="assign">Atribuir motorista e veículo</button> <button v-if="route.status === 'ASSIGNED'" class="primary" :disabled="busy" @click="start">Iniciar rota</button> <button v-if="integrated && route.status === 'IN_PROGRESS'" class="primary" :disabled="busy" @click="complete">Concluir rota</button></template></div>
<div v-if="canEdit" class="card route-card"><h2>Planejar rota</h2><p>Selecione pedidos confirmados da mesma origem e loja. Uma sugestão indisponível não impede a ordem manual.</p><p v-if="!busy && !orders.some(o => o.status === 'CONFIRMED')">Nenhum pedido confirmado nesta página.</p><div v-for="o in orders.filter(o => o.status === 'CONFIRMED')" :key="o.orderId"><label class="choice" :class="{ unavailable: routed[o.orderId] }"><input type="checkbox" :checked="chosenIds.includes(o.orderId)" :disabled="busy || !!routed[o.orderId]" @change="toggle(o, ($event.target as HTMLInputElement).checked); ($event.target as HTMLInputElement).checked = chosenIds.includes(o.orderId)">{{ o.recipientName }} · <span class="mono">{{ shortId(o.orderId) }}</span> · {{ o.totalWeightKg }} kg<small v-if="routed[o.orderId]"> · já está na rota {{ shortId(routed[o.orderId]) }}</small></label></div><div class="pagination"><button class="secondary" :disabled="busy || page === 0" @click="run(() => load(page - 1))">Anterior</button><span>Página {{ page+1 }}</span><button class="secondary" :disabled="busy || (page+1)*20 >= total" @click="run(() => load(page + 1))">Próxima</button></div><h3>Ordem selecionada ({{ chosen.length }}/10)</h3><ol><li v-for="(o,i) in chosen" :key="o.orderId">{{ o.recipientName }} · <span class="mono">{{ shortId(o.orderId) }}</span> <button class="link" :disabled="busy || i===0" :aria-label="`Subir pedido ${o.recipientName}`" @click="moveChosen(i,-1)">↑</button><button class="link" :disabled="busy || i===chosen.length-1" :aria-label="`Descer pedido ${o.recipientName}`" @click="moveChosen(i,1)">↓</button><button class="link" :disabled="busy" @click="toggle(o,false)">Remover</button></li></ol><p v-if="distance">Última distância sugerida: {{ distance }} km</p><button class="secondary" :disabled="busy || !chosen.length" @click="suggest">Sugerir ordem</button> <button class="primary" :disabled="busy || !chosen.length" @click="create">Criar rota</button></div></section></template>
