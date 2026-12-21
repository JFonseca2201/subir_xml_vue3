<script setup>
import { ref, onMounted, watch, computed } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import WarehouseAddDialog from '@/components/inventory/config/warehouses/WarehouseAddDialog.vue'
import WarehouseEditDialog from '@/components/inventory/config/warehouses/WarehouseEditDialog.vue'
import WarehouseDeleteDialog from '@/components/inventory/config/warehouses/WarehouseDeleteDialog.vue'
import { useLoaderStore } from '@/stores/loader'

const warehouseSelected = ref(null)
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()

const list_warehouses = ref([])
const search = ref(null)
const isLoading = ref(false)

const isWarehouseAddDialogVisible = ref(false)
const isWarehouseShowDialogVisible = ref(false)
const isWarehouseEditDialogVisible = ref(false)
const isWarehouseDeleteDialogVisible = ref(false)

// Métricas computadas
const activeWarehousesCount = computed(() => {
  return list_warehouses.value.filter(w => parseInt(w.state) === 1 || w.state === 'active').length
})

const warehousesWithAddressCount = computed(() => {
  return list_warehouses.value.filter(w => !!w.address).length
})

const hasActiveFilters = computed(() => {
  return !!(search.value && search.value.trim())
})

const resetFilters = () => {
  search.value = null
  list()
}

// Búsqueda en tiempo real (debounce)
let searchTimeout = null
watch(search, () => {
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    list()
  }, 400)
})

const list = async () => {
  isLoading.value = true

  try {
    const resp = await $api("warehouses?search=" + (search.value ? search.value : ""), {
      method: "GET",
      onResponseError({ response }) {
        console.log(response._data?.error)
      },
    })

    list_warehouses.value = resp.warehouses || []
  } catch (error) {
    console.error(error)
  } finally {
    isLoading.value = false
  }
}

const editWarehouse = editWh => {
  warehouseSelected.value = editWh
  isWarehouseEditDialogVisible.value = true
}

const deleteWarehouse = delWh => {
  warehouseSelected.value = delWh
  isWarehouseDeleteDialogVisible.value = true
}

const confirmDeleteWarehouse = async warehouse => {
  let backup = list_warehouses.value
  list_warehouses.value = []
  let INDEX = backup.findIndex(wh => wh.id == warehouse.id)
  if (INDEX != -1) {
    backup.splice(INDEX, 1)
  }
  setTimeout(() => {
    list_warehouses.value = backup
  }, 50)
}

const addWarehouse = newWarehouse => {
  list_warehouses.value.unshift(newWarehouse)
  showNotification('Almacén agregado correctamente', 'success')
}

const updateWarehouse = updatedWarehouse => {
  const index = list_warehouses.value.findIndex(warehouse => warehouse.id === updatedWarehouse.id)
  if (index !== -1) {
    list_warehouses.value[index] = updatedWarehouse
    showNotification('Almacén actualizado correctamente', 'success')
  } else {
    list()
  }
}

const formatDate = date => {
  if (!date) return '-'
  const clean = String(date).split('T')[0].split(' ')[0]
  const parts = clean.split('-')
  if (parts.length === 3) {
    return `${parts[0]}/${parts[1]}/${parts[2]}`
  }
  const d = new Date(date)
  if (isNaN(d.getTime())) return date
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  
  return `${y}/${m}/${day}`
}

onMounted(() => {
  list()
})
</script>

<template>
  <div class="pa-4 pa-sm-6 warehouses-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar
            size="42"
            color="primary"
            variant="tonal"
            rounded="lg"
            class="me-3"
          >
            <VIcon
              icon="ri-store-3-line"
              size="26"
            />
          </VAvatar>
          Gestión de Almacenes
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Control de bodegas, puntos de almacenamiento de stock e inventario
        </p>
      </div>

      <!-- Botón de Acción -->
      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
        <VBtn
          color="primary"
          prepend-icon="ri-add-line"
          class="elevation-2 font-weight-bold"
          @click="isWarehouseAddDialogVisible = true"
        >
          Nuevo Almacén
        </VBtn>
      </div>
    </div>

    <!-- Barra de Métricas Rápidas (KPIs) -->
    <VRow
      class="mb-4 d-none d-sm-flex"
      dense
    >
      <VCol
        cols="12"
        sm="4"
      >
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar
            size="46"
            color="primary"
            variant="tonal"
            rounded="lg"
          >
            <VIcon
              icon="ri-building-line"
              size="24"
            />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Total Almacenes Registrados
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis">
              {{ list_warehouses.length }} <span class="text-caption text-disabled font-weight-regular">en sistema</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol
        cols="12"
        sm="4"
      >
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar
            size="46"
            color="success"
            variant="tonal"
            rounded="lg"
          >
            <VIcon
              icon="ri-checkbox-circle-line"
              size="24"
            />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Almacenes Operativos
            </div>
            <div class="text-h6 font-weight-bold text-success">
              {{ activeWarehousesCount }} <span class="text-caption text-disabled font-weight-regular">activos</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol
        cols="12"
        sm="4"
      >
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar
            size="46"
            color="warning"
            variant="tonal"
            rounded="lg"
          >
            <VIcon
              icon="ri-map-pin-line"
              size="24"
            />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Con Dirección Localizada
            </div>
            <div class="text-h6 font-weight-bold text-warning">
              {{ warehousesWithAddressCount }} <span class="text-caption text-disabled font-weight-regular">almacenes</span>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Filtros y Búsqueda -->
    <VCard class="rounded-xl border elevation-0 mb-5 bg-surface">
      <VCardText class="pa-4">
        <div class="d-flex align-center justify-space-between mb-3">
          <div class="d-flex align-center gap-2 text-subtitle-2 font-weight-bold text-high-emphasis">
            <VIcon
              icon="ri-filter-3-line"
              size="18"
              color="primary"
            />
            <span>Filtros de Búsqueda</span>
          </div>

          <VBtn
            variant="text"
            color="error"
            size="small"
            prepend-icon="ri-filter-off-line"
            class="font-weight-semibold"
            @click="resetFilters"
          >
            Limpiar Filtros
          </VBtn>
        </div>

        <VRow
          dense
          class="gap-y-3"
        >
          <VCol cols="12">
            <VTextField
              v-model="search"
              label="Buscar almacén"
              placeholder="Nombre, dirección o referencia..."
              prepend-inner-icon="ri-search-2-line"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              clearable
              color="primary"
              :loading="isLoading"
            />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- ESTADO DE CARGA -->
    <div v-if="isLoading">
      <!-- Loading móvil -->
      <div class="d-md-none d-flex flex-column gap-3">
        <div
          v-for="n in 4"
          :key="n"
          class="mobile-warehouse-card"
        >
          <div class="d-flex justify-space-between align-center pb-2 border-b mb-2">
            <div
              class="shimmer-line w-25"
              style="height: 14px;"
            />
            <div
              class="shimmer-button rounded"
              style="width: 70px; height: 26px;"
            />
          </div>
          <div class="d-flex align-center gap-3 mb-2">
            <div
              class="shimmer-avatar rounded-lg"
              style="width: 40px; height: 40px;"
            />
            <div class="flex-grow-1">
              <div
                class="shimmer-line w-50 mb-1"
                style="height: 16px;"
              />
              <div
                class="shimmer-line w-30"
                style="height: 12px;"
              />
            </div>
          </div>
          <div class="pt-2 border-t d-flex justify-end">
            <div
              class="shimmer-chip"
              style="width: 80px;"
            />
          </div>
        </div>
      </div>

      <!-- Loading desktop -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable>
          <tbody>
            <tr
              v-for="n in 5"
              :key="n"
              class="skeleton-row align-middle"
            >
              <td
                class="py-3"
                style="width: 34%;"
              >
                <div class="d-flex align-center gap-3">
                  <div
                    class="shimmer-circle flex-shrink-0"
                    style="width: 38px; height: 38px; border-radius: 50%;"
                  />
                  <div class="flex-grow-1">
                    <div class="shimmer-line w-70 mb-1.5" />
                    <div class="shimmer-line w-40" />
                  </div>
                </div>
              </td>
              <td
                class="py-3"
                style="width: 38%;"
              >
                <div class="shimmer-line w-75" />
              </td>
              <td
                class="py-3"
                style="width: 15%;"
              >
                <div class="shimmer-line w-60" />
              </td>
              <td
                class="py-3 text-center"
                style="width: 13%;"
              >
                <div class="d-flex justify-center gap-1">
                  <div class="shimmer-button rounded" />
                  <div class="shimmer-button rounded" />
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCard>
    </div>

    <!-- ESTADO VACÍO -->
    <VCard
      v-else-if="!list_warehouses || list_warehouses.length === 0"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4"
    >
      <VAvatar
        size="76"
        color="primary"
        variant="tonal"
        class="mb-4"
      >
        <VIcon
          size="38"
          icon="ri-store-3-line"
        />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron almacenes
      </h3>
      <p
        class="text-body-1 text-medium-emphasis mb-5 mx-auto"
        style="max-width: 480px;"
      >
        Intenta ajustar los criterios de búsqueda o registra un nuevo almacén en el sistema.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn
          v-if="hasActiveFilters"
          variant="outlined"
          color="secondary"
          prepend-icon="ri-filter-off-line"
          @click="resetFilters"
        >
          Restablecer Filtros
        </VBtn>
        <VBtn
          color="primary"
          prepend-icon="ri-add-line"
          @click="isWarehouseAddDialogVisible = true"
        >
          Nuevo Almacén
        </VBtn>
      </div>
    </VCard>

    <!-- LISTA DE ALMACENES -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4">
        <div
          v-for="warehouse in list_warehouses"
          :key="warehouse.id"
          class="mobile-warehouse-card"
        >
          <!-- Fila Superior: ID, Fecha y Acciones -->
          <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
            <div class="d-flex align-center gap-2">
              <span class="text-caption font-weight-bold text-disabled">#{{ warehouse.id }}</span>
              <span class="text-caption text-medium-emphasis">
                {{ formatDate(warehouse.created_at) }}
              </span>
            </div>
            <div class="d-flex align-center gap-1">
              <VBtn
                size="small"
                color="warning"
                variant="tonal"
                icon="ri-pencil-line"
                title="Editar Almacén"
                @click="editWarehouse(warehouse)"
              />
              <VBtn
                size="small"
                color="error"
                variant="tonal"
                icon="ri-delete-bin-line"
                title="Eliminar Almacén"
                @click="deleteWarehouse(warehouse)"
              />
            </div>
          </div>

          <!-- Fila Central: Almacén y Dirección -->
          <div class="d-flex align-start gap-3 mb-2">
            <VAvatar
              color="primary"
              variant="tonal"
              size="40"
              rounded="circle"
              class="elevation-0 mt-0.5"
            >
              <VIcon
                icon="ri-store-3-line"
                size="22"
              />
            </VAvatar>
            <div class="min-w-0 flex-grow-1">
              <div class="font-weight-bold text-high-emphasis text-uppercase text-body-1 text-truncate">
                {{ warehouse.name }}
              </div>
              <div class="d-flex align-center gap-1 text-caption text-medium-emphasis mt-0.5">
                <VIcon
                  icon="ri-map-pin-line"
                  size="14"
                  class="text-disabled flex-shrink-0"
                />
                <span class="text-truncate">{{ warehouse.address || 'Sin dirección registrada' }}</span>
              </div>
            </div>
          </div>

          <!-- Fila Inferior: Estado -->
          <div class="pt-2 border-t d-flex align-center justify-end">
            <div
              class="status-pill-clean"
              :class="parseInt(warehouse.state) === 1 || warehouse.state === 'active' ? 'status-paid' : 'status-pending'"
            >
              <span class="status-dot" />
              <span>{{ parseInt(warehouse.state) === 1 || warehouse.state === 'active' ? 'Activo' : 'Inactivo' }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- VISTA DESKTOP: TABLA (d-none d-md-block) -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable
          hover
          class="warehouses-modern-table overflow-x-auto"
        >
          <thead>
            <tr class="bg-grey-lighten-5">
              <th
                class="text-left font-weight-bold text-uppercase py-3"
                style="width: 34%;"
              >
                Almacén
              </th>
              <th
                class="text-left font-weight-bold text-uppercase py-3"
                style="width: 38%;"
              >
                Dirección
              </th>
              <th
                class="text-left font-weight-bold text-uppercase py-3"
                style="width: 15%;"
              >
                Fecha Reg.
              </th>
              <th
                class="text-center font-weight-bold text-uppercase py-3"
                style="width: 13%;"
              >
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="warehouse in list_warehouses"
              :key="warehouse.id"
              class="warehouse-table-row"
            >
              <!-- Almacén con ícono circular e indicador de estado -->
              <td class="py-3">
                <div class="d-flex align-center gap-3 min-w-0">
                  <div class="position-relative d-inline-flex align-center justify-center flex-shrink-0">
                    <VAvatar
                      color="primary"
                      variant="tonal"
                      size="38"
                      rounded="circle"
                      class="elevation-0"
                    >
                      <VIcon
                        icon="ri-store-3-line"
                        size="20"
                      />
                    </VAvatar>
                    <VTooltip location="top">
                      <template #activator="{ props: tipProps }">
                        <span
                          v-if="parseInt(warehouse.state) === 1 || warehouse.state === 'active'"
                          v-bind="tipProps"
                          class="position-absolute"
                          style="bottom: 0; right: 0; width: 11px; height: 11px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.18);"
                        />
                        <span
                          v-else
                          v-bind="tipProps"
                          class="position-absolute d-inline-flex align-center justify-center"
                          style="bottom: -1px; right: -1px; width: 15px; height: 15px; border-radius: 50%; background-color: #ef4444; color: #fff; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.2);"
                        >
                          <VIcon
                            icon="ri-close-line"
                            size="10"
                          />
                        </span>
                      </template>
                      <span>{{ parseInt(warehouse.state) === 1 || warehouse.state === 'active' ? 'Activo' : 'Inactivo' }}</span>
                    </VTooltip>
                  </div>
                  <div class="min-w-0 flex-grow-1">
                    <div
                      class="font-weight-bold text-high-emphasis text-uppercase text-body-2 text-truncate"
                      :title="warehouse.name"
                    >
                      {{ warehouse.name }}
                    </div>
                  </div>
                </div>
              </td>

              <!-- Dirección (Texto limpio sin vchip) -->
              <td class="py-3">
                <div class="d-flex align-center gap-1.5 text-medium-emphasis text-body-2 min-w-0">
                  <VIcon
                    icon="ri-map-pin-line"
                    size="16"
                    class="text-disabled flex-shrink-0"
                  />
                  <span
                    class="text-truncate"
                    :title="warehouse.address"
                  >
                    {{ warehouse.address || 'Sin dirección registrada' }}
                  </span>
                </div>
              </td>

              <!-- Fecha -->
              <td
                class="py-3"
                style="white-space: nowrap;"
              >
                <span class="text-caption text-medium-emphasis">
                  {{ formatDate(warehouse.created_at) }}
                </span>
              </td>

              <!-- Acciones -->
              <td class="text-center">
                <div class="d-flex justify-center align-center gap-1">
                  <VBtn
                    size="small"
                    color="warning"
                    variant="tonal"
                    icon="ri-pencil-line"
                    title="Editar Almacén"
                    @click="editWarehouse(warehouse)"
                  />
                  <VBtn
                    size="small"
                    color="error"
                    variant="tonal"
                    icon="ri-delete-bin-line"
                    title="Eliminar Almacén"
                    @click="deleteWarehouse(warehouse)"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCard>

      <!-- Resumen -->
      <VCard class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
        <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100">
          <div class="text-body-2 text-medium-emphasis">
            Mostrando <strong class="text-high-emphasis">{{ list_warehouses.length }}</strong> almacenes registrados
          </div>
        </div>
      </VCard>
    </div>

    <!-- DIÁLOGOS -->
    <WarehouseAddDialog
      v-model:isDialogVisible="isWarehouseAddDialogVisible"
      @add-warehouse="addWarehouse"
    />
    <WarehouseEditDialog
      v-if="isWarehouseEditDialogVisible"
      v-model:isDialogVisible="isWarehouseEditDialogVisible"
      :warehouse-selected="warehouseSelected"
      @update-warehouse="updateWarehouse"
    />
    <WarehouseDeleteDialog
      v-if="isWarehouseDeleteDialogVisible"
      v-model:isDialogVisible="isWarehouseDeleteDialogVisible"
      :warehouse-selected="warehouseSelected"
      @delete-warehouse="confirmDeleteWarehouse"
    />
  </div>
</template>
