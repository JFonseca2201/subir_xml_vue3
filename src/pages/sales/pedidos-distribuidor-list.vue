<script setup>
import { ref, onMounted, onActivated, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { $api, getApiBaseUrl } from '@/utils/api'
import { formatShortSequenceNumber } from '@/utils/documentFormatters'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { useLoaderStore } from '@/stores/loader'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import StandardSkeleton from '@/components/common/StandardSkeleton.vue'
import PedidoDeleteDialog from '@/components/inventory/sales/PedidoDeleteDialog.vue'
import PedidoDetailDialog from '@/components/inventory/sales/PedidoDetailDialog.vue'
import PedidoRepuestosHistoryDialog from '@/components/inventory/sales/PedidoRepuestosHistoryDialog.vue'
import Swal from 'sweetalert2'

const router = useRouter()
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()

const formatPedidoNumber = id => formatShortSequenceNumber(id, null, 'S/N')

const loading = ref(true)
const isInitialLoadDone = ref(false)
const pedidos = ref([])
const search = ref('')

const statusOptions = [
  { value: 'all', label: 'Todos los estados', color: 'primary', icon: 'ri-apps-line' },
  { value: 'draft', label: 'Borrador', color: 'secondary', icon: 'ri-file-edit-line' },
  { value: 'pendiente', label: 'Pendiente', color: 'warning', icon: 'ri-time-line' },
  { value: 'por_confirmar', label: 'Por Confirmar', color: 'info', icon: 'ri-checkbox-circle-line' },
  { value: 'completado', label: 'Completado', color: 'success', icon: 'ri-check-line' },
  { value: 'cancelado', label: 'Cancelado', color: 'error', icon: 'ri-close-circle-line' },
]

const selectedStatus = ref('all')
const startDate = ref(null)
const endDate = ref(null)

// Métricas computadas y filtros
const completedCount = computed(() => {
  return pedidos.value.filter(p => p.estado === 'completado').length
})

const pendingCount = computed(() => {
  return pedidos.value.filter(p => p.estado === 'pendiente' || p.estado === 'por_confirmar').length
})

const filteredPedidos = computed(() => {
  let list = pedidos.value
  if (selectedStatus.value && selectedStatus.value !== 'all') {
    list = list.filter(p => p.estado === selectedStatus.value)
  }

  return list
})

const hasActiveFilters = computed(() => {
  return !!(
    (search.value && search.value.trim()) ||
    (selectedStatus.value && selectedStatus.value !== 'all') ||
    startDate.value ||
    endDate.value
  )
})

const resetFiltersClean = () => {
  search.value = ''
  selectedStatus.value = 'all'
  startDate.value = null
  endDate.value = null
  currentPage.value = 1
  loadPedidos()
}

// Paginación
const currentPage = ref(1)
const totalItems = ref(0)
const totalPages = ref(0)

// Modal de Detalles
const isViewDialogVisible = ref(false)
const selectedPedido = ref(null)
const viewLoading = ref(false)

// Modal Confirmar Eliminación
const showDeleteDialog = ref(false)
const pedidoToDelete = ref(null)
const deleteLoading = ref(false)

const loadPedidos = async (silent = false) => {
  if (silent !== true || pedidos.value.length === 0) {
    loading.value = true
  }
  try {
    const params = {
      page: currentPage.value,
      search: search.value,
      status: selectedStatus.value !== 'all' ? selectedStatus.value : undefined,
      start_date: startDate.value || undefined,
      end_date: endDate.value || undefined,
    }

    // Limpiar vacíos
    if (!params.search) {
      delete params.search
    }
    if (!params.status) {
      delete params.status
    }
    if (!params.start_date) {
      delete params.start_date
    }
    if (!params.end_date) {
      delete params.end_date
    }

    const response = await $api('pedidos-distribuidor', { params })

    if (response.success || response.status === 200) {
      const paginator = response.data || {}

      pedidos.value = paginator.data || []
      totalItems.value = paginator.total || pedidos.value.length || 0
      totalPages.value = paginator.last_page || 1
    } else {
      pedidos.value = []
    }
  } catch (error) {
    console.error('Error al cargar pedidos:', error)
  } finally {
    loading.value = false
    isInitialLoadDone.value = true
  }
}

const clearSearch = () => {
  search.value = ''
  currentPage.value = 1
  loadPedidos()
}

// Helpers de Formateo
const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

const formatDate = dateString => {
  if (!dateString) return '-'
  const date = new Date(dateString)
  if (isNaN(date.getTime())) return dateString
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${year}/${month}/${day} ${hours}:${minutes}`
}

const formatShortDate = dateString => {
  if (!dateString) return '-'
  const cleanDateStr = dateString.split(' ')[0].split('T')[0]
  const parts = cleanDateStr.split('-')
  if (parts.length === 3) {
    return `${parts[0]}/${parts[1]}/${parts[2]}`
  }
  const date = new Date(dateString)
  if (isNaN(date.getTime())) return dateString
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()

  return `${year}/${month}/${day}`
}

const getStatusInfo = status => {
  const map = {
    draft: { color: 'secondary', text: 'Borrador', icon: 'ri-file-edit-line' },
    pendiente: { color: 'warning', text: 'Pendiente', icon: 'ri-time-line' },
    por_confirmar: { color: 'info', text: 'Por Confirmar', icon: 'ri-checkbox-circle-line' },
    completado: { color: 'success', text: 'Completado', icon: 'ri-check-line' },
    cancelado: { color: 'error', text: 'Cancelado', icon: 'ri-close-circle-line' },
  }

  return map[status] || { color: 'grey', text: status, icon: 'ri-question-line' }
}

const getStatusClass = status => {
  const map = {
    completado: 'status-paid',
    pendiente: 'status-partial',
    por_confirmar: 'status-transfer',
    draft: 'status-canceled',
    cancelado: 'status-pending',
  }

  return map[status] || 'status-canceled'
}

const viewPedidoDetails = async pedido => {
  try {
    viewLoading.value = true

    const response = await $api(`pedidos-distribuidor/${pedido.id}`)
    if (response.success || response.status === 200) {
      selectedPedido.value = response.data
      isViewDialogVisible.value = true
    } else {
      showNotification('Error al obtener detalles del pedido', 'error')
    }
  } catch (error) {
    console.error('Error al ver pedido:', error)
    showNotification('Error al obtener detalles del pedido', 'error')
  } finally {
    viewLoading.value = false
  }
}

const generateSinglePDF = pedido => {
  const token = localStorage.getItem('token')
  const apiBaseUrl = getApiBaseUrl().replace(/\/$/, '')
  const pdfUrl = `${apiBaseUrl}/pedidos-distribuidor/${pedido.id}/pdf?token=${token}`

  const printWindow = window.open(pdfUrl, '_blank')
  if (printWindow) {
    printWindow.focus()
    showNotification('PDF cargado exitosamente', 'success')
  } else {
    showNotification('Permite las ventanas emergentes para abrir el PDF', 'warning')
  }
}

const printPedido = pedidoId => {
  try {
    const token = localStorage.getItem('token')
    const apiBaseUrl = getApiBaseUrl().replace(/\/$/, '')
    const pdfUrl = `${apiBaseUrl}/pedidos-distribuidor/${pedidoId}/pdf?token=${token}&print=true`

    const printWindow = window.open(pdfUrl, '_blank')
    if (printWindow) {
      printWindow.focus()
      showNotification('Previsualización de impresión cargada', 'info')
    } else {
      showNotification('Permite las ventanas emergentes para abrir el PDF', 'warning')
    }
  } catch (error) {
    console.error('Error al imprimir:', error)
    showNotification('Error al abrir la previsualización del pedido', 'error')
  }
}

const printDirectlyFromServer = async (id, type) => {
  try {
    const endpoint = type === 'pedido' ? `pedidos-distribuidor/${id}/print` : `work-orders/${id}/print`
    const response = await $api(endpoint, { method: 'POST' })
    if (response.success) {
      showNotification(response.message || 'Impresión directa enviada', 'success')
    } else {
      showNotification(response.message || 'Error en impresión directa', 'error')
    }
  } catch (error) {
    console.error(error)
    showNotification('Error al conectar con la impresora del servidor', 'error')
  }
}

const editPedido = pedido => {
  router.push(`/sales/pedidos-distribuidor?id=${pedido.id}`)
}

const deletePedido = pedido => {
  pedidoToDelete.value = pedido
  showDeleteDialog.value = true
}

const closeDeleteDialog = () => {
  showDeleteDialog.value = false
  pedidoToDelete.value = null
}

const confirmDeletePedido = async () => {
  if (!pedidoToDelete.value) return

  deleteLoading.value = true
  try {
    const response = await $api(`pedidos-distribuidor/${pedidoToDelete.value.id}`, {
      method: 'DELETE',
    })

    if (response.success || response.status === 200) {
      showNotification('Pedido eliminado exitosamente', 'success')
      closeDeleteDialog()
      loadPedidos()
    } else {
      showNotification(response.message || 'Error al eliminar el pedido', 'error')
    }
  } catch (error) {
    console.error('Error al eliminar pedido:', error)
    showNotification('Error al eliminar el pedido', 'error')
  } finally {
    deleteLoading.value = false
  }
}

const updateStatus = async (pedido, newStatus) => {
  if (pedido.estado === newStatus) return

  const result = await Swal.fire({
    title: '¿Confirmar cambio de estado?',
    text: `Vas a cambiar el estado del pedido a "${newStatus.replace('_', ' ').toUpperCase()}".`,
    icon: 'info',
    showCancelButton: true,
    confirmButtonColor: '#4f83cc',
    cancelButtonColor: '#90a4ae',
    confirmButtonText: 'Sí, cambiar',
    cancelButtonText: 'Cancelar',
    customClass: {
      confirmButton: 'text-white',
      cancelButton: 'text-white',
    },
  })

  if (result.isConfirmed) {
    loading.value = true
    try {
      const response = await $api(`pedidos-distribuidor/${pedido.id}/status`, {
        method: 'PUT',
        body: { estado: newStatus },
      })

      if (response.success || response.status === 200) {
        showNotification('Estado del pedido actualizado exitosamente', 'success')
        if (selectedPedido.value && selectedPedido.value.id === pedido.id) {
          selectedPedido.value.estado = newStatus
        }
        loadPedidos()
      } else {
        showNotification(response.message || 'Error al actualizar el estado', 'error')
      }
    } catch (error) {
      console.error('Error al actualizar estado:', error)
      showNotification('Error al actualizar el estado del pedido', 'error')
    } finally {
      loading.value = false
    }
  }
}

// Watchers
watch([currentPage, selectedStatus, startDate, endDate], () => {
  loadPedidos()
})

// Búsqueda en tiempo real (debounce simple)
let searchTimeout = null
watch(search, () => {
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    currentPage.value = 1
    loadPedidos()
  }, 400)
})

// Historial de repuestos
const isRepuestosDialogVisible = ref(false)
const repuestosHistorial = ref([])
const loadingRepuestos = ref(false)
const searchRepuesto = ref('')

// Filtros adicionales del diálogo
const filterCategory = ref('TODAS')
const filterRangeDate = ref(null)
const categoriesList = ref(['TODAS'])

const loadCategories = async () => {
  try {
    const response = await $api('categories?per_page=1000')
    const dbCats = response.categories || []
    const titles = dbCats.map(c => c.title).filter(Boolean)

    categoriesList.value = ['TODAS', ...titles]
  } catch (error) {
    console.error('Error al cargar categorías desde el backend:', error)
  }
}

const loadRepuestosHistorial = async () => {
  loadingRepuestos.value = true
  try {
    const response = await $api('sales/repuestos/historial')
    if (response.success || response.status === 200) {
      repuestosHistorial.value = response.data || []
    }
  } catch (error) {
    console.error('Error al cargar historial de repuestos:', error)
    showNotification('Error al cargar el historial de repuestos', 'error')
  } finally {
    loadingRepuestos.value = false
  }
}

const openRepuestosDialog = () => {
  isRepuestosDialogVisible.value = true
  loadRepuestosHistorial()
}

const resetFilters = () => {
  searchRepuesto.value = ''
  filterCategory.value = 'TODAS'
  filterRangeDate.value = null
}

const filteredRepuestos = computed(() => {
  let list = repuestosHistorial.value

  // 1. Filtro por categoría
  if (filterCategory.value && filterCategory.value !== 'TODAS') {
    list = list.filter(item => item.categoria === filterCategory.value)
  }

  // 2. Filtro por rango de fechas
  if (filterRangeDate.value) {
    const parts = filterRangeDate.value.split(" to ")
    const startDateStr = parts[0] ? parts[0].trim() : ""
    const endDateStr = parts[1] ? parts[1].trim() : ""

    if (startDateStr) {
      const start = new Date(startDateStr)

      list = list.filter(item => {
        if (!item.fecha) return false
        const itemDate = new Date(item.fecha.split(' ')[0])

        return itemDate >= start
      })
    }
    if (endDateStr) {
      const end = new Date(endDateStr)

      list = list.filter(item => {
        if (!item.fecha) return false
        const itemDate = new Date(item.fecha.split(' ')[0])

        return itemDate <= end
      })
    }
  }

  // 3. Filtro de búsqueda por texto
  const q = (searchRepuesto.value || '').toLowerCase().trim()
  if (q) {
    list = list.filter(item => {
      return (
        (item.cliente && item.cliente.toLowerCase().includes(q)) ||
        (item.cliente_dni && item.cliente_dni.toLowerCase().includes(q)) ||
        (item.vehiculo_placa && item.vehiculo_placa.toLowerCase().includes(q)) ||
        (item.vehiculo_modelo && item.vehiculo_modelo.toLowerCase().includes(q)) ||
        (item.repuesto && item.repuesto.toLowerCase().includes(q)) ||
        (item.categoria && item.categoria.toLowerCase().includes(q))
      )
    })
  }

  return list
})

const getCategoryPillClass = cat => {
  if (!cat) return 'status-canceled'
  const c = String(cat).toLowerCase()
  if (c.includes('aceite') || c.includes('lubricante') || c.includes('filtro')) return 'status-paid'
  if (c.includes('freno') || c.includes('pastilla') || c.includes('disco')) return 'status-primary'
  if (c.includes('suspensi') || c.includes('amortiguador') || c.includes('limpiador')) return 'status-transfer'
  if (c.includes('motor') || c.includes('repuesto') || c.includes('bateria')) return 'status-partial'

  return 'status-primary'
}

const getCategoryColor = category => {
  const colors = {
    'Aceite': 'amber-darken-2',
    'Pastillas de Freno': 'deep-orange',
    'Amortiguadores': 'blue',
    'Filtros': 'teal',
    'Aire Acondicionado': 'cyan',
    'Otros Repuestos': 'grey',
  }


  return colors[category] || 'primary'
}

const getSuggestionColor = category => {
  const colors = {
    'Aceite': 'warning',
    'Pastillas de Freno': 'error',
    'Amortiguadores': 'indigo',
    'Filtros': 'success',
    'Aire Acondicionado': 'info',
  }


  return colors[category] || 'primary'
}

let isFirstActivation = true

onMounted(() => {
  loadPedidos()
  loadCategories()
})

onActivated(() => {
  if (isFirstActivation) {
    isFirstActivation = false

    return
  }
  loadPedidos(true)
})
</script>

<template>
  <div class="pa-4 pa-sm-6 pedidos-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar size="42" color="primary" variant="tonal" rounded="lg" class="me-3">
            <VIcon icon="ri-truck-line" size="26" />
          </VAvatar>
          Pedidos a Distribuidor
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Control de pedidos, abastecimiento de repuestos y órdenes a proveedores mayoristas
        </p>
      </div>

      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn color="primary" prepend-icon="ri-add-line" to="/sales/pedidos-distribuidor" size="default"
          class="elevation-1 font-weight-bold">
          Nuevo Pedido
        </VBtn>
        <VBtn color="info" variant="tonal" prepend-icon="ri-history-line" size="default" class="font-weight-medium"
          @click="openRepuestosDialog">
          Historial Repuestos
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
              Total Pedidos
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis">
              {{ totalItems }} <span class="text-caption text-disabled font-weight-regular">&nbsp; registrados</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar size="46" color="success" variant="tonal" rounded="lg">
            <VIcon icon="ri-checkbox-circle-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Pedidos Completados
            </div>
            <div class="text-h6 font-weight-bold text-success">
              {{ completedCount }} <span class="text-caption text-disabled font-weight-regular">&nbsp; entregados</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar size="46" color="warning" variant="tonal" rounded="lg">
            <VIcon icon="ri-time-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Pendientes de Entrega
            </div>
            <div class="text-h6 font-weight-bold text-warning">
              {{ pendingCount }} <span class="text-caption text-disabled font-weight-regular"> &nbsp; en gestión</span>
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
            @click="resetFiltersClean">
            Limpiar Filtros
          </VBtn>
        </div>

        <VRow dense class="gap-y-3">
          <VCol cols="12" md="6">
            <VTextField v-model="search" label="Buscar pedidos" placeholder="Buscar por distribuidor, RUC o ID..."
              prepend-inner-icon="ri-search-2-line" variant="outlined" density="comfortable" hide-details="auto"
              clearable color="primary" :loading="loading" @click:clear="clearSearch" />
          </VCol>

          <VCol cols="12" sm="6" md="3">
            <VSelect v-model="selectedStatus" :items="statusOptions" item-title="label" item-value="value"
              label="Estado del Pedido" placeholder="Todos los estados" prepend-inner-icon="ri-toggle-line"
              variant="outlined" density="comfortable" hide-details="auto" clearable color="primary" />
          </VCol>

          <VCol cols="12" sm="6" md="3">
            <DateRangePicker v-model:start-date="startDate" v-model:end-date="endDate" label="Rango de fechas"
              placeholder="Seleccionar rango..." />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- ESTADO VACÍO (Solo si no está cargando y no hay pedidos) -->
    <VCard v-if="!loading && isInitialLoadDone && !filteredPedidos.length"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4">
      <VAvatar size="76" color="primary" variant="tonal" class="mb-4">
        <VIcon size="38" icon="ri-truck-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron pedidos
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-5 mx-auto" style="max-width: 480px;">
        Prueba cambiando el filtro de búsqueda o registra una nueva solicitud de repuestos.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn v-if="hasActiveFilters" variant="outlined" color="secondary" prepend-icon="ri-filter-off-line"
          @click="resetFiltersClean">
          Restablecer Filtros
        </VBtn>
        <VBtn color="primary" prepend-icon="ri-add-line" to="/sales/pedidos-distribuidor">
          Nuevo Pedido
        </VBtn>
      </div>
    </VCard>

    <!-- LISTADO DE PEDIDOS (MÓVIL Y ESCRITORIO CON SKELETON INTEGRADO) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4 mobile-card-list-container">
        <!-- Skeleton Móvil mientras carga -->
        <template v-if="loading">
          <VCard v-for="n in 4" :key="'mob-skel-ped-' + n" class="mobile-pedido-card elevation-0 pa-4">
            <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
              <div class="shimmer-line" style="width: 80px; height: 16px;" />
              <div class="d-flex gap-1">
                <div class="shimmer-button rounded" style="width: 28px; height: 28px;" />
                <div class="shimmer-button rounded" style="width: 28px; height: 28px;" />
              </div>
            </div>
            <div class="d-flex align-center gap-3 mb-3">
              <div class="shimmer-circle" style="width: 38px; height: 38px; border-radius: 8px;" />
              <div class="flex-grow-1">
                <div class="shimmer-line w-75 mb-2" style="height: 16px;" />
                <div class="shimmer-line w-40" style="height: 12px;" />
              </div>
            </div>
            <div class="d-flex justify-space-between pt-2 border-t">
              <div class="shimmer-line" style="width: 90px; height: 16px;" />
              <div class="shimmer-chip" style="width: 80px; height: 24px;" />
            </div>
          </VCard>
        </template>

        <!-- Tarjetas reales de pedidos -->
        <template v-else>
          <VCard v-for="item in filteredPedidos" :key="'mob-pedido-' + item.id" class="mobile-pedido-card elevation-0">
            <!-- Cabecera Móvil: N° Pedido + Fecha + Acciones Rápidas -->
            <div class="d-flex align-center justify-space-between gap-2 mb-2 pb-2 border-b">
              <div class="d-flex align-center gap-1.5 min-w-0">
                <span class="service-doc-label">Pedido</span>
                <span class="service-doc-code"
                  @click="viewPedidoDetails(item)">
                  {{ formatPedidoNumber(item.id) }}
                </span>
                <span class="text-caption text-disabled">•</span>
                <span class="text-caption text-medium-emphasis text-no-wrap">
                  {{ formatDate(item.created_at) }}
                </span>
              </div>

              <!-- Botones de Acción Móvil -->
              <div class="d-flex align-center gap-1 flex-shrink-0 listing-item-actions">
                <VBtn size="x-small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Detalle"
                  :loading="viewLoading && selectedPedido?.id === item.id" @click="viewPedidoDetails(item)" />
                <VBtn size="x-small" color="warning" variant="tonal" icon="ri-pencil-line" title="Editar Pedido"
                  @click="editPedido(item)" />
                <VBtn size="x-small" color="secondary" variant="tonal" icon="ri-more-2-line" title="Más Opciones">
                  <VIcon icon="ri-more-2-line" size="16" />
                  <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                    <VList density="compact" class="py-1 rounded-lg elevation-4 border" min-width="190">
                      <VListItem prepend-icon="ri-printer-line" title="Imprimir Pedido" class="text-info text-body-2"
                        @click="printPedido(item.id)" />
                      <VListItem prepend-icon="ri-file-pdf-line" title="Ver PDF (Sin Precios)"
                        class="text-success text-body-2" @click="generateSinglePDF(item)" />
                      <VDivider class="my-1" />
                      <VListItem prepend-icon="ri-delete-bin-6-line" title="Eliminar Pedido"
                        class="text-error text-body-2" @click="deletePedido(item)" />
                    </VList>
                  </VMenu>
                </VBtn>
              </div>
            </div>

            <!-- Distribuidor Móvil -->
            <div class="d-flex align-start gap-3 mb-2">
              <VAvatar size="38" color="primary" variant="tonal" rounded="circle" class="elevation-0 flex-shrink-0 mt-0.5">
                <VIcon icon="ri-store-2-line" size="20" />
              </VAvatar>
              <div class="min-w-0 flex-grow-1">
                <div class="font-weight-bold text-high-emphasis text-body-2 text-truncate"
                  :title="item.distribuidor?.name">
                  {{ item.distribuidor?.name || 'Distribuidor no especificado' }}
                </div>
                <div class="text-caption text-medium-emphasis">
                  Solicitado por: <span class="font-weight-medium text-high-emphasis">{{ item.usuario?.name || 'S/N'
                  }}</span>
                </div>
              </div>
            </div>

            <!-- Pie Móvil: Total y Estado -->
            <div class="d-flex align-center justify-space-between pt-1.5 border-t">
              <div>
                <span class="text-caption text-disabled me-1">Total:</span>
                <span class="font-mono font-weight-bold text-body-1 text-high-emphasis">
                  {{ formatCurrency(item.total) }}
                </span>
              </div>

              <!-- Estado (Menú interactivo) -->
              <VMenu close-on-content-click>
                <template #activator="{ props }">
                  <div v-bind="props" class="status-pill-clean cursor-pointer" :class="getStatusClass(item.estado)">
                    <span class="status-dot" />
                    <span>{{ getStatusInfo(item.estado).text }}</span>
                    <VIcon icon="ri-arrow-down-s-line" size="14" class="ms-0.5 opacity-70" />
                  </div>
                </template>
                <VList density="compact" class="py-1 rounded-lg elevation-4 border">
                  <VListItem v-for="status in statusOptions.filter(s => s.value !== 'all')" :key="status.value"
                    @click="updateStatus(item, status.value)">
                    <template #prepend>
                      <VIcon :icon="status.icon" :color="status.color" class="mr-2" size="18" />
                    </template>
                    <VListItemTitle class="text-body-2 font-weight-medium">
                      {{ status.label }}
                    </VListItemTitle>
                  </VListItem>
                </VList>
              </VMenu>
            </div>
          </VCard>
        </template>
      </div>

      <!-- VISTA ESCRITORIO: TABLA MODERNA (d-none d-md-block) -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable hover class="pedidos-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 120px;">
                N° Pedido
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 160px;">
                Fecha / Hora
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 240px;">
                Distribuidor
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 160px;">
                Solicitado Por
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 130px;">
                Total
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 160px;">
                Estado
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 140px;">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <!-- Skeleton Rows en tabla de escritorio -->
            <template v-if="loading">
              <tr v-for="n in 5" :key="'skel-row-ped-' + n" class="skeleton-row align-middle">
                <td class="py-4" style="width: 120px;">
                  <div class="shimmer-line w-50" />
                </td>
                <td class="py-4" style="width: 160px;">
                  <div class="shimmer-line w-75" />
                </td>
                <td class="py-4">
                  <div class="shimmer-line w-80 mb-2" />
                  <div class="shimmer-line w-40" />
                </td>
                <td class="py-4">
                  <div class="shimmer-line w-60" />
                </td>
                <td class="py-4 text-right" style="width: 130px;">
                  <div class="shimmer-line w-60 ms-auto" />
                </td>
                <td class="py-4" style="width: 160px;">
                  <div class="shimmer-chip mx-auto" />
                </td>
                <td class="py-4 text-center" style="width: 140px;">
                  <div class="shimmer-button rounded mx-auto" />
                </td>
              </tr>
            </template>

            <!-- Filas reales de pedidos -->
            <template v-else>
              <tr v-for="item in filteredPedidos" :key="item.id" class="pedido-table-row">
                <!-- ID Pedido -->
                <td class="py-3" style="white-space: nowrap;">
                  <div class="service-doc-cell">
                    <span class="service-doc-label">Pedido</span>
                    <div class="service-doc-code"
                      @click="viewPedidoDetails(item)">
                      {{ formatPedidoNumber(item.id) }}
                    </div>
                  </div>
                </td>

                <!-- Fecha -->
                <td class="py-3" style="white-space: nowrap;">
                  <div class="d-flex align-center text-body-2 text-medium-emphasis text-no-wrap"
                    style="white-space: nowrap;">
                    <VIcon icon="ri-calendar-line" size="16" color="medium-emphasis" class="me-1 flex-shrink-0" />
                    <span class="text-no-wrap font-weight-medium" style="white-space: nowrap;">{{
                      formatDate(item.created_at) }}</span>
                  </div>
                </td>

                <!-- Distribuidor -->
                <td class="py-3">
                  <div class="d-flex align-center gap-3">
                    <div class="position-relative d-inline-flex align-center justify-center flex-shrink-0">
                      <VAvatar size="36" color="primary" variant="tonal" rounded="circle"
                        class="font-weight-bold elevation-0">
                        <VIcon icon="ri-store-2-line" size="18" />
                      </VAvatar>
                      <VTooltip v-if="item.distribuidor && (item.distribuidor.state !== undefined || item.distribuidor.status !== undefined)"
                        location="top">
                        <template #activator="{ props: tipProps }">
                          <span v-if="parseInt(item.distribuidor.state ?? item.distribuidor.status) === 1"
                            v-bind="tipProps" class="position-absolute"
                            style="bottom: 0; right: 0; width: 10px; height: 10px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface));" />
                          <span v-else v-bind="tipProps"
                            class="position-absolute d-inline-flex align-center justify-center"
                            style="bottom: -1px; right: -1px; width: 14px; height: 14px; border-radius: 50%; background-color: #ef4444; color: #fff; border: 2px solid rgb(var(--v-theme-surface));">
                            <VIcon icon="ri-close-line" size="9" />
                          </span>
                        </template>
                        <span>Distribuidor {{ parseInt(item.distribuidor.state ?? item.distribuidor.status) === 1 ? 'Activo' : 'Inactivo' }}</span>
                      </VTooltip>
                    </div>
                    <div class="min-w-0">
                      <div class="font-weight-bold text-high-emphasis text-body-2 text-truncate"
                        :title="item.distribuidor?.name || 'Distribuidor no especificado'">
                        {{ item.distribuidor?.name || 'Distribuidor no especificado' }}
                      </div>
                      <div v-if="item.distribuidor?.ruc" class="text-caption text-medium-emphasis font-mono">
                        RUC: {{ item.distribuidor.ruc }}
                      </div>
                    </div>
                  </div>
                </td>

                <!-- Solicitado por -->
                <td class="py-3">
                  <span class="text-body-2 text-medium-emphasis font-weight-medium">
                    {{ item.usuario?.name || 'S/N' }}
                  </span>
                </td>

                <!-- Total -->
                <td class="text-right py-3">
                  <span class="font-mono font-weight-bold text-body-1 text-high-emphasis">
                    {{ formatCurrency(item.total) }}
                  </span>
                </td>

                <!-- Estado (Pill limpia estilo Socios/Usuarios con punto) -->
                <td class="text-center py-3" style="white-space: nowrap;">
                  <VMenu close-on-content-click>
                    <template #activator="{ props }">
                      <div v-bind="props" class="status-pill-clean cursor-pointer" :class="getStatusClass(item.estado)">
                        <span class="status-dot" />
                        <span>{{ getStatusInfo(item.estado).text }}</span>
                        <VIcon icon="ri-arrow-down-s-line" size="14" class="ms-0.5 opacity-70" />
                      </div>
                    </template>
                    <VList density="compact" class="py-1 rounded-lg elevation-4 border">
                      <VListItem v-for="status in statusOptions.filter(s => s.value !== 'all')" :key="status.value"
                        @click="updateStatus(item, status.value)">
                        <template #prepend>
                          <VIcon :icon="status.icon" :color="status.color" class="mr-2" size="18" />
                        </template>
                        <VListItemTitle class="text-body-2 font-weight-medium">
                          {{ status.label }}
                        </VListItemTitle>
                      </VListItem>
                    </VList>
                  </VMenu>
                </td>

                <!-- Acciones -->
                <td class="text-center py-3">
                  <div class="d-flex justify-center align-center gap-1">
                    <!-- Ver detalle -->
                    <VBtn size="small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Detalle"
                      :loading="viewLoading && selectedPedido?.id === item.id" @click="viewPedidoDetails(item)" />

                    <!-- Editar -->
                    <VBtn size="small" color="warning" variant="tonal" icon="ri-pencil-line" title="Editar Pedido"
                      @click="editPedido(item)" />

                    <!-- Menú Más Opciones -->
                    <VBtn size="small" color="secondary" variant="tonal" icon="ri-more-2-line" title="Más Opciones">
                      <VIcon icon="ri-more-2-line" size="18" />
                      <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                        <VList density="compact" class="py-1 rounded-lg elevation-4 border" min-width="190">
                          <VListItem prepend-icon="ri-printer-line" title="Imprimir Pedido"
                            class="text-info text-body-2" @click="printPedido(item.id)" />
                          <VListItem prepend-icon="ri-file-pdf-line" title="Ver PDF (Sin Precios)"
                            class="text-success text-body-2" @click="generateSinglePDF(item)" />
                          <VDivider class="my-1" />
                          <VListItem prepend-icon="ri-delete-bin-6-line" title="Eliminar Pedido"
                            class="text-error text-body-2" @click="deletePedido(item)" />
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
            Mostrando <strong class="text-high-emphasis">{{ filteredPedidos.length > 0 ? `${(currentPage - 1) * 15 + 1}–${(currentPage - 1) * 15 + filteredPedidos.length}` : 0 }}</strong> de <strong
              class="text-high-emphasis">{{ totalItems }}</strong> pedidos
          </div>
          <VPagination v-model="currentPage" :length="totalPages" :disabled="loading" rounded="circle"
            :total-visible="$vuetify.display.xs ? 4 : 7" :size="$vuetify.display.xs ? 'small' : 'default'"
            density="comfortable" color="primary" class="my-0" />
        </div>
      </VCard>
    </div>

    <!-- Dialogo de Detalle de Pedido -->
    <PedidoDetailDialog
      v-model="isViewDialogVisible"
      :pedido="selectedPedido"
      :status-options="statusOptions"
      :get-status-class="getStatusClass"
      :get-status-info="getStatusInfo"
      :format-date="formatDate"
      :format-currency="formatCurrency"
      @update-status="updateStatus"
      @generate-pdf="generateSinglePDF"
      @print="printPedido"
    />

    <!-- Diálogo de Historial de Repuestos Vendidos -->
    <PedidoRepuestosHistoryDialog
      v-model="isRepuestosDialogVisible"
      v-model:search-repuesto="searchRepuesto"
      v-model:filter-category="filterCategory"
      v-model:filter-range-date="filterRangeDate"
      :categories-list="categoriesList"
      :items="filteredRepuestos"
      :loading="loading"
      :loading-repuestos="loadingRepuestos"
      :format-short-date="formatShortDate"
      :get-category-pill-class="getCategoryPillClass"
      @reset-filters="resetFilters"
      @refresh="loadRepuestosHistorial"
    />

    <!-- Modal Confirmar Eliminación Estándar del Sistema -->
    <PedidoDeleteDialog
      v-model="showDeleteDialog"
      :pedido="pedidoToDelete"
      :loading="deleteLoading"
      :format-date="formatDate"
      :format-currency="formatCurrency"
      :get-status-class="getStatusClass"
      :get-status-info="getStatusInfo"
      @confirm="confirmDeletePedido"
      @close="closeDeleteDialog"
    />
  </div>
</template>
