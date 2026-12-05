<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ApiError, api, type Carrier, type Driver, type FleetAssignment, type Vehicle } from '../api'
import { currentRole, isDevMode } from '../devActor'
import { canManagePartners } from '../partners/partnerPolicy'
import { validateFleetAssignment, isValidAssignmentRouteId } from '../fleet/assignmentValidation'
import { formatFleetError } from '../fleet/fleetError'

const demoRouteIds = [
  '33333333-3333-4333-8333-333333333333',
  '33333333-3333-4333-8333-333333333334',
  '33333333-3333-4333-8333-333333333335',
  '33333333-3333-4333-8333-333333333336',
  '33333333-3333-4333-8333-333333333337',
]
const demoOriginId = '11111111-1111-4111-8111-111111111111'

interface AssignmentDetails {
  snapshot: FleetAssignment
  driver: Driver | null
  vehicle: Vehicle | null
  carrier: Carrier | null
}

const role = computed(() => (currentRole.value))
const canManage = computed(() => canManagePartners(role.value))
const lookupRouteId = ref('')
const lookupLoading = ref(false)
const lookupError = ref('')
const assignment = ref<AssignmentDetails | null>(null)
const demoRouteId = ref(demoRouteIds[0])
const demoCapacityKg = ref('40.000')
const saving = ref(false)
const formError = ref('')
const statusMessage = ref('')

async function lookupAssignment() {
  if (!canManage.value) {
    return
  }
  if (!isValidAssignmentRouteId(lookupRouteId.value)) {
    assignment.value = null
    lookupError.value = 'Informe um código de rota válido (UUID).'
    return
  }

  lookupLoading.value = true
  lookupError.value = ''
  assignment.value = null
  statusMessage.value = ''
  try {
    const snapshot = await api.getFleetAssignment(lookupRouteId.value.trim())
    assignment.value = emptyAssignmentDetails(snapshot)
    await loadAssignmentDetails(snapshot)
  } catch (error) {
    lookupError.value = formatAssignmentError(error)
  } finally {
    lookupLoading.value = false
  }
}

interface ActiveRoute {
  routeId: string
  driver?: Driver
  vehicle?: Vehicle
}

const integrated = import.meta.env.MODE === 'integration'
const fleet = ref<{ drivers: Driver[]; vehicles: Vehicle[]; complete: boolean } | null>(null)
const fleetError = ref('')
// Rotas com motorista ou veículo ainda reservados, montadas a partir dos cadastros.
const activeRoutes = computed<ActiveRoute[]>(() => {
  const routes = new Map<string, ActiveRoute>()
  const entry = (routeId: string) => routes.get(routeId) ?? routes.set(routeId, { routeId }).get(routeId)!
  for (const driver of fleet.value?.drivers ?? []) if (driver.currentRouteId) entry(driver.currentRouteId).driver = driver
  for (const vehicle of fleet.value?.vehicles ?? []) if (vehicle.currentRouteId) entry(vehicle.currentRouteId).vehicle = vehicle
  return [...routes.values()]
})
const freeDrivers = computed(() => fleet.value?.drivers.filter(item => item.active && !item.currentRouteId).length ?? 0)
const freeVehicles = computed(() => fleet.value?.vehicles.filter(item => item.active && !item.currentRouteId).length ?? 0)
const shortId = (id: string) => `#${id.slice(0, 8)}`

async function loadFleet() {
  if (!canManage.value) return
  fleetError.value = ''
  try {
    const [drivers, vehicles] = await Promise.all([api.listDrivers(0, 100), api.listVehicles(0, 100)])
    fleet.value = {
      drivers: drivers.items,
      vehicles: vehicles.items,
      complete: drivers.items.length >= drivers.totalItems && vehicles.items.length >= vehicles.totalItems,
    }
  } catch (error) {
    fleetError.value = formatFleetError(error)
  }
}
onMounted(loadFleet)

async function openAssignment(routeId: string) {
  lookupRouteId.value = routeId
  await lookupAssignment()
}

async function createDemoAssignment() {
  if (!isDevMode || !canManage.value) {
    return
  }
  const validationMessage = validateFleetAssignment(
    demoRouteId.value,
    demoOriginId,
    demoCapacityKg.value,
  )
  if (validationMessage !== null) {
    formError.value = validationMessage
    return
  }

  saving.value = true
  formError.value = ''
  lookupError.value = ''
  statusMessage.value = ''
  assignment.value = null
  let created: FleetAssignment
  try {
    created = await api.createFleetAssignment({
      routeId: demoRouteId.value,
      originId: demoOriginId,
      requiredCapacityKg: demoCapacityKg.value,
    })
  } catch (error) {
    formError.value = formatAssignmentError(error)
    saving.value = false
    return
  }
  saving.value = false

  lookupRouteId.value = created.routeId
  statusMessage.value = 'Atribuição criada.'
  assignment.value = emptyAssignmentDetails(created)
  try {
    await loadAssignmentDetails(created)
  } catch (error) {
    lookupError.value = `A atribuição foi criada, mas não foi possível carregar os detalhes: ${formatAssignmentError(error)}`
  }
}

function emptyAssignmentDetails(snapshot: FleetAssignment): AssignmentDetails {
  return { snapshot, driver: null, vehicle: null, carrier: null }
}

async function loadAssignmentDetails(snapshot: FleetAssignment) {
  const [driver, vehicle] = await Promise.all([
    api.getDriver(snapshot.driverId),
    api.getVehicle(snapshot.vehicleId),
  ])
  const carrierId = snapshot.carrierId ?? vehicle.carrierId
  const carrier = carrierId ? await api.getCarrier(carrierId) : null
  assignment.value = { snapshot, driver, vehicle, carrier }
}

function formatAssignmentError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'NO_ELIGIBLE_RESOURCE') {
      return 'Não há motorista e veículo elegíveis para a origem e capacidade solicitadas.'
    }
    if (error.code === 'IDEMPOTENCY_CONFLICT') {
      return 'Esta rota já foi atribuída com dados diferentes. Consulte a atribuição existente ou selecione outra rota.'
    }
    if (error.code === 'NOT_FOUND') {
      return 'Esta rota ainda não tem motorista e veículo atribuídos, ou o código informado não existe.'
    }
  }
  return formatFleetError(error)
}
</script>

<template>
  <section class="stores-page" aria-labelledby="fleet-assignment-title">
    <div class="page-heading">
      <div>
        <p class="eyebrow">Frota</p>
        <h1 id="fleet-assignment-title">Atribuição de frota</h1>
      </div>
    </div>

    <template v-if="canManage">
      <p v-if="statusMessage" class="notice success" role="status" aria-live="polite">
        {{ statusMessage }}
      </p>
      <p v-if="lookupError" class="notice error" role="alert">{{ lookupError }}</p>

      <section class="list-panel" aria-labelledby="active-title">
        <h2 id="active-title">Frota em rota agora</h2>
        <p class="field-help">
          A atribuição de motorista e veículo é feita ao abrir a rota em
          <a v-if="integrated" href="/pedidos/">Pedidos → Rotas</a><template v-else>Pedidos → Rotas</template>.
          Aqui você acompanha quem está em rota e quem está disponível.
        </p>
        <p v-if="fleetError" class="notice error" role="alert">{{ fleetError }}</p>
        <template v-else-if="fleet">
          <p class="availability-summary">
            {{ freeDrivers }} motorista(s) e {{ freeVehicles }} veículo(s) disponíveis
            <template v-if="!fleet.complete"> (considerando os 100 primeiros cadastros)</template>
          </p>
          <p v-if="!activeRoutes.length">Nenhuma rota com frota atribuída no momento.</p>
          <div v-else class="table-wrap">
            <table>
              <thead>
                <tr><th scope="col">Rota</th><th scope="col">Motorista</th><th scope="col">Veículo</th><th scope="col">Ações</th></tr>
              </thead>
              <tbody>
                <tr v-for="item in activeRoutes" :key="item.routeId">
                  <td class="mono" :title="item.routeId">{{ shortId(item.routeId) }}</td>
                  <td>{{ item.driver?.name ?? '—' }}</td>
                  <td>{{ item.vehicle?.identifier ?? '—' }}</td>
                  <td>
                    <button type="button" class="secondary-button" :disabled="lookupLoading" @click="openAssignment(item.routeId)">
                      Ver detalhes<span class="sr-only"> da rota {{ shortId(item.routeId) }}</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p v-else role="status">Carregando frota…</p>
      </section>

      <section class="list-panel" aria-labelledby="lookup-title">
        <details>
          <summary><h2 id="lookup-title">Consultar pelo código da rota</h2></summary>
          <p class="field-help">Rotas ainda sem motorista e veículo não têm atribuição.</p>
          <form class="lookup-form" @submit.prevent="lookupAssignment">
            <label for="assignment-route-id">Código da rota</label>
            <input
              id="assignment-route-id"
              v-model="lookupRouteId"
              type="text"
              autocomplete="off"
              required
              :aria-invalid="lookupError ? 'true' : 'false'"
            />
            <button type="submit" class="secondary-button" :disabled="lookupLoading || saving">
              {{ lookupLoading ? 'Consultando…' : 'Consultar' }}
            </button>
          </form>
        </details>
      </section>

      <section v-if="isDevMode" class="store-form-panel" aria-labelledby="demo-assignment-title">
        <h2 id="demo-assignment-title">Demonstração de atribuição (dev)</h2>
        <p class="field-help">
          O POST de demonstração existe somente com o perfil dev do backend.
        </p>
        <form @submit.prevent="createDemoAssignment">
          <label for="demo-route-id">Rota fixa do fake</label>
          <select id="demo-route-id" v-model="demoRouteId">
            <option v-for="routeId in demoRouteIds" :key="routeId" :value="routeId">
              {{ routeId }}
            </option>
          </select>

          <label for="demo-origin-id">Origem fixa</label>
          <input id="demo-origin-id" :value="demoOriginId" type="text" readonly />

          <label for="demo-capacity">Capacidade solicitada (kg)</label>
          <input
            id="demo-capacity"
            v-model="demoCapacityKg"
            type="text"
            inputmode="decimal"
            required
          />
          <span class="field-help">Valor positivo com até três casas decimais.</span>

          <p v-if="formError" class="notice error" role="alert">{{ formError }}</p>
          <div class="form-actions">
            <button type="submit" class="primary-button" :disabled="saving">
              {{ saving ? 'Atribuindo…' : 'Atribuir rota' }}
            </button>
          </div>
        </form>
      </section>

      <article v-if="assignment" class="lookup-result" aria-labelledby="assignment-result-title">
        <h2 id="assignment-result-title">Detalhes da atribuição</h2>
        <p>Rota: <span class="mono" :title="assignment.snapshot.routeId">{{ shortId(assignment.snapshot.routeId) }}</span></p>
        <p>Motorista: {{ assignment.driver?.name ?? assignment.snapshot.driverId }}</p>
        <p>Veículo: {{ assignment.vehicle?.identifier ?? assignment.snapshot.vehicleId }}</p>
        <p>
          Transportadora:
          {{ assignment.carrier?.name ?? (assignment.snapshot.carrierId ? shortId(assignment.snapshot.carrierId) : 'Não aplicável (frota própria)') }}
        </p>
        <p>Tipo de frota: {{ assignment.snapshot.fleetType === 'OWN' ? 'Própria' : 'Terceirizada' }}</p>
      </article>
    </template>
    <p v-else class="notice error" role="alert">
      Seu perfil não tem acesso à atribuição de frota.
    </p>
  </section>
</template>
