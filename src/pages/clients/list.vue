<script setup>
/* eslint-disable camelcase */
import { ref, onMounted, onActivated, watch, computed } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useRouter } from 'vue-router'
import { $api } from '@/utils/api'
import { useLoaderStore } from '@/stores/loader'
import ClientFinalAddDialog from '@/components/inventory/clients/ClientFinalAddDialog.vue'
import ClientCompanyAddDialog from '@/components/inventory/clients/ClientCompanyAddDialog.vue'
import ClientFinalEditDialog from '@/components/inventory/clients/ClientFinalEditDialog.vue'
import ClientCompanyEditDialog from '@/components/inventory/clients/ClientCompanyEditDialog.vue'
import ClientShowDialog from '@/components/inventory/clients/ClientShowDialog.vue'
import ClientDeleteDialog from '@/components/inventory/clients/ClientDeleteDialog.vue'
import ImportData from '@/components/inventory/import/ImportData.vue'
import SalesHistoryDialog from '@/components/dialogs/SalesHistoryDialog.vue'
import { usePermissions } from '@/composables/usePermissions'

// Router
const router = useRouter()
const loader = useLoaderStore()
const { can } = usePermissions()

// Estado
const loading = ref(true)
const isInitialLoadDone = ref(false)
const clients = ref([])
const clientDialog = ref(false)
const selectedClient = ref(null)
const deleteDialog = ref(false)
const clientToDelete = ref(null)
const isClientFinalAddDialogVisible = ref(false)
const isClientCompanyAddDialogVisible = ref(false)
const isClientFinalEditDialogVisible = ref(false)
const clientToEdit = ref(null)
const isClientCompanyEditDialogVisible = ref(false)
const companyToEdit = ref(null)
const isClientShowDialogVisible = ref(false)
const clientToShow = ref(null)
const isImportDialogVisible = ref(false)
const isHistoryDialogVisible = ref(false)
const historyClientId = ref(null)

// Formulario de búsqueda
const searchForm = ref({
  search: '',
  type_client: null,
  type_document: null,
  state: null,
  gender: null,
  sucursale_id: null,
})

// Paginación
const currentPage = ref(1)
const itemsPerPage = ref(15)
const totalItems = ref(0)
const totalPages = ref(0)

// Opciones para selects
const typeClientOptions = ref([
  { title: 'Natural', value: 1 },
  { title: 'Jurídico o compañía', value: 2 },
])

const stateOptions = ref([
  { title: 'Activo', value: 1 },
  { title: 'Inactivo', value: 2 },
])

// Métricas computadas
const naturalClientsCount = computed(() => {
  return clients.value.filter(c => c.type_client === 1 || c.type_client === '1').length
})

const companyClientsCount = computed(() => {
  return clients.value.filter(c => c.type_client === 2 || c.type_client === '2').length
})

const hasActiveFilters = computed(() => {
  return !!(
    (searchForm.value.search && searchForm.value.search.trim()) ||
    searchForm.value.type_client ||
    searchForm.value.state
  )
})

const resetFilters = () => {
  searchForm.value = {
    search: '',
    type_client: null,
    type_document: null,
    state: null,
    gender: null,
    sucursale_id: null,
  }
  currentPage.value = 1
  loadClients()
}

// Helpers de visualización de clientes
const getClientInitials = client => {
  const name = client.full_name || `${client.name || ''} ${client.surname || ''}`.trim()
  if (!name) return 'CL'
  const parts = name.split(' ').filter(Boolean)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }

  return name.slice(0, 2).toUpperCase()
}

const isCompanyClient = client => {
  return client.type_client === 2 || client.type_client === '2' || client.type_document === 2 || client.type_document === '2'
}

let clientsAbortController = null

// Cargar clientes
const loadClients = async (silent = false) => {
  if (clientsAbortController) {
    clientsAbortController.abort()
  }
  clientsAbortController = new AbortController()

  if (silent !== true || clients.value.length === 0) {
    loading.value = true
  }
  try {
    const params = {
      page: currentPage.value,
      per_page: itemsPerPage.value,
    }

    if (searchForm.value.search) {
      params.search = searchForm.value.search
    }
    if (searchForm.value.type_client) {
      params.type_client = searchForm.value.type_client
    }
    if (searchForm.value.state) {
      params.state = searchForm.value.state
    }

    const resp = await $api("clients", {
      method: "GET",
      params: params,
      signal: clientsAbortController.signal,
    })

    clients.value = resp.clients || resp.data || []
    totalPages.value = resp.total_pages || resp.last_page || 1
    totalItems.value = resp.total || resp.data?.length || 0

  } catch (error) {
    if (error?.name === 'AbortError' || error?.message?.includes('aborted')) return
    console.error('❌ Error al cargar clientes:', error)
  } finally {
    loading.value = false
    isInitialLoadDone.value = true
  }
}

// Watch con debounce
const debouncedLoadClients = useDebounceFn(() => {
  currentPage.value = 1
  loadClients()
}, 350)

watch(searchForm, () => {
  debouncedLoadClients()
}, { deep: true })

watch(currentPage, () => {
  loadClients()
})

// Métodos de clientes
const showClient = client => {
  clientToShow.value = client
  isClientShowDialogVisible.value = true
}

const showHistory = client => {
  historyClientId.value = client.id
  isHistoryDialogVisible.value = true
}

const deleteClient = client => {
  clientToDelete.value = client
  deleteDialog.value = true
}

const handleClientDeleted = deletedClient => {
  const index = clients.value.findIndex(client => client.id === deletedClient.id)
  if (index > -1) {
    clients.value.splice(index, 1)
    totalItems.value = Math.max(0, totalItems.value - 1)
  }
  deleteDialog.value = false
  clientToDelete.value = null
}

const addNewClientFinal = () => {
  isClientFinalAddDialogVisible.value = true
}

const handleClientFinalAdded = clientData => {
  loadClients()
}

const addClient = () => {
  isClientCompanyAddDialogVisible.value = true
}

const handleClientCompanyAdded = clientData => {
  loadClients()
}

const editClient = client => {
  if (client.type_client === '2' || client.type_client === 2) {
    companyToEdit.value = client
    isClientCompanyEditDialogVisible.value = true
  } else {
    clientToEdit.value = client
    isClientFinalEditDialogVisible.value = true
  }
}

const handleClientFinalUpdated = clientData => {
  loadClients()
}

const handleClientCompanyUpdated = clientData => {
  loadClients()
}

let isFirstActivation = true

onMounted(() => {
  loadClients()
})

onActivated(() => {
  if (isFirstActivation) {
    isFirstActivation = false

    return
  }
  loadClients(true)
})
</script>

<template>
  <div class="pa-4 pa-sm-6 client-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar size="42" color="primary" variant="tonal" rounded="lg" class="me-3">
            <VIcon icon="ri-user-3-line" size="26" />
          </VAvatar>
          Gestión de Clientes
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Directorio comercial, cédulas, RUCs y registros de facturación de personas y empresas
        </p>
      </div>

      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn v-if="can('register_client')" color="primary" prepend-icon="ri-building-line"
          class="elevation-2 font-weight-bold order-1 order-sm-3" size="default" @click="addClient">
          Cliente Empresa
        </VBtn>

        <VBtn v-if="can('register_client')" color="info" variant="flat" prepend-icon="ri-user-add-line"
          class="font-weight-medium order-2 order-sm-2" size="default" @click="addNewClientFinal">
          Cliente Final
        </VBtn>

        <VBtn v-if="can('import_xml') || can('register_client')" color="secondary" variant="tonal"
          prepend-icon="ri-upload-cloud-2-line" class="font-weight-medium order-3 order-sm-1" size="default"
          @click="isImportDialogVisible = true">
          Importar
        </VBtn>
      </div>
    </div>

    <!-- Barra de Métricas Rápidas (KPIs) -->
    <VRow class="mb-4 d-none d-sm-flex" dense>
      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-team-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Total Clientes
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis text-truncate">
              {{ totalItems }} <span class="text-caption text-disabled font-weight-regular">&nbsp; en sistema</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="info" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-user-smile-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Personas Naturales
            </div>
            <div class="text-h6 font-weight-bold text-info text-truncate">
              {{ naturalClientsCount }} <span class="text-caption text-disabled font-weight-regular">&nbsp; en
                página</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="warning" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-building-2-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Empresas / Jurídicos
            </div>
            <div class="text-h6 font-weight-bold text-warning text-truncate">
              {{ companyClientsCount }} <span class="text-caption text-disabled font-weight-regular">&nbsp; en
                página</span>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Filtros y Búsqueda -->
    <VCard class="rounded-xl border elevation-0 mb-5 bg-surface">
      <VCardText class="pa-4">
        <VForm ref="searchFormRef">
          <div class="d-flex align-center justify-space-between mb-3">
            <div class="d-flex align-center gap-2 text-subtitle-2 font-weight-bold text-high-emphasis">
              <VIcon icon="ri-filter-3-line" size="18" color="primary" />
              <span>Filtros de Búsqueda</span>
            </div>

            <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line"
              class="font-weight-semibold" @click="resetFilters">
              Limpiar Filtros
            </VBtn>
          </div>

          <VRow dense class="gap-y-3">
            <VCol cols="12" md="6">
              <VTextField v-model="searchForm.search" label="Buscar cliente"
                placeholder="Nombre, email, RUC o cédula..." clearable hide-details variant="outlined"
                density="comfortable" color="primary" :loading="loading" prepend-inner-icon="ri-search-2-line" />
            </VCol>

            <VCol cols="12" sm="6" md="3">
              <VSelect v-model="searchForm.type_client" :items="typeClientOptions" item-title="title" item-value="value"
                label="Tipo de Cliente" placeholder="Todos" clearable hide-details variant="outlined"
                density="comfortable" color="primary" prepend-inner-icon="ri-user-star-line" />
            </VCol>

            <VCol cols="12" sm="6" md="3">
              <VSelect v-model="searchForm.state" :items="stateOptions" item-title="title" item-value="value"
                label="Estado" placeholder="Todos" clearable hide-details variant="outlined" density="comfortable"
                color="primary" prepend-inner-icon="ri-toggle-line" />
            </VCol>
          </VRow>
        </VForm>
      </VCardText>
    </VCard>

    <!-- ESTADO VACÍO (Solo si no está cargando y no hay clientes) -->
    <VCard v-if="!loading && isInitialLoadDone && !clients.length"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4">
      <VAvatar size="76" color="primary" variant="tonal" class="mb-4">
        <VIcon size="38" icon="ri-user-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron clientes
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-5 mx-auto" style="max-width: 480px;">
        Intenta ajustar tus criterios de búsqueda o registra un nuevo cliente al sistema.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn v-if="hasActiveFilters" variant="outlined" color="secondary" prepend-icon="ri-filter-off-line"
          @click="resetFilters">
          Restablecer Filtros
        </VBtn>
        <VBtn v-if="can('register_client')" color="primary" prepend-icon="ri-add-line" @click="addNewClientFinal">
          Registrar Cliente
        </VBtn>
      </div>
    </VCard>

    <!-- LISTADO DE CLIENTES (MÓVIL Y ESCRITORIO CON SKELETON INTEGRADO) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4 mobile-card-list-container">
        <!-- Skeleton Móvil mientras carga -->
        <template v-if="loading">
          <VCard v-for="n in 4" :key="'mob-skel-client-' + n" class="mobile-client-card elevation-0 pa-4">
            <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
              <div class="d-flex flex-column gap-1">
                <div class="shimmer-line" style="width: 60px; height: 12px;" />
                <div class="shimmer-line" style="width: 90px; height: 16px;" />
              </div>
              <div class="d-flex gap-1 listing-item-actions ms-auto">
                <div class="shimmer-button rounded" style="width: 34px; height: 34px; border-radius: 8px;" />
                <div class="shimmer-button rounded" style="width: 34px; height: 34px; border-radius: 8px;" />
                <div class="shimmer-button rounded" style="width: 34px; height: 34px; border-radius: 8px;" />
              </div>
            </div>
            <div class="d-flex align-center gap-3 mb-3">
              <div class="shimmer-circle" style="width: 42px; height: 42px; border-radius: 10px;" />
              <div class="flex-grow-1">
                <div class="shimmer-line w-75 mb-2" style="height: 16px;" />
                <div class="shimmer-line w-50" style="height: 12px;" />
              </div>
            </div>
            <div class="shimmer-line w-100 mb-2" style="height: 14px;" />
            <div class="d-flex justify-space-between pt-2 border-t">
              <div class="shimmer-chip" style="width: 90px; height: 24px;" />
              <div class="shimmer-chip" style="width: 70px; height: 24px;" />
            </div>
          </VCard>
        </template>

        <!-- Tarjetas reales de clientes -->
        <template v-else>
          <VCard v-for="client in clients" :key="'mob-client-' + client.id" class="mobile-client-card elevation-0">
            <!-- Cabecera Móvil: ID + Tipo de Documento / N° Doc + Acciones Rápidas -->
            <div class="d-flex align-center justify-space-between gap-2 mb-2 pb-2 border-b">
              <!-- Bloque Identificador y Documento Compacto (Vertical) -->
              <div class="d-flex flex-column min-w-0 flex-grow-1" style="line-height: 1.15;">
                <div class="d-flex align-center gap-1.5 min-w-0">
                  <span class="text-caption font-weight-bold text-disabled flex-shrink-0">#{{ client.id }}</span>
                  <span class="font-weight-bold text-uppercase px-1.5 py-0.5 rounded text-medium-emphasis"
                    style="font-size: 0.65rem; letter-spacing: 0.5px; background: rgba(var(--v-theme-on-surface), 0.05);">
                    {{ client.type_document === 2 || client.type_document === '2' ? 'RUC' : (client.type_document === 3
                      || client.type_document === '3' ? 'Pasaporte' : 'Cédula') }}
                  </span>
                </div>
                <div class="font-mono font-weight-bold text-high-emphasis text-body-2 text-truncate mt-0.5">
                  {{ client.n_document || 'S/D' }}
                </div>
              </div>

              <!-- Botones de Acción Móvil -->
              <div class="d-flex align-center gap-1 flex-shrink-0 listing-item-actions ms-auto">
                <VBtn size="small" color="info" variant="tonal" title="Ver Ficha" @click="showClient(client)">
                  <VIcon icon="ri-eye-line" size="18" />
                </VBtn>
                <VBtn v-if="can('edit_client')" size="small" color="warning" variant="tonal" title="Editar Cliente"
                  @click="editClient(client)">
                  <VIcon icon="ri-pencil-line" size="18" />
                </VBtn>
                <VBtn size="small" color="secondary" variant="tonal" title="Más Opciones">
                  <VIcon icon="ri-more-2-line" size="18" />
                  <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                    <VList density="compact" class="py-1 rounded-lg elevation-3 border">
                      <VListItem prepend-icon="ri-history-line" title="Ver Historial" class="text-info text-body-2"
                        @click="showHistory(client)" />
                      <VDivider v-if="can('delete_client')" class="my-1" />
                      <VListItem v-if="can('delete_client')" prepend-icon="ri-delete-bin-6-line"
                        title="Eliminar Cliente" class="text-error text-body-2" @click="deleteClient(client)" />
                    </VList>
                  </VMenu>
                </VBtn>
              </div>
            </div>

            <!-- Cuerpo Móvil: Avatar + Nombre/Razón Social + Dirección -->
            <div class="d-flex align-start gap-3 mb-2.5">
              <VAvatar size="42" :color="isCompanyClient(client) ? 'warning' : 'primary'" variant="tonal" rounded="lg"
                class="font-weight-bold elevation-0 flex-shrink-0 mt-0.5">
                <VIcon v-if="isCompanyClient(client)" icon="ri-building-line" size="22" />
                <span v-else class="text-body-2 font-weight-bold">{{ getClientInitials(client) }}</span>
              </VAvatar>

              <div class="min-w-0 flex-grow-1">
                <div class="font-weight-bold text-high-emphasis text-uppercase text-body-1" style="line-height: 1.25;">
                  {{ client.full_name || `${client.name || ''} ${client.surname || ''}`.trim() || 'Sin Nombre' }}
                </div>
                <div v-if="client.address"
                  class="text-caption text-medium-emphasis text-uppercase mt-1 d-flex align-center gap-1">
                  <VIcon icon="ri-map-pin-line" size="13" class="flex-shrink-0" />
                  <span class="text-truncate">{{ client.address }}</span>
                </div>
              </div>
            </div>

            <!-- Contacto Móvil (Teléfono y Email) -->
            <div v-if="client.phone || client.email"
              class="d-flex flex-wrap gap-x-4 gap-y-1 mb-2.5 px-2.5 py-1.5 rounded-lg text-caption border"
              style="background: rgba(var(--v-theme-on-surface), 0.04); border-color: rgba(var(--v-border-color), var(--v-border-opacity)) !important;">
              <div v-if="client.phone" class="d-flex align-center gap-1 text-high-emphasis font-weight-medium">
                <VIcon icon="ri-phone-line" size="14" color="primary" />
                <span>{{ client.phone }}</span>
              </div>
              <div v-if="client.email" class="d-flex align-center gap-1 text-medium-emphasis text-truncate"
                style="max-width: 220px;">
                <VIcon icon="ri-mail-line" size="14" color="info" />
                <span class="text-truncate">{{ client.email }}</span>
              </div>
            </div>

            <!-- Pie Móvil: Tipo (Empresa/Natural) y Estado (Activo/Inactivo) -->
            <div class="d-flex align-center justify-space-between pt-1 border-t">
              <div class="status-pill-clean" :class="isCompanyClient(client) ? 'status-partial' : 'status-primary'">
                <span class="status-dot" />
                <span>{{ isCompanyClient(client) ? 'Empresa / Jurídico' : 'Natural' }}</span>
              </div>

              <div class="status-pill-clean" :class="parseInt(client.state) === 1 ? 'status-paid' : 'status-pending'">
                <span class="status-dot" />
                <span>{{ parseInt(client.state) === 1 ? 'Activo' : 'Inactivo' }}</span>
              </div>
            </div>
          </VCard>
        </template>
      </div>

      <!-- VISTA ESCRITORIO: TABLA MODERNA (d-none d-md-block) -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable hover class="client-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 35%;">
                Cliente / Razón Social
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 15%;">
                Identificación
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 24%;">
                Contacto
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 14%;">
                Tipo
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 12%;">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-if="loading">
              <tr v-for="n in 5" :key="'skel-client-row-' + n" class="skeleton-row align-middle">
                <td class="py-3">
                  <div class="d-flex align-center gap-3">
                    <div class="shimmer-circle flex-shrink-0" style="width: 38px; height: 38px; border-radius: 50%;" />
                    <div class="flex-grow-1">
                      <div class="shimmer-line mb-1.5" style="width: 70%; height: 15px;" />
                      <div class="shimmer-line" style="width: 45%; height: 12px;" />
                    </div>
                  </div>
                </td>
                <td>
                  <div class="shimmer-line mb-1.5" style="width: 50px; height: 11px;" />
                  <div class="shimmer-line" style="width: 95px; height: 15px;" />
                </td>
                <td class="py-3">
                  <div class="shimmer-line mb-1.5" style="width: 75%; height: 13px;" />
                  <div class="shimmer-line" style="width: 50%; height: 12px;" />
                </td>
                <td>
                  <div class="shimmer-chip" style="width: 100px; height: 24px;" />
                </td>
                <td class="text-center">
                  <div class="d-flex justify-center align-center gap-1">
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                  </div>
                </td>
              </tr>
            </template>
            <template v-else>
              <tr v-for="client in clients" :key="client.id" class="client-table-row">
                <!-- Cliente / Razón Social con avatar circular e indicador de estado -->
                <td class="py-3">
                  <div class="d-flex align-center gap-3 min-w-0">
                    <div class="position-relative d-inline-flex align-center justify-center flex-shrink-0">
                      <VAvatar size="38" :color="isCompanyClient(client) ? 'warning' : 'primary'" variant="tonal"
                        rounded="circle" class="font-weight-bold elevation-0 cursor-pointer" @click="showClient(client)">
                        <VIcon v-if="isCompanyClient(client)" icon="ri-building-line" size="19" />
                        <span v-else class="text-caption font-weight-bold">{{ getClientInitials(client) }}</span>
                      </VAvatar>

                      <VTooltip location="top">
                        <template #activator="{ props: statusTipProps }">
                          <span v-if="parseInt(client.state) === 1" v-bind="statusTipProps"
                            class="position-absolute"
                            style="bottom: 0; right: 0; width: 11px; height: 11px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.18);" />
                          <span v-else v-bind="statusTipProps"
                            class="position-absolute d-inline-flex align-center justify-center"
                            style="bottom: -1px; right: -1px; width: 15px; height: 15px; border-radius: 50%; background-color: #ef4444; color: #ffffff; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.2);">
                            <VIcon icon="ri-close-line" size="10" />
                          </span>
                        </template>
                        <span>{{ parseInt(client.state) === 1 ? 'Activo' : 'Inactivo' }}</span>
                      </VTooltip>
                    </div>

                    <div class="d-flex flex-column gap-0.5 min-w-0 flex-grow-1">
                      <div
                        class="font-weight-bold text-high-emphasis text-uppercase text-body-2 cursor-pointer hover-underline text-truncate"
                        :title="client.full_name || `${client.name} ${client.surname}`" @click="showClient(client)">
                        {{ client.full_name || `${client.name} ${client.surname}` }}
                      </div>
                      <div v-if="client.address"
                        class="text-caption text-disabled text-uppercase text-truncate d-flex align-center gap-1"
                        :title="client.address">
                        <VIcon icon="ri-map-pin-line" size="12" class="flex-shrink-0" />
                        <span class="text-truncate">{{ client.address }}</span>
                      </div>
                    </div>
                  </div>
                </td>

                <!-- Identificación -->
                <td class="py-3" style="white-space: nowrap;">
                  <div class="text-caption text-disabled text-uppercase font-weight-bold"
                    style="font-size: 0.66rem; line-height: 1.2;">
                    {{ client.type_document === 2 || client.type_document === '2' ? 'RUC' : (client.type_document === 3
                      || client.type_document === '3' ? 'Pasaporte' : 'Cédula') }}
                  </div>
                  <div class="font-weight-bold text-high-emphasis font-mono text-body-2">
                    {{ client.n_document || 'Sin documento' }}
                  </div>
                </td>

                <!-- Contacto -->
                <td class="py-3">
                  <div class="d-flex flex-column gap-0.5 min-w-0">
                    <div class="text-caption text-medium-emphasis text-truncate d-flex align-center gap-1"
                      :title="client.email">
                      <VIcon icon="ri-mail-line" size="13" class="flex-shrink-0" />
                      <span class="text-truncate">{{ client.email || '-' }}</span>
                    </div>
                    <div class="text-caption text-disabled d-flex align-center gap-1 font-mono">
                      <VIcon icon="ri-phone-line" size="13" class="flex-shrink-0" />
                      <span>{{ client.phone || '-' }}</span>
                    </div>
                  </div>
                </td>

                <!-- Tipo -->
                <td style="white-space: nowrap;">
                  <div class="status-pill-clean" :class="isCompanyClient(client) ? 'status-partial' : 'status-primary'">
                    <span class="status-dot" />
                    <span>{{ isCompanyClient(client) ? 'Jurídico / Empresa' : 'Natural' }}</span>
                  </div>
                </td>

                <!-- Acciones -->
                <td class="text-center">
                  <div class="d-flex justify-center align-center gap-1">
                    <VBtn size="small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Ficha"
                      @click="showClient(client)" />

                    <VBtn v-if="can('edit_client')" size="small" color="warning" variant="tonal" icon="ri-pencil-line"
                      title="Editar Cliente" @click="editClient(client)" />

                    <!-- Menú Más Opciones -->
                    <VBtn size="small" color="secondary" variant="tonal" icon="ri-more-2-line" title="Más Opciones">
                      <VIcon icon="ri-more-2-line" size="18" />
                      <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                        <VList density="compact" class="py-1 rounded-lg elevation-3 border">
                          <VListItem prepend-icon="ri-history-line" title="Ver Historial" class="text-info text-body-2"
                            @click="showHistory(client)" />
                          <VDivider v-if="can('delete_client')" class="my-1" />
                          <VListItem v-if="can('delete_client')" prepend-icon="ri-delete-bin-6-line"
                            title="Eliminar Cliente" class="text-error text-body-2" @click="deleteClient(client)" />
                        </VList>
                      </VMenu>
                    </VBtn>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </VTable>
      </VCard>

      <!-- Paginación -->
      <VCard v-if="totalPages > 0" class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
        <div
          class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100 text-center text-sm-start">
          <div class="text-body-2 text-medium-emphasis">
            Mostrando <strong class="text-high-emphasis">{{ totalItems === 0 ? 0 : `${(currentPage - 1) * itemsPerPage + 1}–${Math.min((currentPage - 1) * itemsPerPage + clients.length, totalItems)}` }}</strong> de <strong
              class="text-high-emphasis">{{ totalItems }}</strong> clientes
          </div>
          <VPagination v-model="currentPage" :length="totalPages" :disabled="loading" rounded="circle"
            :total-visible="$vuetify.display.xs ? 4 : 7" :size="$vuetify.display.xs ? 'small' : 'default'"
            density="comfortable" color="primary" class="my-0" />
        </div>
      </VCard>
    </div>

    <!-- Diálogos -->
    <ClientFinalAddDialog v-if="isClientFinalAddDialogVisible" v-model:isDialogVisible="isClientFinalAddDialogVisible"
      @add-client-final="handleClientFinalAdded" />

    <ClientCompanyAddDialog v-if="isClientCompanyAddDialogVisible"
      v-model:isDialogVisible="isClientCompanyAddDialogVisible" @add-client-company="handleClientCompanyAdded" />

    <ClientFinalEditDialog v-if="isClientFinalEditDialogVisible"
      v-model:isDialogVisible="isClientFinalEditDialogVisible" :client-data="clientToEdit"
      @client-updated="handleClientFinalUpdated" />

    <ClientCompanyEditDialog v-if="isClientCompanyEditDialogVisible"
      v-model:isDialogVisible="isClientCompanyEditDialogVisible" :client-data="companyToEdit"
      @client-updated="handleClientCompanyUpdated" />

    <ClientShowDialog v-if="isClientShowDialogVisible" v-model:isDialogVisible="isClientShowDialogVisible"
      :client-data="clientToShow" />

    <ClientDeleteDialog v-if="deleteDialog" v-model:isDialogVisible="deleteDialog" :client-selected="clientToDelete"
      @delete-client="handleClientDeleted" />

    <SalesHistoryDialog v-model="isHistoryDialogVisible" :client-id="historyClientId" />

    <ImportData v-model:is-dialog-visible="isImportDialogVisible" default-tab="clients" @import-success="loadClients" />
  </div>
</template>
