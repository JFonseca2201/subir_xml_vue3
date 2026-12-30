<script setup>
import { ref, onMounted, onActivated, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { $api } from '@/utils/api'
import { formatShortSequenceNumber } from '@/utils/documentFormatters'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { useLoaderStore } from '@/stores/loader'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import StandardSkeleton from '@/components/common/StandardSkeleton.vue'
import ReturnDeleteDialog from '@/components/inventory/returns/ReturnDeleteDialog.vue'
import ReturnDetailDialog from '@/components/inventory/returns/ReturnDetailDialog.vue'

const router = useRouter()
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()

const formatReturnNumber = (num, fallbackId = null) => formatShortSequenceNumber(num, fallbackId, 'S/N')
const formatSaleOriginNumber = num => formatShortSequenceNumber(num, null, '-')

const loading = ref(true)
const isInitialLoadDone = ref(false)
const returns = ref([])

const selectedReturn = ref(null)
const isViewDialogVisible = ref(false)
const viewLoading = ref(false)

const showDeleteDialog = ref(false)
const returnToDelete = ref(null)
const deleteLoading = ref(false)

const searchForm = ref({
  search: null,
  type: null,
  start_date: null,
  end_date: null,
})

const typeOptions = [
  { title: 'Todos los tipos', value: 'all' },
  { title: 'Total', value: 'total' },
  { title: 'Parcial', value: 'partial' },
]

const currentPage = ref(1)
const itemsPerPage = ref(15)
const totalItems = ref(0)
const totalPages = ref(0)

const loadReturns = async (silent = false) => {
  if (silent !== true || returns.value.length === 0) {
    loading.value = true
  }
  try {
    const params = {
      page: currentPage.value,
      ...searchForm.value,
    }

    Object.keys(params).forEach(key => {
      if (params[key] === null || params[key] === '' || params[key] === 'all') {
        delete params[key]
      }
    })

    const response = await $api('returns', { params })

    const extractArray = (res, key) => {
      if (Array.isArray(res)) return res
      if (res?.[key] && Array.isArray(res[key])) return res[key]
      if (res?.[key]?.data && Array.isArray(res[key].data)) return res[key].data
      if (res?.data && Array.isArray(res.data)) return res.data
      if (res?.data?.data && Array.isArray(res.data.data)) return res.data.data

      return []
    }

    returns.value = extractArray(response, 'returns')

    const paginator = response?.data?.data ? response.data : (response?.data || response?.returns || response || {})

    totalItems.value = paginator.total || returns.value.length || 0
    totalPages.value = paginator.last_page || 1
  } catch (error) {
    console.error('Error al cargar devoluciones:', error)
  } finally {
    loading.value = false
    isInitialLoadDone.value = true
  }
}

const viewReturn = async returnItem => {
  viewLoading.value = true
  selectedReturn.value = null
  isViewDialogVisible.value = true
  try {
    const response = await $api(`returns/${returnItem.id}`)
    if (response?.success || response?.data) {
      selectedReturn.value = response.data || response
    } else {
      showNotification('Error al cargar los detalles de la devolución', 'error')
      isViewDialogVisible.value = false
    }
  } catch (error) {
    console.error('Error al cargar devolución:', error)
    showNotification('Error al cargar los detalles de la devolución', 'error')
    isViewDialogVisible.value = false
  } finally {
    viewLoading.value = false
  }
}

const deleteReturn = returnItem => {
  returnToDelete.value = returnItem
  showDeleteDialog.value = true
}

const confirmDeleteReturn = async () => {
  if (!returnToDelete.value) return
  deleteLoading.value = true
  try {
    const response = await $api(`returns/${returnToDelete.value.id}`, {
      method: 'DELETE',
    })

    if (response?.success || response?.message) {
      showNotification('Devolución eliminada exitosamente', 'success')
      showDeleteDialog.value = false
      returnToDelete.value = null
      loadReturns()
    } else {
      showNotification('Error al eliminar la devolución', 'error')
    }
  } catch (error) {
    console.error('Error al eliminar devolución:', error)
    showNotification('Error al eliminar la devolución', 'error')
  } finally {
    deleteLoading.value = false
  }
}

const clearSearch = () => {
  searchForm.value = {
    search: null,
    type: null,
    start_date: null,
    end_date: null,
  }
  currentPage.value = 1
  loadReturns()
}

const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

const formatDate = dateString => {
  if (!dateString) return '-'
  try {
    const cleanDate = String(dateString).split('T')[0].split(' ')[0]
    const parts = cleanDate.split('-')
    if (parts.length === 3) {
      const [year, month, day] = parts

      return `${year}/${month.padStart(2, '0')}/${day.padStart(2, '0')}`
    }

    const d = new Date(dateString)
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const year = d.getFullYear()

      return `${year}/${month}/${day}`
    }
  } catch (e) {
    console.error('Error formatting date:', e)
  }

  return dateString
}

// Métricas computadas y filtros
const totalRefundedInPage = computed(() => {
  return returns.value.reduce((acc, r) => acc + (parseFloat(r.refund_amount) || 0), 0)
})

const totalReturnsTypeCount = computed(() => {
  return returns.value.filter(r => r.type === 'total').length
})

const hasActiveFilters = computed(() => {
  return !!(
    (searchForm.value.search && searchForm.value.search.trim()) ||
    (searchForm.value.type && searchForm.value.type !== 'all') ||
    searchForm.value.start_date ||
    searchForm.value.end_date
  )
})

const resetFilters = () => {
  clearSearch()
}

watch(currentPage, () => {
  loadReturns()
})

watch(
  () => [searchForm.value.type, searchForm.value.start_date, searchForm.value.end_date],
  () => {
    currentPage.value = 1
    loadReturns()
  },
)

// Búsqueda en tiempo real (debounce)
let searchTimeout = null
watch(() => searchForm.value.search, () => {
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    currentPage.value = 1
    loadReturns()
  }, 400)
})

let isFirstActivation = true

onMounted(() => {
  loadReturns()
})

onActivated(() => {
  if (isFirstActivation) {
    isFirstActivation = false

    return
  }
  loadReturns(true)
})
</script>

<template>
  <div class="pa-4 pa-sm-6 returns-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar size="42" color="error" variant="tonal" rounded="lg" class="me-3">
            <VIcon icon="ri-arrow-go-back-line" size="26" />
          </VAvatar>
          Devoluciones y Reembolsos
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Control de notas de crédito, reintegro de productos y devolución de importes
        </p>
      </div>

      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn color="primary" prepend-icon="ri-add-line" to="/returns/add" size="default"
          class="elevation-1 font-weight-bold">
          Nueva Devolución
        </VBtn>
      </div>
    </div>

    <!-- Barra de Métricas Rápidas (KPIs) -->
    <VRow class="mb-4 d-none d-sm-flex" dense>
      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar size="46" color="primary" variant="tonal" rounded="lg">
            <VIcon icon="ri-file-list-3-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Total Devoluciones
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis">
              {{ totalItems }} <span class="text-caption text-disabled font-weight-regular">&nbsp; en historial</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar size="46" color="error" variant="tonal" rounded="lg">
            <VIcon icon="ri-money-dollar-circle-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Total Reembolsado (Pág.)
            </div>
            <div class="text-h6 font-weight-bold text-error font-mono">
              ${{ totalRefundedInPage.toFixed(2) }}
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar size="46" color="warning" variant="tonal" rounded="lg">
            <VIcon icon="ri-restart-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Devoluciones Totales
            </div>
            <div class="text-h6 font-weight-bold text-warning">
              {{ totalReturnsTypeCount }} <span class="text-caption text-disabled font-weight-regular">&nbsp; anulación
                total</span>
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
            <VIcon icon="ri-filter-3-line" size="18" color="primary" />
            <span>Filtros de Búsqueda</span>
          </div>

          <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line" class="font-weight-semibold"
            @click="resetFilters">
            Limpiar Filtros
          </VBtn>
        </div>

        <VRow dense class="gap-y-3">
          <VCol cols="12" md="6">
            <VTextField v-model="searchForm.search" label="Buscar devolución"
              placeholder="Número de devolución, venta original o motivo..." prepend-inner-icon="ri-search-2-line"
              variant="outlined" density="comfortable" hide-details="auto" clearable color="primary" :loading="loading"
              @click:clear="clearSearch" />
          </VCol>

          <VCol cols="12" sm="6" md="3">
            <VSelect v-model="searchForm.type" :items="typeOptions" item-title="title" item-value="value"
              label="Tipo de Devolución" placeholder="Todos los tipos" prepend-inner-icon="ri-toggle-line"
              variant="outlined" density="comfortable" hide-details="auto" clearable color="primary" />
          </VCol>

          <VCol cols="12" sm="6" md="3">
            <DateRangePicker v-model:start-date="searchForm.start_date" v-model:end-date="searchForm.end_date"
              label="Rango de fechas" placeholder="Seleccionar rango..." />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- ESTADO VACÍO (Solo si no está cargando y no hay devoluciones) -->
    <VCard v-if="!loading && isInitialLoadDone && (!returns || returns.length === 0)"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4">
      <VAvatar size="76" color="primary" variant="tonal" class="mb-4">
        <VIcon size="38" icon="ri-arrow-go-back-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron devoluciones
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-5 mx-auto" style="max-width: 480px;">
        Intenta ajustar los criterios de búsqueda o emite una nueva devolución para reintegrar productos.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn v-if="hasActiveFilters" variant="outlined" color="secondary" prepend-icon="ri-filter-off-line"
          @click="resetFilters">
          Restablecer Filtros
        </VBtn>
        <VBtn color="primary" prepend-icon="ri-add-line" to="/returns/add">
          Nueva Devolución
        </VBtn>
      </div>
    </VCard>

    <!-- LISTADO DE DEVOLUCIONES (MÓVIL Y ESCRITORIO CON SKELETON INTEGRADO) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4 mobile-card-list-container">
        <!-- Skeleton Móvil mientras carga -->
        <template v-if="loading">
          <VCard v-for="n in 4" :key="'mob-skel-ret-' + n" class="mobile-return-card elevation-0 pa-4">
            <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
              <div class="shimmer-line" style="width: 90px; height: 16px;" />
              <div class="d-flex gap-1">
                <div class="shimmer-button rounded" style="width: 28px; height: 28px;" />
                <div class="shimmer-button rounded" style="width: 28px; height: 28px;" />
              </div>
            </div>
            <div class="shimmer-line w-50 mb-2" style="height: 14px;" />
            <div class="shimmer-line w-100 mb-2" style="height: 18px;" />
            <div class="d-flex justify-space-between pt-2 border-t">
              <div class="shimmer-line" style="width: 80px; height: 16px;" />
              <div class="shimmer-chip" style="width: 60px; height: 24px;" />
            </div>
          </VCard>
        </template>

        <!-- Tarjetas reales de devoluciones -->
        <template v-else>
          <VCard v-for="(item, index) in returns" :key="'mob-ret-' + (item?.id || index)"
            class="mobile-return-card elevation-0">
            <!-- Cabecera Móvil: N° Devolución + Fecha + Acciones Rápidas -->
            <div class="d-flex align-center justify-space-between gap-2 mb-2 pb-2 border-b">
              <div class="d-flex align-center gap-1.5 min-w-0">
                <span class="service-doc-label" :class="{ 'is-canceled': item.status === 'canceled' }">
                  Devolución
                </span>
                <span class="service-doc-code"
                  :class="{ 'is-canceled': item.status === 'canceled' }"
                  @click="viewReturn(item)">
                  {{ formatReturnNumber(item.return_number, item.id) }}
                </span>
                <span class="text-caption text-disabled">•</span>
                <span class="text-caption text-medium-emphasis text-no-wrap">
                  {{ formatDate(item.created_at || item.date) }}
                </span>
              </div>

              <!-- Botones de Acción Móvil -->
              <div class="d-flex align-center gap-1 flex-shrink-0 listing-item-actions">
                <VBtn size="x-small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Detalle"
                  @click="viewReturn(item)" />
                <VBtn size="x-small" color="error" variant="tonal" icon="ri-delete-bin-line" title="Eliminar Devolución"
                  @click="deleteReturn(item)" />
              </div>
            </div>

            <!-- Venta Origen y Motivo -->
            <div class="mb-2">
              <div v-if="item.sale?.document_number" class="text-caption text-medium-emphasis mb-1">
                Venta Origen: <strong class="service-doc-code-muted">{{ formatSaleOriginNumber(item.sale.document_number) }}</strong>
              </div>
              <div class="text-body-2 text-high-emphasis">
                {{ item.reason || 'Sin motivo especificado' }}
              </div>
            </div>

            <!-- Pie Móvil: Total Reembolsado y Tipo -->
            <div class="d-flex align-center justify-space-between pt-1.5 border-t">
              <div>
                <span class="text-caption text-disabled me-1">Reembolso:</span>
                <span class="font-mono font-weight-bold text-body-1 text-high-emphasis">
                  {{ formatCurrency(item.refund_amount) }}
                </span>
              </div>

              <VChip :color="item.type === 'total' ? 'error' : 'warning'" variant="tonal" size="small"
                class="font-weight-semibold text-uppercase">
                {{ item.type === 'total' ? 'Total' : 'Parcial' }}
              </VChip>
            </div>
          </VCard>
        </template>
      </div>

      <!-- VISTA ESCRITORIO: TABLA MODERNA (d-none d-md-block) -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable hover class="returns-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3"
                style="width: 150px; min-width: 140px; white-space: nowrap;">
                Devolución
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3"
                style="width: 150px; min-width: 140px; white-space: nowrap;">
                Venta Orig.
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3"
                style="width: 145px; min-width: 140px; white-space: nowrap;">
                Fecha
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 260px;">
                Motivo / Causa
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3"
                style="width: 110px; min-width: 100px; white-space: nowrap;">
                Reembolso
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3"
                style="width: 130px; min-width: 120px; white-space: nowrap;">
                Tipo
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3"
                style="width: 130px; min-width: 120px; white-space: nowrap;">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-if="loading">
              <tr v-for="n in 5" :key="'skel-ret-row-' + n" class="skeleton-row align-middle">
                <td class="py-4" style="width: 150px;">
                  <div class="shimmer-line" style="width: 90px; height: 16px;" />
                </td>
                <td class="py-4" style="width: 150px;">
                  <div class="shimmer-line" style="width: 90px; height: 16px;" />
                </td>
                <td class="py-4" style="width: 145px;">
                  <div class="shimmer-line" style="width: 95px; height: 14px;" />
                </td>
                <td class="py-4">
                  <div class="shimmer-line w-75" style="height: 14px;" />
                </td>
                <td class="text-right py-4" style="width: 110px;">
                  <div class="shimmer-line ms-auto" style="width: 65px; height: 16px;" />
                </td>
                <td class="text-center py-4" style="width: 130px;">
                  <div class="shimmer-chip mx-auto" style="width: 70px; height: 24px;" />
                </td>
                <td class="text-center py-4" style="width: 130px;">
                  <div class="d-flex justify-center align-center gap-1">
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                  </div>
                </td>
              </tr>
            </template>
            <template v-else>
              <tr v-for="(item, index) in returns" :key="item?.id || index" class="return-table-row">
                <!-- N° Devolución -->
                <td class="py-3" style="white-space: nowrap;">
                  <div class="service-doc-cell">
                    <span class="service-doc-label" :class="{ 'is-canceled': item.status === 'canceled' }">
                      Devolución
                    </span>
                    <div class="service-doc-code"
                      :class="{ 'is-canceled': item.status === 'canceled' }"
                      @click="viewReturn(item)">
                      {{ formatReturnNumber(item.return_number, item.id) }}
                    </div>
                  </div>
                </td>

                <!-- Venta Origen -->
                <td class="py-3" style="white-space: nowrap;">
                  <span v-if="item.sale?.document_number"
                    class="service-doc-code-muted">
                    {{ formatSaleOriginNumber(item.sale.document_number) }}
                  </span>
                  <span v-else class="text-disabled">—</span>
                </td>

                <!-- Fecha -->
                <td class="py-3" style="white-space: nowrap;">
                  <div class="d-flex align-center text-body-2 text-medium-emphasis text-no-wrap"
                    style="white-space: nowrap;">
                    <VIcon icon="ri-calendar-line" size="16" color="medium-emphasis" class="me-1 flex-shrink-0" />
                    <span class="text-no-wrap font-weight-medium" style="white-space: nowrap;">{{
                      formatDate(item.created_at || item.date) }}</span>
                  </div>
                </td>

                <!-- Motivo -->
                <td class="py-3">
                  <div class="text-body-2 text-high-emphasis text-truncate" style="max-width: 280px;"
                    :title="item.reason">
                    {{ item.reason || 'Sin motivo especificado' }}
                  </div>
                </td>

                <!-- Reembolso -->
                <td class="text-right py-3" style="white-space: nowrap;">
                  <span class="font-mono font-weight-bold text-body-1 text-high-emphasis">
                    {{ formatCurrency(item.refund_amount) }}
                  </span>
                </td>

                <!-- Tipo -->
                <td class="text-center py-3" style="white-space: nowrap;">
                  <VChip :color="item.type === 'total' ? 'error' : 'warning'" variant="tonal" size="small"
                    class="font-weight-semibold text-uppercase">
                    {{ item.type === 'total' ? 'Total' : 'Parcial' }}
                  </VChip>
                </td>

                <!-- Acciones -->
                <td class="text-center py-3">
                  <div class="d-flex justify-center align-center gap-1">
                    <!-- Ver detalle -->
                    <VBtn size="small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Detalle"
                      @click="viewReturn(item)" />

                    <!-- Eliminar -->
                    <VBtn size="small" color="error" variant="tonal" icon="ri-delete-bin-line"
                      title="Eliminar Devolución" @click="deleteReturn(item)" />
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
            Mostrando <strong class="text-high-emphasis">{{ returns.length > 0 ? `${(currentPage - 1) * itemsPerPage + 1}–${(currentPage - 1) * itemsPerPage + returns.length}` : 0 }}</strong> de <strong
              class="text-high-emphasis">{{ totalItems }}</strong> devoluciones
          </div>
          <VPagination v-model="currentPage" :length="totalPages" :disabled="loading" rounded="circle"
            :total-visible="$vuetify.display.xs ? 4 : 7" :size="$vuetify.display.xs ? 'small' : 'default'"
            density="comfortable" color="primary" class="my-0" />
        </div>
      </VCard>
    </div>

    <!-- Dialog de Detalles de Devolución -->
    <ReturnDetailDialog
      v-model="isViewDialogVisible"
      :return-item="selectedReturn"
      :loading="viewLoading"
      :format-date="formatDate"
      :format-currency="formatCurrency"
    />

    <!-- Dialog de Confirmación de Eliminación -->
    <ReturnDeleteDialog
      v-model="showDeleteDialog"
      :return-item="returnToDelete"
      :loading="deleteLoading"
      @confirm="confirmDeleteReturn"
    />
  </div>
</template>

