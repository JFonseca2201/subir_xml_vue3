<script setup>
import { ref, onMounted, onActivated, computed } from 'vue'
import { useLoaderStore } from '@/stores/loader'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { $api, getApiBaseUrl } from '@/utils/api'
import { useRouter } from 'vue-router'
import TransferDialog from '@/components/inventory/finances-records/TransferDialog.vue'
import MovementReceiptNoteDialog from '@/components/inventory/finances-records/MovementReceiptNoteDialog.vue'
import AttachReceiptsDialog from '@/components/common/AttachReceiptsDialog.vue'

import { usePermissions } from '@/composables/usePermissions'

// Router y dependencias globales
const router = useRouter()
const loader = useLoaderStore()
const { showNotification } = useGlobalToast()
const { can } = usePermissions()

// Validación de seguridad vía permisos
const canAccessTransfers = computed(() => {
  return can('list_transfer')
})

// Estado del componente
const transfers = ref([])
const accounts = ref([])

const resumen = ref({
  total_hoy: 0,
  total_mes: 0,
  total_general: 0,
})

const loading = ref(false)
const showTransferDialog = ref(false)
const editingTransfer = ref(null)
const showDeleteDialog = ref(false)
const transferToDelete = ref(null)
const showNoteDialog = ref(false)
const selectedTransferForNote = ref(null)

// Gestión de Comprobantes Adjuntos y Visor Lightbox (igual que en Ingresos y Egresos)
const isReceiptsDialogVisible = ref(false)
const selectedTransferReceipt = ref(null)
const isPhotoViewerVisible = ref(false)
const currentPhotoList = ref([])
const currentPhotoIndex = ref(0)
const currentPhotoTransfer = ref(null)
const isDownloading = ref(false)

const getTransferAttachments = transfer => {
  const atts = transfer?.resolved_attachments || transfer?.attachments || []

  return Array.isArray(atts) ? atts : []
}

const getAttachmentUrl = att => {
  if (!att) return ''

  let rawPath = ''
  if (typeof att === 'object' && att !== null) {
    rawPath = att.file_path || att.url || ''
  } else {
    rawPath = String(att)
  }

  if (!rawPath) return ''

  let cleanPath = rawPath
  if (cleanPath.includes('/storage/')) {
    cleanPath = cleanPath.substring(cleanPath.indexOf('/storage/') + '/storage/'.length)
  } else {
    cleanPath = cleanPath.replace(/^\/?storage\/?/, '')
  }

  cleanPath = cleanPath.replace(/^https?:\/\/[^\/]+\/storage\//, '')
  cleanPath = cleanPath.replace(/^\/+/, '')

  const apiBase = getApiBaseUrl().replace(/\/api\/?$/, '')
  const encodedSegments = cleanPath.split('/').map(segment => encodeURIComponent(decodeURIComponent(segment))).join('/')

  return `${apiBase}/storage/${encodedSegments}`
}

const hasImageAttachment = transfer => {
  const atts = getTransferAttachments(transfer)

  return atts.some(att => att.is_image || (att.mime_type && att.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(att.file_name || att.file_path || ''))
}

const getFirstImageUrl = transfer => {
  const atts = getTransferAttachments(transfer)
  const imgAtt = atts.find(att => att.is_image || (att.mime_type && att.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(att.file_name || att.file_path || ''))

  return imgAtt ? getAttachmentUrl(imgAtt) : ''
}

const openNoteDialog = transfer => {
  const fromAcc = transfer.source_account || accounts.value.find(a => String(a.id) === String(transfer.from_account_id || transfer.source_account_id))
  const toAcc = transfer.destination_account || accounts.value.find(a => String(a.id) === String(transfer.to_account_id || transfer.destination_account_id))

  selectedTransferForNote.value = {
    ...transfer,
    type: 'transfer',
    attachable_type: 'internal_transfer',
    referencia: 'internal_transfer',
    transfer_date: transfer.transfer_date || transfer.created_at,
    amount: transfer.amount,
    description: transfer.description,
    from_account: fromAcc,
    to_account: toAcc,
    from_account_id: fromAcc?.id || transfer.from_account_id || transfer.source_account_id,
    to_account_id: toAcc?.id || transfer.to_account_id || transfer.destination_account_id,
    from_account_name: fromAcc?.bank_name || fromAcc?.name,
    to_account_name: toAcc?.bank_name || toAcc?.name,
    resolved_attachments: transfer.resolved_attachments || transfer.attachments || [],
  }
  showNoteDialog.value = true
}

const openAttachDialog = transfer => {
  if (!transfer) return
  selectedTransferReceipt.value = transfer
  isReceiptsDialogVisible.value = true
}

const previewTransferPhoto = (transfer, index = 0) => {
  const atts = getTransferAttachments(transfer)
  if (!atts || atts.length === 0) {
    openAttachDialog(transfer)

    return
  }
  currentPhotoTransfer.value = transfer
  currentPhotoList.value = atts
  currentPhotoIndex.value = index >= 0 && index < atts.length ? index : 0
  isPhotoViewerVisible.value = true
}

const currentActivePhoto = computed(() => {
  if (!currentPhotoList.value || currentPhotoList.value.length === 0) return null

  return currentPhotoList.value[currentPhotoIndex.value] || currentPhotoList.value[0]
})

const isCurrentPhotoAnImage = computed(() => {
  const photo = currentActivePhoto.value
  if (!photo) return false

  return photo.is_image || (photo.mime_type && photo.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(photo.file_name || photo.file_path || '')
})

const downloadAttachment = async att => {
  if (!att) return
  isDownloading.value = true
  try {
    const url = getAttachmentUrl(att)
    const fileName = att.file_name || att.original_name || 'comprobante'

    const response = await fetch(url)
    if (!response.ok) throw new Error('Error al descargar archivo')
    const blob = await response.blob()
    const blobUrl = window.URL.createObjectURL(blob)
    const a = document.createElement('a')

    a.href = blobUrl
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(blobUrl)
    showNotification('Descarga completada', 'success')
  } catch (error) {
    const a = document.createElement('a')

    a.href = getAttachmentUrl(att)
    a.download = att.file_name || 'comprobante'
    a.target = '_blank'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  } finally {
    isDownloading.value = false
  }
}

const downloadFirstAttachment = transfer => {
  const atts = getTransferAttachments(transfer)
  if (atts && atts.length > 0) {
    downloadAttachment(atts[0])
  } else {
    openAttachDialog(transfer)
  }
}

// Filtros y búsqueda
const searchQuery = ref('')
const selectedFilter = ref('all') // 'all', 'today', 'month'

const resetFilters = () => {
  searchQuery.value = ''
  selectedFilter.value = 'all'
}

const loadTransfers = async (silent = false) => {
  if (silent !== true || transfers.value.length === 0) {
    loading.value = true
  }

  try {
    const [response, accountsRes] = await Promise.all([
      $api('transfers'),
      $api('accounts').catch(() => []),
    ])

    accounts.value = accountsRes || []

    let dataArray = []

    if (response.data) {
      dataArray = response.data
    } else if (Array.isArray(response)) {
      dataArray = response
    }

    transfers.value = dataArray

    // Cálculo del resumen en frontend (Respaldo por si la API no lo envía)
    const todayObj = new Date()
    const today = todayObj.getFullYear() + '-' + String(todayObj.getMonth() + 1).padStart(2, '0') + '-' + String(todayObj.getDate()).padStart(2, '0')
    const currentMonth = today.substring(0, 7)

    let totalHoy = 0, totalMes = 0, totalGeneral = 0

    dataArray.forEach(group => {
      const items = group.transfers || [group]

      items.forEach(t => {
        const amount = parseFloat(t.amount || 0)
        const tDate = (t.transfer_date || t.created_at || '').split('T')[0]

        totalGeneral += amount
        if (tDate === today) totalHoy += amount
        if (tDate.substring(0, 7) === currentMonth) totalMes += amount
      })
    })

    resumen.value = response.resumen || {
      total_hoy: totalHoy,
      total_mes: totalMes,
      total_general: totalGeneral,
    }
  } catch (error) {
    console.error('Error al cargar transferencias:', error)
  } finally {
    loading.value = false
  }
}

const cleanAccountName = name => {
  if (!name) return 'N/A'

  return name
    .replace(/\(EFECTIVO\)/gi, '')
    .replace(/\(TRANSFERENCIA\)/gi, '')
    .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
    .trim()
}

const openTransferDialog = () => {
  editingTransfer.value = null
  showTransferDialog.value = true
}

// Funciones de Edición y Eliminación
const openEditDialog = transfer => {
  editingTransfer.value = transfer
  showTransferDialog.value = true
}

const deleteTransfer = transfer => {
  transferToDelete.value = transfer
  showDeleteDialog.value = true
}

const confirmDeleteTransfer = async () => {
  if (!transferToDelete.value) return
  loader.start()
  try {
    await $api(`transfers/${transferToDelete.value.id}`, { method: 'DELETE' })
    showNotification('Transferencia eliminada exitosamente', 'success')
    loadTransfers()
    closeDeleteDialog()
  } catch (error) {
    console.error('Error al eliminar:', error)
    showNotification('Error al eliminar transferencia', 'error')
  } finally {
    loader.stop()
  }
}

const closeDeleteDialog = () => {
  showDeleteDialog.value = false
  transferToDelete.value = null
}

// Función que se ejecuta cuando el TransferDialog emite 'transferred'
const onTransferred = () => {
  loadTransfers()
}

// Formatear moneda
const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

// Formatear Fecha corta
const formatDate = dateString => {
  if (!dateString) return '-'
  try {
    const datePart = dateString.split('T')[0].split(' ')[0]
    const parts = datePart.split('-')
    if (parts.length === 3) {
      const [year, month, day] = parts

      return `${year}/${month.padStart(2, '0')}/${day.padStart(2, '0')}`
    }

    const date = new Date(dateString)
    if (!isNaN(date.getTime())) {
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      const d = String(date.getDate()).padStart(2, '0')

      return `${y}/${m}/${d}`
    }
  } catch (e) {
    return dateString
  }

  return dateString
}

// Formatear fecha para encabezado de grupos
const formatDateHeader = labelString => {
  if (!labelString) return 'Transferencias'

  // Si la etiqueta es tipo YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(labelString)) {
    const todayObj = new Date()
    const today = todayObj.getFullYear() + '-' + String(todayObj.getMonth() + 1).padStart(2, '0') + '-' + String(todayObj.getDate()).padStart(2, '0')
    if (labelString === today) return 'Hoy'

    const [year, month, day] = labelString.split('-')
    const date = new Date(year, month - 1, day)

    return date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      .replace(/^\w/, c => c.toUpperCase())
  }

  return labelString
}

// Obtener el nombre adecuado de la cuenta (adaptado a bank_name / name de la base de datos)
const getAccountName = account => {
  if (!account) return 'N/A'

  // Priorizar bank_name si está presente ("Efectivo", "Banco Pichincha", "Banco Guayaquil", etc.)
  const rawName = account.bank_name || account.name || ''

  return rawName
    .replace(/\(EFECTIVO\)/gi, '')
    .replace(/\(TRANSFERENCIA\)/gi, '')
    .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
    .trim() || account.name || 'Cuenta'
}

const getTransferDocNumber = transfer => {
  if (!transfer) return '-'
  if (transfer.reference_number) return transfer.reference_number
  return `TRANS-${String(transfer.id || '').padStart(4, '0')}`
}

const hasAttachments = transfer => {
  const atts = transfer?.attachments || transfer?.resolved_attachments || []
  return Array.isArray(atts) && atts.length > 0
}

const getAttachmentsCount = transfer => {
  const atts = transfer?.attachments || transfer?.resolved_attachments || []
  return Array.isArray(atts) ? atts.length : 0
}

// Transferencias filtradas (plano para paginación)
const allFilteredTransfers = computed(() => {
  if (!transfers.value || !transfers.value.length) return []

  const query = searchQuery.value.trim().toLowerCase()
  const todayObj = new Date()
  const today = todayObj.getFullYear() + '-' + String(todayObj.getMonth() + 1).padStart(2, '0') + '-' + String(todayObj.getDate()).padStart(2, '0')
  const currentMonth = today.substring(0, 7)

  const flatList = []

  transfers.value.forEach(group => {
    const items = group.transfers || [group]

    items.forEach(t => {
      const tDate = (t.transfer_date || t.created_at || '').split('T')[0]

      if (selectedFilter.value === 'today' && tDate !== today) return
      if (selectedFilter.value === 'month' && tDate.substring(0, 7) !== currentMonth) return

      if (query) {
        const sourceName = (getAccountName(t.source_account) + ' ' + (t.source_account?.name || '')).toLowerCase()
        const destName = (getAccountName(t.destination_account) + ' ' + (t.destination_account?.name || '')).toLowerCase()
        const desc = (t.description || '').toLowerCase()
        const amountStr = String(t.amount || '')
        const groupLabel = (group.label || '').toLowerCase()

        const match = (
          sourceName.includes(query) ||
          destName.includes(query) ||
          desc.includes(query) ||
          amountStr.includes(query) ||
          groupLabel.includes(query)
        )

        if (!match) return
      }

      flatList.push(t)
    })
  })

  return flatList.sort((a, b) => new Date(b.transfer_date || b.created_at || 0) - new Date(a.transfer_date || a.created_at || 0))
})

// Paginación
const currentPage = ref(1)
const itemsPerPage = ref(15)
const isPageChanging = ref(false)
let pageTransitionTimer = null

const handlePageChange = () => {
  if (pageTransitionTimer) clearTimeout(pageTransitionTimer)
  isPageChanging.value = true
  pageTransitionTimer = setTimeout(() => {
    isPageChanging.value = false
    pageTransitionTimer = null
  }, 180)
}
const totalPages = computed(() => Math.ceil(allFilteredTransfers.value.length / itemsPerPage.value) || 1)

watch(totalPages, newVal => {
  if (currentPage.value > newVal) {
    currentPage.value = newVal || 1
  }
})

watch([searchQuery, selectedFilter], () => {
  currentPage.value = 1
})

// Transferencias de la página activa
const paginatedTransfers = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage.value
  const end = start + itemsPerPage.value

  return allFilteredTransfers.value.slice(start, end)
})

// Agrupación por fecha de las transferencias de la página activa
const paginatedGroupedTransfers = computed(() => {
  const groups = {}

  paginatedTransfers.value.forEach(t => {
    const date = (t.transfer_date || t.created_at || '').split('T')[0] || 'Sin fecha'
    if (!groups[date]) {
      groups[date] = {
        label: date,
        transfers: [],
      }
    }
    groups[date].transfers.push(t)
  })

  return Object.values(groups).sort((a, b) => new Date(b.label) - new Date(a.label))
})

// Total de ítems filtrados
const totalFilteredItems = computed(() => allFilteredTransfers.value.length)

// Montar componente
let isFirstActivation = true

onMounted(() => {
  if (canAccessTransfers.value) {
    loadTransfers()
  }
})

onActivated(() => {
  if (isFirstActivation) {
    isFirstActivation = false

    return
  }
  if (canAccessTransfers.value) {
    loadTransfers(true)
  }
})
</script>

<template>
  <!-- Estado sin permisos -->
  <div v-if="!canAccessTransfers" class="d-flex justify-center align-center" style="min-height: 400px">
    <VCard class="pa-8 text-center rounded-xl elevation-4" max-width="460">
      <VAvatar color="error" variant="tonal" size="72" class="mb-4">
        <VIcon size="38" icon="ri-lock-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold mb-2 text-high-emphasis">
        Acceso Restringido
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-6">
        No tienes permisos suficientes para acceder al módulo de gestión de transferencias.
      </p>
      <VBtn color="primary" size="large" variant="elevated" prepend-icon="ri-dashboard-line"
        class="font-weight-semibold" @click="router.push('/dashboard')">
        Volver al Dashboard
      </VBtn>
    </VCard>
  </div>

  <div v-else class="pa-4 pa-sm-6 transfers-page">
    <!-- Encabezado Principal (Sin fondo de tarjeta) -->
    <div class="d-flex align-center justify-space-between flex-wrap mb-4 mb-md-6 gap-3 gap-md-4">
      <div class="d-flex align-center gap-3">
        <VAvatar color="primary" variant="tonal" rounded="lg" size="42" size-sm="44">
          <VIcon icon="ri-arrow-left-right-line" size="24" />
        </VAvatar>
        <div>
          <div class="d-flex align-center gap-2">
            <h1
              class="text-h5 text-sm-h4 font-weight-bold text-high-emphasis mb-0 operations-page-title d-flex align-center">
              Transferencias
            </h1>
            <div class="status-pill-clean status-transfer">
              <span class="status-dot" />
              <span>{{ totalFilteredItems }} {{ totalFilteredItems === 1 ? 'registro' : 'registros' }}</span>
            </div>
          </div>
          <p class="text-medium-emphasis mb-0 d-none d-sm-block">
            Control y auditoría de transferencias monetarias entre cuentas y cajas
          </p>
        </div>
      </div>

      <!-- Botones de Acción -->
      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn v-if="can('register_transfer')" color="primary" variant="elevated" size="default"
          prepend-icon="ri-add-circle-line" class="font-weight-bold elevation-1" @click="openTransferDialog">
          Nueva Transferencia
        </VBtn>
        <VBtn title="Actualizar datos" variant="outlined" color="secondary" prepend-icon="ri-refresh-line"
          size="default" class="font-weight-medium" :loading="loading" @click="loadTransfers">
          Actualizar
        </VBtn>
      </div>
    </div>

    <!-- Tarjetas de Resumen KPI con colores tonales e impresiones de texto de alto contraste -->
    <VRow class="mb-5 d-none d-sm-flex">
      <!-- Transferido Hoy -->
      <VCol cols="12" sm="6" md="4">
        <VCard class="pa-4 rounded-xl tonal-card bg-primary-tonal border-primary operations-kpi-card" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-primary text-uppercase tracking-wider">
                Transferido Hoy
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(resumen.total_hoy) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Movimientos de la jornada actual
              </span>
            </div>
            <VAvatar color="primary" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-calendar-check-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>

      <!-- Transferido en el Mes -->
      <VCol cols="12" sm="6" md="4">
        <VCard class="pa-4 rounded-xl tonal-card bg-success-tonal border-success operations-kpi-card" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-success text-uppercase tracking-wider">
                Transferido en el Mes
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(resumen.total_mes) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Acumulado mes en curso
              </span>
            </div>
            <VAvatar color="success" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-calendar-event-fill" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>

      <!-- Total Histórico -->
      <VCol cols="12" sm="12" md="4">
        <VCard class="pa-4 rounded-xl tonal-card bg-info-tonal border-info operations-kpi-card" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-info text-uppercase tracking-wider">
                Total Histórico
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(resumen.total_general) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Suma total de transferencias
              </span>
            </div>
            <VAvatar color="info" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-safe-2-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Barra de Búsqueda y Filtros Rápidos -->
    <VCard class="pa-4 mb-6 rounded-xl border-light elevation-1">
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

      <VRow align="center" justify="space-between">
        <VCol cols="12" md="6">
          <VTextField v-model="searchQuery" prepend-inner-icon="ri-search-2-line"
            placeholder="Buscar por cuenta, descripción o monto..." hide-details clearable variant="outlined"
            density="compact" :loading="loading" class="search-input" />
        </VCol>

        <VCol cols="12" md="6" class="d-flex justify-end align-center">
          <div class="finance-filter-container d-flex align-center justify-end gap-2">
            <span class="text-body-2 font-weight-medium text-medium-emphasis finance-filter-label">Filtrar:</span>
            <div class="finance-filter-btn-group">
              <VBtn size="small" :variant="selectedFilter === 'all' ? 'elevated' : 'tonal'"
                :color="selectedFilter === 'all' ? 'primary' : 'secondary'" class="font-weight-semibold"
                prepend-icon="ri-apps-2-line" @click="selectedFilter = 'all'">
                Todos
              </VBtn>
              <VBtn size="small" :variant="selectedFilter === 'today' ? 'elevated' : 'tonal'"
                :color="selectedFilter === 'today' ? 'primary' : 'secondary'" class="font-weight-semibold"
                prepend-icon="ri-file-user-line" @click="selectedFilter = 'today'">
                Hoy
              </VBtn>
              <VBtn size="small" :variant="selectedFilter === 'month' ? 'elevated' : 'tonal'"
                :color="selectedFilter === 'month' ? 'primary' : 'secondary'" class="font-weight-semibold"
                prepend-icon="ri-file-pdf-line" @click="selectedFilter = 'month'">
                Este Mes
              </VBtn>
            </div>
          </div>
        </VCol>
      </VRow>
    </VCard>

    <!-- Sin registros iniciales (Base de datos vacía) -->
    <VCard v-if="!loading && !transfers.length" class="text-center pa-12 rounded-xl border-light elevation-1">
      <VAvatar color="primary" variant="tonal" size="80" class="mb-4">
        <VIcon icon="ri-inbox-line" size="42" color="primary" />
      </VAvatar>
      <h3 class="text-h6 font-weight-bold text-high-emphasis">
        No hay transferencias registradas
      </h3>
      <p class="text-body-2 text-medium-emphasis max-w-md mx-auto mt-1 mb-6">
        Registra movimientos entre tus cuentas bancarias o cajas de efectivo.
      </p>
      <VBtn color="primary" variant="elevated" prepend-icon="ri-add-line" class="font-weight-semibold"
        @click="openTransferDialog">
        Registrar Primera Transferencia
      </VBtn>
    </VCard>

    <!-- Contenedor v-else para transferencias existentes (Móvil + Desktop + Paginación) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4 mobile-card-list-container">
        <div v-if="loading || isPageChanging" class="d-flex flex-column gap-3">
          <div v-for="n in 3" :key="n" class="pa-4 rounded-xl border bg-surface">
            <div class="shimmer-line w-50 mb-2" />
            <div class="shimmer-line w-75 mb-3" />
            <div class="shimmer-line w-40" />
          </div>
        </div>
        <div v-else-if="!allFilteredTransfers.length" class="text-center pa-8 rounded-xl border bg-surface">
          <VAvatar size="56" color="primary" variant="tonal" class="mb-3">
            <VIcon size="28" icon="ri-arrow-left-right-line" />
          </VAvatar>
          <p class="text-body-1 font-weight-bold mb-1">
            No se encontraron transferencias
          </p>
          <p class="text-caption text-medium-emphasis mb-0">
            Intenta cambiar los términos de búsqueda o registra una transferencia.
          </p>
        </div>
        <div v-for="transfer in paginatedTransfers" v-else :key="`mob-tr-${transfer.id}`"
          class="mobile-transfer-card pa-4 rounded-xl border bg-surface">
          <!-- Fila Superior: N° Documento, Fecha y Tipo -->
          <div class="d-flex align-center justify-space-between pb-2 border-b mb-2 flex-wrap gap-1.5">
            <div class="d-flex align-center gap-1.5">
              <span class="text-caption font-weight-black text-high-emphasis font-mono">
                {{ getTransferDocNumber(transfer) }}
              </span>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                · {{ formatDate(transfer.transfer_date || transfer.created_at) }}
              </span>
            </div>
            <div class="status-pill-clean status-transfer">
              <span class="status-dot" />
              <span>Transfer.</span>
            </div>
          </div>

          <!-- Fila Central: Avatar, Descripción y Flujo de Cuentas -->
          <div class="d-flex align-start gap-3 mb-2.5">
            <VAvatar size="40" color="info" variant="tonal" rounded="circle" class="flex-shrink-0 mt-0.5">
              <VIcon icon="ri-arrow-left-right-line" size="20" />
            </VAvatar>
            <div class="min-w-0 flex-grow-1">
              <div class="font-weight-bold text-high-emphasis text-body-2 cursor-pointer"
                @click="openNoteDialog(transfer)">
                {{ transfer.description || 'Transferencia entre cuentas' }}
              </div>
              <div class="d-flex align-center gap-1.5 flex-wrap mt-1 text-caption">
                <span class="font-weight-medium text-slate-700">
                  {{ cleanAccountName(getAccountName(transfer.source_account)) }}
                </span>
                <VIcon icon="ri-arrow-right-line" size="12" class="text-slate-400" />
                <span class="font-weight-bold text-primary">
                  {{ cleanAccountName(getAccountName(transfer.destination_account)) }}
                </span>
              </div>
            </div>
          </div>

          <!-- Comprobante si existe -->
          <div v-if="hasAttachments(transfer)"
            class="d-flex align-center gap-2 mb-2 pa-2 rounded-lg bg-slate-50 border">
            <div v-if="hasImageAttachment(transfer)"
              class="position-relative cursor-pointer attachment-thumb-wrapper"
              title="Clic para ver foto en tamaño completo" @click="previewTransferPhoto(transfer)">
              <VAvatar size="34" rounded="lg" class="border elevation-1 attachment-thumbnail">
                <VImg :src="getFirstImageUrl(transfer)" cover />
              </VAvatar>
              <span v-if="getAttachmentsCount(transfer) > 1" class="attachment-count-badge">
                +{{ getAttachmentsCount(transfer) - 1 }}
              </span>
            </div>
            <VIcon v-else icon="ri-file-text-line" size="18" color="primary" />
            <span class="text-caption font-weight-medium text-medium-emphasis">
              {{ getAttachmentsCount(transfer) }} {{ getAttachmentsCount(transfer) === 1 ? 'comprobante adjunto' :
                'comprobantes adjuntos' }}
            </span>
            <VBtn size="x-small" variant="tonal" color="primary" class="ms-auto" @click="previewTransferPhoto(transfer)">
              Ver
            </VBtn>
          </div>

          <!-- Fila Inferior: Monto y Acciones -->
          <div class="d-flex align-center justify-space-between pt-2 border-t flex-wrap gap-2">
            <div>
              <span class="text-caption text-medium-emphasis d-block" style="font-size: 0.68rem;">MONTO</span>
              <span class="text-h6 font-weight-black font-mono text-high-emphasis">
                {{ formatCurrency(transfer.amount) }}
              </span>
            </div>

            <div class="d-flex align-center gap-1 ms-auto listing-item-actions">
              <VBtn icon="ri-file-text-line" size="small" variant="tonal" color="info" class="rounded-lg"
                title="Ver Nota" @click="openNoteDialog(transfer)" />
              <VBtn v-if="can('edit_transfer')" icon="ri-pencil-line" size="small" variant="tonal" color="warning"
                class="rounded-lg" title="Editar" @click="openEditDialog(transfer)" />
              <VBtn v-if="can('delete_transfer')" icon="ri-delete-bin-line" size="small" variant="tonal" color="error"
                class="rounded-lg" title="Eliminar" @click="deleteTransfer(transfer)" />
            </div>
          </div>
        </div>
      </div>

      <!-- Lista de Transferencias Unificada Desktop (d-none d-md-block) -->
      <VCard
        class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface table-card-responsive position-relative">
        <VProgressLinear v-if="loading || isPageChanging" indeterminate color="primary" height="3" class="position-absolute"
          style="top: 0; left: 0; right: 0; z-index: 10;" />

        <VTable hover class="transfers-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 145px; white-space: nowrap;">
                Documento
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 190px;">
                Descripción
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 165px; white-space: nowrap;">
                Cuenta Origen
              </th>
              <th class="text-center py-3 px-1" style="width: 34px;" aria-label="Dirección" />
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 165px; white-space: nowrap;">
                Cuenta Destino
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 120px; white-space: nowrap;">
                Comprobante
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 125px; white-space: nowrap;">
                Monto
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 110px; white-space: nowrap;">
                Acciones
              </th>
            </tr>
          </thead>

          <!-- Cargando (Skeleton Rows) -->
          <tbody v-if="loading || isPageChanging">
            <tr v-for="n in 5" :key="'skel-tr-' + n" class="skeleton-row align-middle">
              <td class="py-4">
                <div class="shimmer-line mb-1" style="width: 95px; height: 16px;" />
                <div class="shimmer-line" style="width: 75px; height: 11px;" />
              </td>
              <td class="py-4">
                <div class="shimmer-line" style="width: 180px; height: 16px;" />
              </td>
              <td class="py-4">
                <div class="shimmer-line" style="width: 120px; height: 16px;" />
              </td>
              <td class="py-4 text-center px-1">
                <div class="shimmer-line mx-auto" style="width: 16px; height: 14px;" />
              </td>
              <td class="py-4">
                <div class="shimmer-line" style="width: 120px; height: 16px;" />
              </td>
              <td class="py-4 text-center">
                <div class="shimmer-chip mx-auto" style="width: 70px; height: 26px;" />
              </td>
              <td class="py-4 text-right">
                <div class="shimmer-line ms-auto" style="width: 80px; height: 18px;" />
              </td>
              <td class="py-4 text-center">
                <div class="d-flex justify-center align-center gap-1">
                  <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                  <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                </div>
              </td>
            </tr>
          </tbody>

          <!-- Sin resultados filtrados -->
          <tbody v-else-if="!allFilteredTransfers.length">
            <tr>
              <td colspan="8" class="text-center py-12 text-medium-emphasis">
                <VAvatar color="primary" variant="tonal" size="64" class="mb-3">
                  <VIcon icon="ri-inbox-line" size="32" color="primary" />
                </VAvatar>
                <div class="text-h6 font-weight-bold text-high-emphasis">
                  Sin transferencias encontradas
                </div>
                <div class="text-body-2 text-medium-emphasis mt-1">
                  Prueba cambiando el término de búsqueda o limpia el filtro aplicado.
                </div>
              </td>
            </tr>
          </tbody>

          <!-- Datos reales (Una sola fila por transferencia, plana) -->
          <tbody v-else>
            <tr v-for="transfer in paginatedTransfers" :key="transfer.id" class="transfer-table-row">
              <!-- 1. Documento + Fecha pequeña debajo -->
              <td class="py-3" style="white-space: nowrap;">
                <div class="d-flex flex-column cursor-pointer"
                  title="Clic para ver nota completa y comprobantes" @click="openNoteDialog(transfer)">
                  <div class="d-flex align-center gap-1.5">
                    <VIcon icon="ri-file-text-line" size="14" class="text-medium-emphasis flex-shrink-0" />
                    <span class="font-weight-bold text-body-2 font-mono text-high-emphasis">
                      {{ getTransferDocNumber(transfer) }}
                    </span>
                  </div>
                  <div class="d-flex align-center gap-1 text-caption text-medium-emphasis mt-0.5"
                    style="font-size: 0.72rem; line-height: 1.2;">
                    <VIcon icon="ri-calendar-line" size="11" class="text-slate-400 flex-shrink-0" />
                    <span>{{ formatDate(transfer.transfer_date || transfer.created_at) }}</span>
                  </div>
                </div>
              </td>

              <!-- 2. Descripción -->
              <td class="py-3">
                <div class="cursor-pointer text-left font-weight-medium text-body-2 text-high-emphasis line-clamp-2"
                  title="Clic para ver nota completa y comprobantes" @click="openNoteDialog(transfer)">
                  {{ transfer.description || 'Transferencia entre cuentas' }}
                </div>
              </td>

              <!-- 3. Cuenta Origen -->
              <td class="py-3" style="white-space: nowrap;">
                <div class="d-flex align-center gap-2">
                  <VAvatar size="28" color="secondary" variant="tonal" rounded="circle" class="flex-shrink-0">
                    <VIcon size="14"
                      :icon="getAccountName(transfer.source_account).toLowerCase().includes('efectivo') || getAccountName(transfer.source_account).toLowerCase().includes('caja') ? 'ri-money-dollar-circle-line' : 'ri-bank-line'" />
                  </VAvatar>
                  <span class="text-body-2 font-weight-medium text-high-emphasis">
                    {{ cleanAccountName(getAccountName(transfer.source_account)) }}
                  </span>
                </div>
              </td>

              <!-- 4. Flecha (sin encabezado) -->
              <td class="py-3 text-center px-1" style="white-space: nowrap;">
                <VIcon icon="ri-arrow-right-line" size="16" class="text-slate-400" />
              </td>

              <!-- 5. Cuenta Destino -->
              <td class="py-3" style="white-space: nowrap;">
                <div class="d-flex align-center gap-2">
                  <VAvatar size="28" color="primary" variant="tonal" rounded="circle" class="flex-shrink-0">
                    <VIcon size="14"
                      :icon="getAccountName(transfer.destination_account).toLowerCase().includes('efectivo') || getAccountName(transfer.destination_account).toLowerCase().includes('caja') ? 'ri-money-dollar-circle-line' : 'ri-bank-line'" />
                  </VAvatar>
                  <span class="text-body-2 font-weight-bold text-primary">
                    {{ cleanAccountName(getAccountName(transfer.destination_account)) }}
                  </span>
                </div>
              </td>

              <!-- 6. Comprobante -->
              <td class="py-3 text-center" style="white-space: nowrap;">
                <div v-if="hasAttachments(transfer)" class="d-flex align-center justify-center gap-1">
                  <!-- Miniatura interactiva de foto -->
                  <div v-if="hasImageAttachment(transfer)"
                    class="position-relative cursor-pointer attachment-thumb-wrapper"
                    title="Clic para ver foto en tamaño completo" @click="previewTransferPhoto(transfer)">
                    <VAvatar size="34" rounded="lg" class="border elevation-1 attachment-thumbnail">
                      <VImg :src="getFirstImageUrl(transfer)" cover />
                    </VAvatar>
                    <span v-if="getAttachmentsCount(transfer) > 1" class="attachment-count-badge">
                      +{{ getAttachmentsCount(transfer) - 1 }}
                    </span>
                  </div>

                  <!-- Icono si solo es PDF o documento -->
                  <VBtn v-else size="small" variant="tonal" color="primary" icon="ri-file-text-line"
                    title="Ver documento adjunto" @click="previewTransferPhoto(transfer)" />

                  <!-- Botón rápido de descarga directa -->
                  <VBtn title="Descargar Foto / Comprobante" size="x-small" variant="text" color="secondary"
                    icon="ri-download-2-line" @click.stop="downloadFirstAttachment(transfer)" />
                </div>

                <!-- Si no tiene comprobante aún -->
                <div v-else class="d-flex justify-center align-center">
                  <VBtn size="x-small" variant="tonal" color="primary" class="font-weight-medium rounded-pill px-2.5"
                    prepend-icon="ri-attachment-2" title="Adjuntar foto o comprobante" @click="openAttachDialog(transfer)">
                    <span>Adjuntar</span>
                  </VBtn>
                </div>
              </td>

              <!-- 7. Monto -->
              <td class="py-3 text-right" style="white-space: nowrap;">
                <span class="text-subtitle-1 font-weight-bold font-mono text-high-emphasis">
                  {{ formatCurrency(transfer.amount) }}
                </span>
              </td>

              <!-- 8. Acciones -->
              <td class="py-3 text-center" style="white-space: nowrap;">
                <div class="d-flex align-center justify-center gap-1">
                  <!-- Ver Nota y Comprobantes -->
                  <VBtn title="Ver Nota y Comprobantes" size="small" variant="tonal" color="info" icon="ri-eye-line"
                    @click="openNoteDialog(transfer)" />

                  <!-- Editar -->
                  <VBtn v-if="can('edit_transfer')" size="small" color="warning" variant="tonal" icon="ri-pencil-line"
                    title="Editar Transferencia" @click="openEditDialog(transfer)" />

                  <!-- Menú Más Opciones -->
                  <VBtn v-if="can('delete_transfer')" size="small" color="secondary" variant="tonal"
                    icon="ri-more-2-line" title="Más opciones">
                    <VIcon icon="ri-more-2-line" size="18" />
                    <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                      <VList density="compact" elevation="4" class="py-1 rounded-lg border" min-width="180">
                        <VListItem prepend-icon="ri-delete-bin-line" title="Eliminar Registro"
                          class="text-error text-body-2" @click="deleteTransfer(transfer)" />
                      </VList>
                    </VMenu>
                  </VBtn>
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCard>

      <!-- Paginación -->
      <VCard v-if="allFilteredTransfers.length > 0" class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
        <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100">
          <div class="d-flex align-center gap-4 flex-wrap">
            <div class="text-body-2 text-medium-emphasis">
              Mostrando <strong class="text-high-emphasis">{{ paginatedTransfers.length > 0 ? `${(currentPage - 1) * itemsPerPage + 1}–${(currentPage - 1) * itemsPerPage + paginatedTransfers.length}` : 0 }}</strong> de <strong
                class="text-high-emphasis">{{ allFilteredTransfers.length }}</strong> transferencias
            </div>
            <div class="d-flex align-center gap-2" style="min-width: 140px;">
              <span class="text-caption text-medium-emphasis">Por pág:</span>
              <VSelect v-model="itemsPerPage" :items="[10, 15, 25, 50, 100]" variant="outlined" density="compact"
                hide-details style="max-width: 95px;" @update:model-value="currentPage = 1" />
            </div>
          </div>
          <VPagination v-if="totalPages > 1" v-model="currentPage" :length="totalPages" :disabled="loading || isPageChanging"
            rounded="circle" :total-visible="$vuetify.display.xs ? 4 : 7"
            :size="$vuetify.display.xs ? 'small' : 'default'" density="comfortable" color="primary" class="my-0"
            @update:model-value="handlePageChange" />
        </div>
      </VCard>
    </div>
  </div>

  <!-- Modal Ver Nota de Transferencia -->
  <MovementReceiptNoteDialog v-model="showNoteDialog" :movement="selectedTransferForNote" :accounts="accounts"
    @updated="loadTransfers" />

  <!-- Diálogo de Gestión de Comprobantes Adjuntos -->
  <AttachReceiptsDialog v-if="selectedTransferReceipt" :is-dialog-visible="isReceiptsDialogVisible"
    attachable-type="internal_transfer" :attachable-id="selectedTransferReceipt.id"
    :title="`Comprobantes de ${selectedTransferReceipt.description || getTransferDocNumber(selectedTransferReceipt)}`"
    :identifier="getTransferDocNumber(selectedTransferReceipt)" :party-name="selectedTransferReceipt.description"
    @update:is-dialog-visible="val => { isReceiptsDialogVisible = val; if (!val) selectedTransferReceipt = null; }"
    @updated="loadTransfers" />

  <!-- Lightbox / Visor de Fotos en Pantalla Completa con Descarga -->
  <VDialog v-model="isPhotoViewerVisible" max-width="920" scrollable class="photo-viewer-dialog">
    <VCard class="rounded-xl overflow-hidden elevation-10">
      <!-- Header del Visor Primary -->
      <VCardTitle
        class="d-flex align-center justify-space-between bg-primary text-white pa-3 pa-sm-4 flex-none gap-2">
        <div class="d-flex align-center gap-2 gap-sm-3 overflow-hidden me-1" style="min-width: 0; flex: 1 1 auto;">
          <VAvatar color="white" variant="tonal" size="36" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-image-line" color="white" size="20" />
          </VAvatar>
          <div style="min-width: 0;" class="overflow-hidden">
            <div class="text-subtitle-1 font-weight-bold text-white leading-tight text-truncate">
              {{ currentActivePhoto?.file_name || 'Comprobante de Pago' }}
            </div>
            <div class="text-caption text-white opacity-80 text-truncate">
              Archivo {{ currentPhotoIndex + 1 }} de {{ currentPhotoList.length }}
              <span v-if="currentPhotoTransfer"> • {{ getTransferDocNumber(currentPhotoTransfer) }}</span>
            </div>
          </div>
        </div>
        <div class="d-flex align-center gap-1 gap-sm-2 flex-shrink-0">
          <VBtn color="white" variant="tonal" size="small" class="font-weight-medium text-white me-1"
            :loading="isDownloading" @click="downloadAttachment(currentActivePhoto)">
            <VIcon icon="ri-download-2-line" :class="{ 'me-sm-1': true }" />
            <span class="d-none d-sm-inline">Descargar</span>
          </VBtn>
          <VBtn icon="ri-close-line" variant="text" color="white" size="small"
            @click="isPhotoViewerVisible = false" />
        </div>
      </VCardTitle>

      <!-- Cuerpo del Visor -->
      <VCardText class="pa-2 pa-sm-4 d-flex align-center justify-center position-relative"
        style="min-height: 380px; max-height: 75vh; overflow: auto; background: rgba(var(--v-theme-on-surface), 0.04);">
        <!-- Navegación Anterior -->
        <VBtn v-if="currentPhotoList.length > 1" icon="ri-arrow-left-s-line" variant="elevated" color="primary"
          class="position-absolute elevation-4" style="left: 12px; z-index: 10;" :disabled="currentPhotoIndex === 0"
          @click="currentPhotoIndex--" />

        <!-- Visualización de Imagen -->
        <div v-if="isCurrentPhotoAnImage" class="d-flex align-center justify-center w-100 h-100 pa-2">
          <img :src="getAttachmentUrl(currentActivePhoto)" :alt="currentActivePhoto?.file_name || 'Comprobante'"
            class="img-fluid rounded-xl elevation-4 border"
            style="max-width: 100%; max-height: 68vh; object-fit: contain; background: transparent;">
        </div>

        <!-- Visualización si es PDF -->
        <div v-else class="d-flex flex-column align-center justify-center pa-4 pa-sm-8 text-center">
          <VAvatar color="error" size="64" variant="tonal" class="mb-3">
            <VIcon icon="ri-file-pdf-2-line" size="36" />
          </VAvatar>
          <div class="text-subtitle-1 font-weight-bold mb-1 text-high-emphasis text-truncate"
            style="max-width: 280px;">
            Documento PDF
          </div>
          <div class="text-caption text-medium-emphasis mb-4 text-truncate" style="max-width: 280px;">
            {{ currentActivePhoto?.file_name }}
          </div>
          <div class="d-flex flex-column flex-sm-row gap-2 w-100 justify-center" style="max-width: 320px;">
            <VBtn color="primary" variant="elevated" prepend-icon="ri-external-link-line" target="_blank"
              :href="getAttachmentUrl(currentActivePhoto)" size="small">
              Abrir PDF en pestaña
            </VBtn>
            <VBtn color="success" variant="tonal" prepend-icon="ri-download-2-line" size="small"
              @click="downloadAttachment(currentActivePhoto)">
              Descargar PDF
            </VBtn>
          </div>
        </div>

        <!-- Navegación Siguiente -->
        <VBtn v-if="currentPhotoList.length > 1" icon="ri-arrow-right-s-line" variant="elevated" color="primary"
          class="position-absolute elevation-4" style="right: 12px; z-index: 10;"
          :disabled="currentPhotoIndex === currentPhotoList.length - 1" @click="currentPhotoIndex++" />
      </VCardText>

      <!-- Footer del Visor -->
      <VCardActions
        class="pa-3 pa-sm-4 bg-surface border-t d-flex flex-column flex-sm-row justify-space-between align-stretch align-sm-center flex-none gap-2">
        <div
          class="text-caption text-medium-emphasis font-weight-medium text-center text-sm-start order-1 order-sm-0">
          <span v-if="currentActivePhoto?.file_size">
            Tamaño: {{ (currentActivePhoto.file_size / 1024).toFixed(1) }} KB
          </span>
        </div>
        <div class="photo-viewer-buttons d-flex flex-column flex-sm-row gap-2 order-0 order-sm-1">
          <VBtn variant="elevated" color="primary" size="small" prepend-icon="ri-attachment-2"
            class="font-weight-medium"
            @click="() => { isPhotoViewerVisible = false; openAttachDialog(currentPhotoTransfer); }">
            Gestionar Adjuntos
          </VBtn>
          <VBtn variant="outlined" prepend-icon="ri-close-line" color="secondary" size="small"
            class="font-weight-medium px-4" @click="isPhotoViewerVisible = false">
            Cerrar
          </VBtn>
        </div>
      </VCardActions>
    </VCard>
  </VDialog>

  <!-- Modal de transferencias -->
  <TransferDialog v-model="showTransferDialog" :transfer-data="editingTransfer" @transferred="onTransferred" />

  <!-- Modal Confirmar Eliminación Estándar del Sistema -->
  <VDialog v-model="showDeleteDialog" scrollable max-width="500" persistent transition="dialog-bottom-transition">
    <VCard class="custom-dialog-card elevation-12">
      <!-- Header Banner Primary (Color del sistema) -->
      <div class="custom-dialog-header-primary">
        <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
          :disabled="loader.loading" @click="closeDeleteDialog" />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-delete-bin-line" />
        </div>
        <h3 class="custom-dialog-title">
          Eliminar Transferencia
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción revertirá la transferencia de fondos entre cuentas
        </p>
      </div>

      <VCardText class="pa-6">
        <div class="text-center">
          <!-- Transfer Avatar -->
          <VAvatar size="72" color="primary" variant="tonal" class="mb-3">
            <VIcon icon="ri-arrow-left-right-line" size="36" />
          </VAvatar>

          <!-- Transfer Info Summary -->
          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis">
              ¿Eliminar esta transferencia?
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              Monto a revertir: <strong class="text-error font-weight-bold font-mono">{{
                formatCurrency(transferToDelete?.amount) }}</strong>
            </p>

            <!-- Detalles en Card Plana -->
            <div class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat">
              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Cuenta Origen (Sale de):</span>
                <span class="text-caption font-weight-bold text-error">
                  {{ getAccountName(transferToDelete?.source_account) }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Cuenta Destino (Ingresa a):</span>
                <span class="text-caption font-weight-bold text-success">
                  {{ getAccountName(transferToDelete?.destination_account) }}
                </span>
              </div>

              <div v-if="transferToDelete?.description" class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Descripción:</span>
                <span class="text-caption text-high-emphasis text-truncate" style="max-width: 220px;">
                  {{ transferToDelete.description }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Fecha:</span>
                <span class="text-caption font-mono font-weight-medium">
                  {{ formatDate(transferToDelete?.transfer_date || transferToDelete?.created_at) }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Monto Transferido:</span>
                <span class="text-caption font-weight-bold text-primary font-mono">
                  {{ formatCurrency(transferToDelete?.amount) }}
                </span>
              </div>
            </div>

            <div
              class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium text-center">
              <VIcon icon="ri-error-warning-line" size="16" />
              <span>Esta acción revertirá los fondos a sus cuentas de origen y destino originales.</span>
            </div>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;">
        <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium" height="40" :disabled="loader.loading" @click="closeDeleteDialog">
          Cancelar
        </VBtn>
        <VBtn color="error" variant="elevated" prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold elevation-2" height="40" :loading="loader.loading"
          @click="confirmDeleteTransfer">
          Confirmar Eliminación
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
<route lang="yaml">
meta:
  navActiveLink: 'transfers'
</route>
