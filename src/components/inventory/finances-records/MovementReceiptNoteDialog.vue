<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { $api, getApiBaseUrl } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import ReceiptUploader from '@/components/common/ReceiptUploader.vue'
import InvoicePdfPreviewDialog from '@/components/inventory/invoices/InvoicePdfPreviewDialog.vue'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  movement: {
    type: Object,
    default: null,
  },
  accounts: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:modelValue', 'updated', 'view-sale', 'view-invoice', 'view-work-order'])

const { showNotification } = useGlobalToast()

// Estados locales
const isLoadingAttachments = ref(false)
const attachments = ref([])
const showUploader = ref(false)
const newReceiptFiles = ref([])
const isUploading = ref(false)
const isDownloadingPdf = ref(false)

// Estados de carga de ítems y detalle completo del movimiento
const isLoadingDetail = ref(false)
const detailData = ref(null)
const isInvoicePdfPreviewVisible = ref(false)

const items = computed(() => detailData.value?.items || [])
const party = computed(() => detailData.value?.party || null)
const vehicle = computed(() => detailData.value?.vehicle || null)
const transferInfo = computed(() => detailData.value?.transfer_info || null)
const totals = computed(() => detailData.value?.totals || null)
const sourceType = computed(() => detailData.value?.source_type || null)
const sourceId = computed(() => detailData.value?.source_id || null)
const sourceData = computed(() => detailData.value?.source_data || null)

const loadDetail = async () => {
  if (!props.movement?.id) {
    detailData.value = null
    return
  }
  isLoadingDetail.value = true
  try {
    const res = await $api(`financial-movements/${props.movement.id}`)
    if (res && res.status === 'success') {
      detailData.value = res
    }
  } catch (e) {
    console.error('Error al cargar detalle del movimiento:', e)
  } finally {
    isLoadingDetail.value = false
  }
}

const openFullSource = () => {
  if (sourceType.value === 'sale') {
    emit('view-sale', sourceData.value || { id: sourceId.value })
    closeDialog()
  } else if (sourceType.value === 'invoice') {
    emit('view-invoice', sourceData.value || { id: sourceId.value })
    closeDialog()
  } else if (sourceType.value === 'work_order') {
    emit('view-work-order', sourceId.value)
    closeDialog()
  }
}

const openInvoicePdfPreview = () => {
  if (sourceType.value === 'invoice' && (sourceData.value?.id || sourceId.value)) {
    isInvoicePdfPreviewVisible.value = true
  }
}

const invoiceObjectForPdf = computed(() => {
  if (sourceType.value !== 'invoice') return null
  const sd = sourceData.value || {}

  return {
    id: sd.id || sourceId.value,
    invoice_number: sd.invoice_number || docNumber.value,
    document_type: sd.document_type || 'invoice',
    supplier: sd.supplier || (party.value ? { name: party.value.name, ruc: party.value.document } : null),
  }
})

const getItemTypeBadge = item => {
  if (item.usage_type === 'workshop_consumable' || item.usage_type === 'expense') {
    return { label: 'Gasto Taller', color: 'warning', icon: 'ri-tools-line' }
  }
  if (item.usage_type === 'workshop_stock_unit' || Number(item.item_type) === 3) {
    return { label: 'Insumo Envase', color: 'info', icon: 'ri-box-3-line' }
  }
  if (item.is_service || (sourceType.value !== 'invoice' && Number(item.item_type) === 2)) {
    return { label: 'Servicio', color: 'primary', icon: 'ri-customer-service-2-line' }
  }
  if (sourceType.value === 'invoice' && Number(item.item_type) === 2) {
    return { label: 'Gasto Taller', color: 'warning', icon: 'ri-tools-line' }
  }

  return { label: 'Producto', color: 'success', icon: 'ri-shopping-cart-2-line' }
}

// Visor de foto en grande
const isLightboxOpen = ref(false)
const activePhotoIndex = ref(0)

// Helper para obtener URL completa
const getFullUrl = path => {
  if (!path) return ''
  let raw = ''
  if (typeof path === 'object' && path !== null) {
    raw = path.file_path || path.url || ''
  } else {
    raw = String(path)
  }
  if (!raw) return ''

  let cleanPath = raw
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

// Tipo de movimiento normalizado
const movementType = computed(() => {
  if (!props.movement) return 'income'
  const t = props.movement.type
  if (t === 0 || t === '0' || t === 'income') return 'income'
  if (t === 1 || t === '1' || t === 'expense') return 'expense'
  if (t === 'transfer' || t === 'internal_transfer') return 'transfer'

  return 'income'
})

const typeTitle = computed(() => {
  switch (movementType.value) {
    case 'income':
      return 'Nota de Ingreso'
    case 'expense':
      return 'Nota de Egreso'
    case 'transfer':
      return 'Comprobante de Transferencia'
    default:
      return 'Nota de Movimiento'
  }
})

const typeIcon = computed(() => {
  switch (movementType.value) {
    case 'income':
      return 'ri-arrow-down-circle-fill'
    case 'expense':
      return 'ri-arrow-up-circle-fill'
    case 'transfer':
      return 'ri-arrow-left-right-line'
    default:
      return 'ri-exchange-funds-line'
  }
})

const typeColor = computed(() => {
  switch (movementType.value) {
    case 'income':
      return 'success'
    case 'expense':
      return 'error'
    case 'transfer':
      return 'info'
    default:
      return 'primary'
  }
})

// Código o número de documento
const docNumber = computed(() => {
  if (!props.movement) return '-'
  const m = props.movement

  // 1. Factura o código en el movimiento
  if (m.invoice_number) return m.invoice_number
  if (m.work_order_number) return m.work_order_number

  // 2. En metadata
  let meta = m.metadata
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta) } catch (e) { meta = {} }
  }
  if (meta) {
    if (meta.invoice) return meta.invoice
    if (meta.work_order) return meta.work_order
    if (meta.invoice_number) return meta.invoice_number
    if (meta.work_order_number) return meta.work_order_number
    if (meta.document_number) return meta.document_number
  }

  // 3. En movable o finance_record
  const movable = m.movable
  if (movable) {
    if (movable.finance_record?.invoice_number) return movable.finance_record.invoice_number
    if (movable.finance_record?.work_order_number) return movable.finance_record.work_order_number
    if (movable.invoice_number) return movable.invoice_number
    if (movable.work_order_number) return movable.work_order_number
    if (movable.number) return movable.number
  }

  if (movementType.value === 'transfer') {
    return `TRANS-${String(m.id || '').padStart(4, '0')}`
  }

  return `#${m.id || '-'}`
})

// Formato de moneda
const formatCurrency = val => {
  const num = Number(val || 0)

  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(num)
}

// Formato de fecha larga
const formattedDate = computed(() => {
  if (!props.movement?.entry_date) return '-'
  const rawDate = props.movement.entry_date
  try {
    const parts = String(rawDate).split('T')[0].split('-')
    if (parts.length === 3) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))

      return d.toLocaleDateString('es-EC', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    }
  } catch (e) {
    return rawDate
  }

  return rawDate
})

// Cargar catálogo de cuentas para resolver bank_name
const fetchedAccounts = ref([])

const loadAccounts = async () => {
  if (fetchedAccounts.value.length === 0) {
    try {
      const response = await $api('accounts')

      fetchedAccounts.value = response || []
    } catch (e) {
      console.warn('Error al cargar cuentas en MovementReceiptNoteDialog:', e)
    }
  }
}

const allAccounts = computed(() => {
  const merged = [...(props.accounts || []), ...(fetchedAccounts.value || [])]
  const map = new Map()

  merged.forEach(a => { if (a && a.id) map.set(String(a.id), a) })

  return Array.from(map.values())
})

const getCleanAccountName = (accObj, accId, fallbackStr) => {
  if (accObj) {
    if (typeof accObj === 'object') {
      const bName = accObj.bank_name || accObj.name || accObj.account_name
      if (bName) return bName.replace(/\(EFECTIVO\)/gi, '').replace(/\(TRANSFERENCIA\)/gi, '').trim()
    } else if (typeof accObj === 'string' && accObj !== 'Origen' && accObj !== 'Destino') {
      return accObj
    }
  }
  if (accId) {
    const found = allAccounts.value.find(a => String(a.id) === String(accId))
    if (found) {
      const bName = found.bank_name || found.name || found.account_name
      if (bName) return bName.replace(/\(EFECTIVO\)/gi, '').replace(/\(TRANSFERENCIA\)/gi, '').trim()
    }
  }

  return fallbackStr
}

// Nombre de la cuenta origen / destino
const accountInfo = computed(() => {
  if (!props.movement) return { from: 'N/A', to: 'N/A', single: 'N/A' }
  const m = props.movement

  let meta = m.metadata
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta) } catch (e) { meta = {} }
  }

  if (movementType.value === 'transfer') {
    const fromId = m.from_account_id || m.source_account_id || meta?.from_account || (typeof m.source_account === 'object' ? m.source_account.id : (typeof m.source_account === 'number' || typeof m.source_account === 'string' ? m.source_account : null))
    const toId = m.to_account_id || m.destination_account_id || meta?.to_account || (typeof m.destination_account === 'object' ? m.destination_account.id : (typeof m.destination_account === 'number' || typeof m.destination_account === 'string' ? m.destination_account : null))

    const fromObj = m.from_account || m.source_account || meta?.from_account_name || m.from_account_name || m.source_account_name
    const toObj = m.to_account || m.destination_account || meta?.to_account_name || m.to_account_name || m.destination_account_name

    const fromName = getCleanAccountName(fromObj, fromId, 'Cuenta Origen')
    const toName = getCleanAccountName(toObj, toId, 'Cuenta Destino')

    return {
      from: fromName,
      to: toName,
      single: `${fromName} → ${toName}`,
    }
  }

  const singleName = getCleanAccountName(m.account, m.account_id, 'Caja / Cuenta Principal')

  return { single: singleName }
})

// Método de pago
const paymentMethod = computed(() => {
  if (!props.movement) return '-'
  const m = props.movement

  if (m.payment_method) return m.payment_method

  let meta = m.metadata
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta) } catch (e) { meta = {} }
  }
  if (meta?.payment_method) return meta.payment_method

  if (movementType.value === 'transfer') return 'Transferencia Interna'

  return 'Efectivo / Transferencia'
})

// ID para adjuntos
const attachableData = computed(() => {
  if (!props.movement) return { type: 'financial_movement', id: 0, identifier: '-' }
  const m = props.movement

  let meta = m.metadata
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta) } catch (e) { meta = {} }
  }

  // 1. Si es Aporte de Capital
  if (m.partner_id || m.partner_nombre || m.type === 'aporte' || m.movable_type?.includes('AporteCapital')) {
    return {
      type: 'aporte',
      id: m.movable_id || m.id,
      identifier: `APORTE-${String(m.id).padStart(5, '0')}`,
    }
  }

  // 2. Si es Pago / Adelanto de Empleado
  if (m.movable_type?.includes('EmployeePayment') || m.type === 'payment' || m.referencia === 'employee_payment' || String(m.type).toLowerCase() === 'pago') {
    return {
      type: 'employee_payment',
      id: m.movable_id || m.id,
      identifier: docNumber.value,
    }
  }

  if (m.movable_type?.includes('EmployeeAdvance') || m.referencia === 'employee_advance') {
    return {
      type: 'employee_advance',
      id: m.movable_id || m.id,
      identifier: docNumber.value,
    }
  }

  // 3. Si es Transferencia Interna
  if (movementType.value === 'transfer' || m.movable_type?.includes('InternalTransfer')) {
    return {
      type: 'internal_transfer',
      id: m.movable_id || m.id,
      identifier: docNumber.value,
    }
  }

  // 4. Si es Venta
  if (m.movable_type?.includes('Sale')) {
    return {
      type: 'sale',
      id: m.movable_id || m.id,
      identifier: docNumber.value,
    }
  }

  // 5. Si es Orden de Trabajo
  if (m.movable_type?.includes('WorkOrder')) {
    return {
      type: 'work_order',
      id: m.movable_id || m.id,
      identifier: docNumber.value,
    }
  }

  // 6. Si es Factura / Compra
  if (m.movable_type?.includes('Invoice')) {
    return {
      type: 'invoice',
      id: m.movable_id || m.id,
      identifier: docNumber.value,
    }
  }

  // 7. Si es FinanceRecord (manual o PaymentDistribution)
  const finRecordId = meta?.finance_record_id || m.movable?.finance_record_id || m.movable?.finance_record?.id || m.movable?.financeRecord?.id || (m.movable_type?.includes('FinanceRecord') ? m.movable_id : null)
  if (finRecordId) {
    return {
      type: 'finance_record',
      id: finRecordId,
      identifier: docNumber.value,
    }
  }

  // 8. Fallback a Financial Movement directo
  return {
    type: 'financial_movement',
    id: m.id,
    identifier: docNumber.value,
  }
})

// Cargar archivos adjuntos del movimiento
const loadAttachments = async () => {
  if (!props.movement) {
    attachments.value = []

    return
  }

  // 1. Inicializar inmediatamente con los adjuntos directos del movimiento
  const initialAtts = (props.movement.resolved_attachments && Array.isArray(props.movement.resolved_attachments))
    ? props.movement.resolved_attachments
    : ((props.movement.attachments && Array.isArray(props.movement.attachments)) ? props.movement.attachments : [])

  attachments.value = [...initialAtts]

  isLoadingAttachments.value = true
  try {
    const params = {
      attachable_type: attachableData.value.type,
      attachable_id: attachableData.value.id,
    }

    if (attachableData.value.identifier && attachableData.value.identifier !== '-') {
      params.identifier = attachableData.value.identifier
    }

    const res = await $api('attachments', {
      method: 'GET',
      params,
    })

    let fetchedList = []
    if (Array.isArray(res)) {
      fetchedList = res
    } else if (res && Array.isArray(res.data)) {
      fetchedList = res.data
    } else if (res && Array.isArray(res.attachments)) {
      fetchedList = res.attachments
    }

    if (fetchedList.length > 0) {
      attachments.value = fetchedList
    } else if (initialAtts.length > 0) {
      attachments.value = initialAtts
    } else {
      attachments.value = []
    }
  } catch (error) {
    console.error('Error al cargar comprobantes en diálogo:', error)
    if (initialAtts.length > 0) {
      attachments.value = initialAtts
    }
  } finally {
    isLoadingAttachments.value = false
  }
}

// Guardar nuevos comprobantes subidos
const handleUploadNewReceipts = async () => {
  if (newReceiptFiles.value.length === 0) {
    showNotification('Selecciona al menos un archivo para subir', 'warning')

    return
  }

  isUploading.value = true
  try {
    const formData = new FormData()

    formData.append('attachable_type', attachableData.value.type)
    formData.append('attachable_id', attachableData.value.id)
    formData.append('identifier', attachableData.value.identifier)
    formData.append('party_name', props.movement.description || '')

    newReceiptFiles.value.forEach(f => {
      formData.append('receipts[]', f)
    })

    const res = await $api('attachments/upload', {
      method: 'POST',
      body: formData,
    })

    if (res && res.status === 'success') {
      showNotification(res.message || 'Comprobante(s) subido(s) exitosamente', 'success')
      newReceiptFiles.value = []
      showUploader.value = false
      await loadAttachments()
      emit('updated')
    }
  } catch (error) {
    console.error('Error al subir comprobantes:', error)
    showNotification('Error al guardar los comprobantes', 'error')
  } finally {
    isUploading.value = false
  }
}

// Descargar un comprobante
const downloadSingleAttachment = att => {
  if (!att) return
  const url = att.download_url || getFullUrl(att.file_path || att.url)
  const link = document.createElement('a')

  link.href = url
  link.download = att.file_name || 'comprobante'
  link.target = '_blank'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

// Descargar PDF oficial de la nota / movimiento
const downloadMovementPdf = async () => {
  if (!props.movement?.id) return

  isDownloadingPdf.value = true
  try {
    const response = await $api(`financial-movements/${props.movement.id}/pdf`, {
      method: 'GET',
      responseType: 'blob',
    })

    const blob = new Blob([response], { type: 'application/pdf' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = `comprobante_${movementType.value}_${docNumber.value}.pdf`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    showNotification('Comprobante PDF descargado exitosamente', 'success')
  } catch (e) {
    console.error('Error al descargar PDF del movimiento:', e)
    showNotification('Error al descargar el comprobante en PDF', 'error')
  } finally {
    isDownloadingPdf.value = false
  }
}

// Estado para modal de confirmación de eliminación
const isDeleteConfirmVisible = ref(false)
const attachmentToDelete = ref(null)
const isDeletingAttachment = ref(false)

const openDeleteConfirm = att => {
  attachmentToDelete.value = att
  isDeleteConfirmVisible.value = true
}

const cancelDeleteAttachment = () => {
  if (isDeletingAttachment.value) return
  isDeleteConfirmVisible.value = false
  attachmentToDelete.value = null
}

const confirmDeleteAttachment = async () => {
  if (!attachmentToDelete.value) return

  isDeletingAttachment.value = true
  try {
    const res = await $api(`attachments/${attachmentToDelete.value.id}`, { method: 'DELETE' })
    if (res && (res.status === 'success' || res.message)) {
      showNotification(res.message || 'Comprobante eliminado exitosamente', 'success')
      isDeleteConfirmVisible.value = false
      attachmentToDelete.value = null
      await loadAttachments()
      emit('updated')
      if (activePhotoIndex.value >= attachments.value.length) {
        activePhotoIndex.value = Math.max(0, attachments.value.length - 1)
      }
      if (attachments.value.length === 0) {
        isLightboxOpen.value = false
      }
    }
  } catch (error) {
    console.error('Error al eliminar adjunto:', error)
    showNotification('Error al eliminar el comprobante', 'error')
  } finally {
    isDeletingAttachment.value = false
  }
}

// Abrir foto en Lightbox
const openLightbox = idx => {
  activePhotoIndex.value = idx
  isLightboxOpen.value = true
}

const isImageFile = att => {
  return att.is_image || (att.mime_type && att.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(att.file_name || att.file_path || '')
}

const closeDialog = () => {
  emit('update:modelValue', false)
  showUploader.value = false
  newReceiptFiles.value = []
  detailData.value = null
}

watch(
  () => [props.modelValue, props.movement],
  ([visible, mov]) => {
    if (visible && mov) {
      newReceiptFiles.value = []
      showUploader.value = false
      loadAccounts()
      loadAttachments()
      loadDetail()
    }
  },
  { immediate: true },
)
</script>

<template>
  <VDialog :model-value="props.modelValue" max-width="850" scrollable persistent @update:model-value="closeDialog">
    <VCard class="rounded-xl overflow-hidden elevation-12 d-flex flex-column" style="max-height: 90vh;">
      <!-- Header Banner Primary -->
      <VCardTitle class="pa-3 pa-sm-4 bg-primary text-white d-flex align-center justify-space-between flex-none gap-2">
        <div class="d-flex align-center gap-2 gap-sm-3 overflow-hidden me-1" style="min-width: 0; flex: 1 1 auto;">
          <VAvatar color="white" variant="tonal" size="38" rounded="lg" class="flex-shrink-0">
            <VIcon :icon="typeIcon" color="white" size="22" />
          </VAvatar>
          <div style="min-width: 0;" class="overflow-hidden">
            <div class="text-subtitle-1 font-weight-bold text-white leading-tight text-truncate">
              {{ typeTitle }}
            </div>
            <div class="text-caption text-white opacity-80 text-truncate" style="font-size: 11px;">
              {{ docNumber }} • {{ formattedDate }}
            </div>
          </div>
        </div>
        <div class="d-flex align-center gap-1 flex-shrink-0">
          <VBtn color="white" variant="tonal" size="small" class="font-weight-medium text-none me-1"
            :loading="isDownloadingPdf" @click="downloadMovementPdf">
            <VIcon icon="ri-printer-line" class="me-sm-1" />
            <span class="d-none d-sm-inline">Imprimir PDF</span>
          </VBtn>
          <VBtn icon="ri-close-line" variant="text" size="small" color="white" @click="closeDialog" />
        </div>
      </VCardTitle>

      <!-- Contenido Principal con Scroll -->
      <VCardText class="pa-5 overflow-y-auto" style="flex: 1 1 auto; max-height: calc(90vh - 140px);">
        <!-- 1. Hero Box: Monto & Estado -->
        <VCard variant="outlined" class="pa-4 rounded-xl mb-5 border-light"
          style="background: linear-gradient(135deg, rgba(var(--v-theme-primary), 0.04) 0%, rgba(var(--v-theme-surface), 1) 100%);">
          <div class="d-flex flex-wrap align-center justify-space-between gap-4">
            <div>
              <div class="text-caption text-medium-emphasis text-uppercase font-weight-bold tracking-wide mb-1">
                Monto Registrado
              </div>
              <div class="text-h4 font-weight-black tracking-tight"
                :class="movementType === 'income' ? 'text-success' : (movementType === 'expense' ? 'text-error' : 'text-info')">
                {{ movementType === 'income' ? '+' : (movementType === 'expense' ? '-' : '') }}{{
                  formatCurrency(props.movement?.amount) }}
              </div>
            </div>

            <div class="d-flex flex-column align-end gap-1">
              <div class="status-pill-clean"
                :class="movementType === 'income' ? 'status-paid' : (movementType === 'expense' ? 'status-pending' : 'status-transfer')">
                <span class="status-dot" />
                <span>{{ movementType === 'income' ? 'Ingreso' : (movementType === 'expense' ? 'Egreso' :
                  'Transferencia') }}</span>
              </div>
              <span class="text-caption text-medium-emphasis">
                {{ formattedDate }}
              </span>
            </div>
          </div>
        </VCard>

        <!-- 2. Tarjeta de Datos y Desglose de la Transacción -->
        <VCard variant="flat" class="rounded-xl border pa-4 mb-5 bg-grey-lighten-5">
          <div class="text-subtitle-2 font-weight-bold text-high-emphasis mb-3 d-flex align-center gap-1">
            <VIcon icon="ri-file-list-3-line" color="primary" size="18" />
            Detalles de la Transacción
          </div>

          <VRow dense>
            <!-- Concepto / Descripción -->
            <VCol cols="12" class="mb-2">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                Concepto / Descripción
              </div>
              <div class="text-body-1 font-weight-semibold text-high-emphasis">
                {{ props.movement?.description || 'Sin descripción' }}
              </div>
            </VCol>

            <!-- Cliente o Proveedor (si existe) -->
            <VCol v-if="party" cols="12" sm="6" class="mb-2">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                {{ party.type === 'supplier' ? 'Proveedor' : (party.type === 'partner' ? 'Socio' : 'Cliente') }}
              </div>
              <div class="text-body-2 font-weight-bold text-high-emphasis d-flex align-center gap-1">
                <VIcon
                  :icon="party.type === 'supplier' ? 'ri-truck-line' : (party.type === 'partner' ? 'ri-hand-coin-line' : 'ri-user-line')"
                  size="16" color="primary" />
                <span class="text-truncate">{{ party.name }}</span>
              </div>
              <div v-if="party.document" class="text-caption text-slate-500 font-mono">
                Doc: {{ party.document }} <span v-if="party.phone">• Tel: {{ party.phone }}</span>
              </div>
            </VCol>

            <!-- Vehículo si existe -->
            <VCol v-if="vehicle" cols="12" sm="6" class="mb-2">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                Vehículo Asociado
              </div>
              <div class="text-body-2 font-weight-bold text-high-emphasis d-flex align-center gap-1">
                <VIcon icon="ri-car-line" size="16" color="indigo" />
                <span class="font-mono text-uppercase">{{ vehicle.license_plate }}</span>
                <span v-if="vehicle.brand || vehicle.model" class="text-caption text-slate-500 font-weight-normal">
                  ({{ [vehicle.brand, vehicle.model].filter(Boolean).join(' ') }})
                </span>
              </div>
            </VCol>

            <!-- Cuentas -->
            <VCol cols="12" sm="6" class="mb-2">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                {{ movementType === 'transfer' ? 'Cuentas (Origen ➔ Destino)' : (movementType === 'income' ?
                  'Cuenta Destino' : 'Cuenta Origen') }}
              </div>
              <div class="text-body-2 font-weight-bold d-flex align-center gap-1 text-primary">
                <VIcon icon="ri-bank-line" size="16" />
                {{ accountInfo.single }}
              </div>
            </VCol>

            <!-- Método de Pago -->
            <VCol cols="12" sm="6" class="mb-2">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                Método de Pago
              </div>
              <div class="text-body-2 font-weight-medium text-high-emphasis d-flex align-center gap-1">
                <VIcon icon="ri-secure-payment-line" size="16" color="secondary" />
                {{ paymentMethod }}
              </div>
            </VCol>

            <!-- Código / Número de Documento -->
            <VCol cols="12" sm="6">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                Número de Factura / OT / Código
              </div>
              <div class="text-body-2 font-weight-bold font-mono text-grey-darken-3">
                {{ docNumber }}
              </div>
            </VCol>

            <!-- ID del Registro en Sistema -->
            <VCol cols="12" sm="6">
              <div class="text-caption text-medium-emphasis font-weight-medium">
                ID de Registro
              </div>
              <div class="text-body-2 text-medium-emphasis font-mono">
                #{{ props.movement?.id || '-' }}
              </div>
            </VCol>
          </VRow>
        </VCard>

        <!-- 3. Sección de Productos / Ítems de la Operación -->
        <VCard variant="flat" class="rounded-xl border pa-4 mb-5 bg-white">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-3">
            <div class="d-flex align-center gap-2">
              <VAvatar size="30" color="primary" variant="tonal" rounded="lg">
                <VIcon icon="ri-shopping-bag-3-line" size="18" />
              </VAvatar>
              <div class="d-flex align-center gap-2">
                <span class="text-subtitle-2 font-weight-bold text-high-emphasis">
                  {{ sourceType === 'sale' ? 'Productos y Servicios Vendidos' : (sourceType === 'invoice'
                    ? 'Productos e Insumos Comprados' : (sourceType === 'work_order'
                      ? 'Servicios y Repuestos Asignados' : (sourceType
                        === 'internal_transfer' ? 'Detalle de Transferencia Bancaria' : 'Ítems y Conceptos de la Operación')))
                  }}
                </span>
                <VChip v-if="items.length > 0" size="x-small" color="primary" variant="tonal" class="font-weight-bold">
                  {{ items.length }} ítem(s)
                </VChip>
                <VChip v-if="totals?.is_shared" size="x-small" color="warning" variant="tonal" class="font-weight-bold">
                  <VIcon icon="ri-group-line" size="11" class="me-1" />
                  Compartida · Solo Taller
                </VChip>
              </div>
            </div>

            <!-- Botones de Acción para Ver Detalle Completo en Dialog Especializado -->
            <div v-if="sourceType === 'sale' || sourceType === 'invoice' || sourceType === 'work_order'"
              class="d-flex align-center gap-2 flex-wrap">
              <VBtn v-if="sourceType === 'invoice'" size="small" variant="flat" color="success"
                prepend-icon="ri-file-pdf-2-line" class="font-weight-semibold text-none"
                @click="openInvoicePdfPreview">
                Ver Factura PDF (SRI)
              </VBtn>
              <VBtn size="small" variant="tonal" color="primary" prepend-icon="ri-external-link-line"
                class="font-weight-semibold text-none" @click="openFullSource">
                <span v-if="sourceType === 'sale'">Ver Venta Completa</span>
                <span v-else-if="sourceType === 'invoice'">Ver Detalle</span>
                <span v-else-if="sourceType === 'work_order'">Ver Orden de Trabajo</span>
              </VBtn>
            </div>
          </div>

          <!-- Loading Skeleton -->
          <div v-if="isLoadingDetail" class="py-4 text-center">
            <VProgressCircular indeterminate size="28" width="3" color="primary" class="mb-2" />
            <div class="text-caption text-medium-emphasis">Cargando productos de la operación...</div>
          </div>

          <!-- Tabla de Productos / Ítems -->
          <div v-else-if="items.length > 0" class="border rounded-lg overflow-hidden">
            <VTable density="compact" class="movement-items-table">
              <thead>
                <tr class="bg-slate-50">
                  <th class="text-left font-weight-bold text-caption text-uppercase" style="width: 130px;">Código / SKU
                  </th>
                  <th class="text-left font-weight-bold text-caption text-uppercase">Descripción</th>
                  <th class="text-center font-weight-bold text-caption text-uppercase" style="width: 120px;">Tipo</th>
                  <th class="text-center font-weight-bold text-caption text-uppercase" style="width: 70px;">Cant.</th>
                  <th class="text-right font-weight-bold text-caption text-uppercase" style="width: 95px;">P. Unit</th>
                  <th class="text-right font-weight-bold text-caption text-uppercase" style="width: 105px;">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, idx) in items" :key="item.id || idx" class="item-row">
                  <td class="font-mono text-caption text-slate-600 font-weight-medium">
                    {{ item.code || '-' }}
                  </td>
                  <td>
                    <div class="font-weight-semibold text-body-2 text-slate-800">
                      {{ item.description }}
                    </div>
                  </td>
                  <td class="text-center">
                    <VChip size="x-small" :color="getItemTypeBadge(item).color" variant="tonal"
                      class="font-weight-bold">
                      <VIcon :icon="getItemTypeBadge(item).icon" size="11" class="me-1" />
                      {{ getItemTypeBadge(item).label }}
                    </VChip>
                  </td>
                  <td class="text-center font-weight-bold text-slate-700">
                    {{ item.quantity }}
                  </td>
                  <td class="text-right text-slate-600 text-body-2">
                    {{ formatCurrency(item.unit_price) }}
                  </td>
                  <td class="text-right font-weight-bold text-slate-900 text-body-2">
                    {{ formatCurrency(item.total) }}
                  </td>
                </tr>
              </tbody>
              <!-- Totales -->
              <tfoot v-if="totals">
                <tr v-if="totals.subtotal > 0 && (totals.tax > 0 || totals.discount > 0)" class="bg-slate-50">
                  <td colspan="4" class="border-0" />
                  <td class="text-right text-caption font-weight-medium text-slate-500">Subtotal:</td>
                  <td class="text-right text-caption font-weight-bold text-slate-700">{{ formatCurrency(totals.subtotal)
                  }}</td>
                </tr>
                <tr v-if="totals.discount > 0" class="bg-slate-50">
                  <td colspan="4" class="border-0" />
                  <td class="text-right text-caption font-weight-medium text-error">Descuento:</td>
                  <td class="text-right text-caption font-weight-bold text-error">-{{ formatCurrency(totals.discount) }}
                  </td>
                </tr>
                <tr v-if="totals.tax > 0" class="bg-slate-50">
                  <td colspan="4" class="border-0" />
                  <td class="text-right text-caption font-weight-medium text-slate-500">IVA:</td>
                  <td class="text-right text-caption font-weight-bold text-slate-700">{{ formatCurrency(totals.tax) }}
                  </td>
                </tr>
                <tr class="bg-slate-100 font-weight-bold">
                  <td colspan="4" class="border-0 text-caption font-weight-bold text-slate-600 text-uppercase">
                    Total {{ sourceType === 'sale' ? 'Venta' : (sourceType === 'invoice' ? (totals.is_shared ? 'Compra Taller' : 'Compra') : '') }}
                    <span v-if="totals.is_shared && totals.original_total > 0"
                      class="text-medium-emphasis font-weight-medium text-none ms-2">
                      (Factura original: {{ formatCurrency(totals.original_total) }})
                    </span>
                  </td>
                  <td class="text-right text-caption font-weight-bold text-slate-800">TOTAL:</td>
                  <td class="text-right text-subtitle-2 font-weight-black text-primary">{{ formatCurrency(totals.total
                    || props.movement?.amount) }}</td>
                </tr>
              </tfoot>
            </VTable>
          </div>

          <!-- Si es Transferencia Interna -->
          <div v-else-if="transferInfo || movementType === 'transfer'" class="pa-4 bg-slate-50 rounded-xl border">
            <div class="d-flex align-center justify-space-between flex-wrap gap-3">
              <div class="d-flex align-center gap-3 flex-grow-1">
                <div class="account-card-box pa-2.5 rounded-lg bg-white border text-center flex-grow-1"
                  style="min-width: 140px;">
                  <div class="text-caption text-medium-emphasis font-weight-medium">Cuenta Origen (Salida)</div>
                  <div class="font-weight-bold text-slate-800 text-body-2 mt-0.5">
                    <VIcon icon="ri-bank-line" size="14" color="error" class="me-1" />
                    {{ transferInfo?.from_account || accountInfo.from || 'Cuenta Origen' }}
                  </div>
                </div>
                <VAvatar size="32" color="primary" variant="tonal" rounded="circle" class="shrink-0">
                  <VIcon icon="ri-arrow-right-line" size="18" />
                </VAvatar>
                <div class="account-card-box pa-2.5 rounded-lg bg-white border text-center flex-grow-1"
                  style="min-width: 140px;">
                  <div class="text-caption text-medium-emphasis font-weight-medium">Cuenta Destino (Entrada)</div>
                  <div class="font-weight-bold text-slate-800 text-body-2 mt-0.5">
                    <VIcon icon="ri-bank-line" size="14" color="success" class="me-1" />
                    {{ transferInfo?.to_account || accountInfo.to || 'Cuenta Destino' }}
                  </div>
                </div>
              </div>
              <div class="text-right ms-auto shrink-0 ps-3">
                <div class="text-caption text-medium-emphasis font-weight-medium">Monto Transferido</div>
                <div class="text-h6 font-weight-black text-info">{{ formatCurrency(transferInfo?.amount ||
                  props.movement?.amount) }}</div>
              </div>
            </div>
            <div v-if="transferInfo?.reference_number" class="mt-3 text-caption text-slate-600">
              <VIcon icon="ri-hashtag" size="14" class="me-1 text-slate-400" />
              <strong>N° de Referencia:</strong> <span class="font-mono font-weight-semibold">{{
                transferInfo.reference_number }}</span>
            </div>
            <div v-if="transferInfo?.user_name" class="mt-1 text-caption text-slate-600">
              <VIcon icon="ri-user-line" size="14" class="me-1 text-slate-400" />
              <strong>Registrado por:</strong> {{ transferInfo.user_name }}
            </div>
          </div>

          <!-- Sin productos comerciales asociados -->
          <div v-else class="pa-4 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed">
            <VIcon icon="ri-information-line" size="22" class="mb-1 text-slate-400" />
            <div class="text-caption font-weight-medium">
              Movimiento financiero directo sin lista de productos comerciales asociada.
            </div>
          </div>
        </VCard>

        <!-- 4. Sección de Comprobantes de Respaldo -->
        <div class="mb-2">
          <div class="d-flex align-center justify-space-between mb-3">
            <div class="d-flex align-center gap-2">
              <VIcon icon="ri-attachment-2" color="primary" size="20" />
              <span class="text-subtitle-1 font-weight-bold text-high-emphasis">
                Comprobantes de Respaldo
              </span>
              <VChip size="x-small" color="primary" variant="tonal" class="font-weight-bold">
                {{ attachments.length }} archivo(s)
              </VChip>
            </div>
          </div>

          <!-- Estado Cargando Adjuntos -->
          <div v-if="isLoadingAttachments" class="py-3">
            <VRow dense>
              <VCol cols="6" sm="4">
                <VSkeletonLoader type="card" height="130" class="rounded-xl" />
              </VCol>
              <VCol cols="6" sm="4">
                <VSkeletonLoader type="card" height="130" class="rounded-xl" />
              </VCol>
            </VRow>
          </div>

          <!-- Estado Sin Adjuntos -->
          <div v-else-if="attachments.length === 0"
            class="pa-6 text-center rounded-xl border border-dashed text-medium-emphasis bg-grey-lighten-5">
            <VAvatar color="secondary" variant="tonal" size="44" class="mb-2">
              <VIcon icon="ri-file-cloud-line" size="24" />
            </VAvatar>
            <div class="text-subtitle-2 font-weight-medium">
              No hay comprobantes adjuntos para este registro
            </div>
          </div>

          <!-- Galería de Comprobantes Adjuntos -->
          <div v-else class="d-flex flex-wrap gap-3">
            <VCard v-for="(att, idx) in attachments" :key="att.id || idx" variant="outlined"
              class="rounded-xl overflow-hidden border position-relative attachment-card elevation-1"
              style="width: 100%; max-width: 220px;">
              <!-- Miniatura para Imagen -->
              <div v-if="isImageFile(att)" class="position-relative cursor-pointer bg-grey-900"
                style="height: 140px; overflow: hidden;" @click="openLightbox(idx)">
                <img :src="getFullUrl(att.file_path || att.url)" :alt="att.file_name" class="w-100 h-100 object-cover"
                  style="object-fit: cover;">
                <div class="image-hover-overlay d-flex align-center justify-center">
                  <VIcon icon="ri-zoom-in-line" color="white" size="24" />
                </div>
              </div>

              <!-- Miniatura para PDF -->
              <div v-else class="d-flex flex-column align-center justify-center bg-grey-100 pa-4 cursor-pointer"
                style="height: 140px;" @click="openLightbox(idx)">
                <VIcon icon="ri-file-pdf-2-fill" size="44" color="error" class="mb-1" />
                <span class="text-caption font-weight-bold text-truncate w-100 text-center">
                  PDF
                </span>
              </div>

              <!-- Info & Acciones del Card (Solo Ver y Descargar) -->
              <div class="pa-2.5 bg-surface">
                <div class="text-caption font-weight-bold text-truncate" :title="att.file_name">
                  {{ att.file_name || 'Comprobante' }}
                </div>
                <div class="text-caption text-disabled mb-2" style="font-size: 10px;">
                  {{ att.file_size ? `${(att.file_size / 1024).toFixed(0)} KB` : 'Archivo' }}
                </div>

                <div class="d-flex align-center justify-space-between">
                  <VBtn size="x-small" variant="tonal" color="primary" prepend-icon="ri-eye-line"
                    class="font-weight-medium" @click="openLightbox(idx)">
                    Ver
                  </VBtn>
                  <div class="d-flex align-center gap-1">
                    <VBtn size="x-small" variant="text" color="secondary" icon="ri-download-2-line"
                      title="Descargar archivo" @click.stop="downloadSingleAttachment(att)" />
                    <VBtn size="x-small" variant="text" color="error" icon="ri-delete-bin-line"
                      title="Eliminar comprobante" @click.stop="openDeleteConfirm(att)" />
                  </div>
                </div>
              </div>
            </VCard>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <!-- Footer Fijo de Acciones -->
      <VCardActions class="pa-4 d-flex justify-space-between align-center flex-wrap gap-2">
        <div class="d-flex align-center gap-2 flex-wrap">
          <VBtn v-if="sourceType === 'invoice'" variant="flat" color="success" prepend-icon="ri-file-pdf-2-line"
            size="small" class="font-weight-bold rounded-lg text-none" @click="openInvoicePdfPreview">
            Ver Factura SRI (PDF)
          </VBtn>
          <VBtn variant="elevated" color="primary" prepend-icon="ri-file-pdf-2-line" size="small"
            class="font-weight-bold rounded-lg text-none" :loading="isDownloadingPdf"
            @click="downloadMovementPdf">
            Descargar Nota PDF
          </VBtn>
        </div>
        <VBtn variant="outlined" color="secondary" class="rounded-lg px-6 font-weight-medium w-100 w-sm-auto"
          prepend-icon="ri-close-line" @click="closeDialog">
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>

    <!-- Visor PDF de Factura de Compra (Formato SRI · Solo Taller) -->
    <InvoicePdfPreviewDialog
      v-model:is-dialog-visible="isInvoicePdfPreviewVisible"
      :invoice="invoiceObjectForPdf"
    />

    <!-- Lightbox / Modal de Foto en Pantalla Completa -->
    <VDialog v-model="isLightboxOpen" max-width="720" scrollable class="photo-viewer-dialog">
      <VCard class="rounded-xl overflow-hidden elevation-10">
        <!-- Header Banner Fijo Primary -->
        <VCardTitle
          class="d-flex align-center justify-space-between bg-primary text-white pa-3 pa-sm-4 flex-none gap-2">
          <div class="d-flex align-center gap-2 gap-sm-3 overflow-hidden me-1" style="min-width: 0; flex: 1 1 auto;">
            <VAvatar color="white" variant="tonal" size="36" rounded="lg" class="flex-shrink-0">
              <VIcon icon="ri-image-line" color="white" size="20" />
            </VAvatar>
            <div style="min-width: 0;" class="overflow-hidden">
              <div class="text-subtitle-1 font-weight-bold text-white leading-tight text-truncate">
                {{ attachments[activePhotoIndex]?.file_name || 'Comprobante' }}
              </div>
              <div class="text-caption text-white opacity-80 text-truncate">
                Archivo {{ activePhotoIndex + 1 }} de {{ attachments.length }}
              </div>
            </div>
          </div>
          <div class="d-flex align-center gap-1 gap-sm-2 flex-shrink-0">
            <VBtn color="error" variant="tonal" size="small" class="font-weight-medium text-white me-1"
              @click="openDeleteConfirm(attachments[activePhotoIndex])">
              <VIcon icon="ri-delete-bin-line" class="me-sm-1" />
              <span class="d-none d-sm-inline">Eliminar</span>
            </VBtn>
            <VBtn color="white" variant="tonal" size="small" class="font-weight-medium text-white me-1"
              @click="downloadSingleAttachment(attachments[activePhotoIndex])">
              <VIcon icon="ri-download-2-line" class="me-sm-1" />
              <span class="d-none d-sm-inline">Descargar</span>
            </VBtn>
            <VBtn icon="ri-close-line" variant="text" color="white" size="small" @click="isLightboxOpen = false" />
          </div>
        </VCardTitle>

        <VCardText class="pa-2 pa-sm-4 d-flex align-center justify-center position-relative"
          style="min-height: 380px; max-height: 75vh; overflow: auto; background: rgba(var(--v-theme-on-surface), 0.04);">
          <!-- Flecha Anterior -->
          <VBtn v-if="attachments.length > 1" icon="ri-arrow-left-s-line" variant="elevated" color="primary"
            class="position-absolute elevation-4" style="left: 12px; z-index: 10;" :disabled="activePhotoIndex === 0"
            @click="activePhotoIndex--" />

          <!-- Visualizador de Imagen -->
          <div v-if="attachments[activePhotoIndex] && isImageFile(attachments[activePhotoIndex])"
            class="d-flex align-center justify-center w-100 h-100 pa-2">
            <img :src="getFullUrl(attachments[activePhotoIndex].file_path || attachments[activePhotoIndex].url)"
              :alt="attachments[activePhotoIndex].file_name" class="img-fluid rounded-xl elevation-4 border"
              style="max-width: 100%; max-height: 68vh; object-fit: contain; background: white;">
          </div>

          <!-- Visualizador para PDF -->
          <div v-else-if="attachments[activePhotoIndex]"
            class="d-flex flex-column align-center justify-center pa-4 pa-sm-8 text-center">
            <VAvatar color="error" size="64" variant="tonal" class="mb-3">
              <VIcon icon="ri-file-pdf-2-line" size="36" />
            </VAvatar>
            <div class="text-subtitle-1 font-weight-bold mb-1 text-high-emphasis text-truncate"
              style="max-width: 280px;">
              Documento PDF
            </div>
            <div class="text-caption text-medium-emphasis mb-4 text-truncate" style="max-width: 280px;">
              {{ attachments[activePhotoIndex].file_name }}
            </div>
            <div class="d-flex flex-column flex-sm-row gap-2 w-100 justify-center" style="max-width: 320px;">
              <VBtn color="primary" variant="elevated" prepend-icon="ri-external-link-line" target="_blank" size="small"
                :href="getFullUrl(attachments[activePhotoIndex].file_path || attachments[activePhotoIndex].url)">
                Abrir PDF en pestaña
              </VBtn>
              <VBtn color="success" variant="tonal" prepend-icon="ri-download-2-line" size="small"
                @click="downloadSingleAttachment(attachments[activePhotoIndex])">
                Descargar PDF
              </VBtn>
            </div>
          </div>

          <!-- Flecha Siguiente -->
          <VBtn v-if="attachments.length > 1" icon="ri-arrow-right-s-line" variant="elevated" color="primary"
            class="position-absolute elevation-4" style="right: 12px; z-index: 10;"
            :disabled="activePhotoIndex === attachments.length - 1" @click="activePhotoIndex++" />
        </VCardText>

        <VCardActions
          class="pa-3 pa-sm-4 bg-surface border-t d-flex flex-column flex-sm-row justify-space-between align-stretch align-sm-center flex-none gap-2">
          <span
            class="text-caption text-medium-emphasis font-weight-medium text-center text-sm-start order-1 order-sm-0">
            Comprobante {{ activePhotoIndex + 1 }} de {{ attachments.length }}
          </span>
          <VBtn prepend-icon="ri-close-line" variant="outlined" color="secondary"
            class="font-weight-medium px-6 w-100 w-sm-auto order-0 order-sm-1" @click="isLightboxOpen = false">
            Cerrar
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Modal de Confirmación para Eliminar Comprobante -->
    <VDialog v-model="isDeleteConfirmVisible" max-width="440" persistent transition="dialog-bottom-transition">
      <VCard class="custom-dialog-card rounded-xl elevation-16 overflow-hidden">
        <!-- Header Banner Danger -->
        <div class="custom-dialog-header-danger bg-error text-white pa-4 text-center position-relative">
          <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
            :disabled="isDeletingAttachment" @click="cancelDeleteAttachment" />
          <div class="custom-dialog-avatar mx-auto mb-2 d-flex align-center justify-center rounded-circle">
            <VIcon icon="ri-delete-bin-line" size="28" />
          </div>
          <h3 class="custom-dialog-title font-weight-bold mb-1">
            Eliminar Comprobante
          </h3>
          <p class="custom-dialog-subtitle text-caption mb-0 opacity-80">
            Esta acción no se puede deshacer
          </p>
        </div>

        <VCardText class="pa-4 text-center">
          <div v-if="attachmentToDelete" class="d-flex flex-column align-center">
            <!-- Preview miniatura si es imagen -->
            <div v-if="isImageFile(attachmentToDelete)"
              class="attachment-delete-preview rounded-lg overflow-hidden border mb-3 elevation-1"
              style="width: 120px; height: 120px;">
              <img :src="getFullUrl(attachmentToDelete.file_path || attachmentToDelete.url)"
                :alt="attachmentToDelete.file_name" class="w-100 h-100" style="object-fit: cover;">
            </div>
            <!-- Preview icono si es PDF -->
            <div v-else
              class="attachment-delete-preview rounded-lg border mb-3 d-flex align-center justify-center bg-red-lighten-5"
              style="width: 120px; height: 120px;">
              <VIcon icon="ri-file-pdf-2-fill" size="48" color="error" />
            </div>

            <!-- Nombre de archivo -->
            <div class="text-subtitle-2 font-weight-bold text-high-emphasis text-truncate mb-1 w-100 px-2"
              :title="attachmentToDelete.file_name">
              {{ attachmentToDelete.file_name }}
            </div>

            <!-- Advertencia -->
            <p class="text-caption text-medium-emphasis mb-0 px-3">
              ¿Estás seguro de que deseas eliminar permanentemente este comprobante del servidor?
            </p>
          </div>
        </VCardText>

        <VDivider />

        <VCardActions class="pa-4 d-flex justify-end align-center gap-3">
          <VBtn color="secondary" variant="outlined" prepend-icon="ri-close-line"
            class="rounded-lg px-5 font-weight-medium" height="40" :disabled="isDeletingAttachment"
            @click="cancelDeleteAttachment">
            Cancelar
          </VBtn>
          <VBtn color="error" variant="elevated" prepend-icon="ri-delete-bin-line"
            class="rounded-lg px-5 font-weight-bold" height="40" :loading="isDeletingAttachment"
            @click="confirmDeleteAttachment">
            Eliminar Comprobante
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </VDialog>
</template>

<style scoped lang="scss">
.attachment-card {
  transition: all 0.2s ease-in-out;
}

.attachment-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.08) !important;
}

.image-hover-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.35);
  opacity: 0;
  transition: opacity 0.2s ease;
}

.attachment-card:hover .image-hover-overlay {
  opacity: 1;
}

// Status Pills (Estilo Socios Activo/Inactivo)
.status-pill-clean {
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  padding: 4px 10px !important;
  border-radius: 9999px !important;
  font-size: 0.74rem !important;
  font-weight: 700 !important;
  white-space: nowrap !important;
  line-height: 1 !important;
  letter-spacing: 0.03em !important;
  text-transform: uppercase !important;

  .status-dot {
    width: 6px !important;
    height: 6px !important;
    border-radius: 50% !important;
    flex-shrink: 0 !important;
  }
}

.status-paid {
  background-color: #ecfdf5 !important;
  color: #065f46 !important;
  border: 1px solid #a7f3d0 !important;

  .status-dot {
    background-color: #10b981 !important;
  }
}

.status-pending {
  background-color: #fef2f2 !important;
  color: #991b1b !important;
  border: 1px solid #fecaca !important;

  .status-dot {
    background-color: #ef4444 !important;
  }
}

.status-transfer {
  background-color: #eff6ff !important;
  color: #1e40af !important;
  border: 1px solid #bfdbfe !important;

  .status-dot {
    background-color: #3b82f6 !important;
  }
}

.movement-items-table {
  th {
    background-color: #f8fafc !important;
    color: #475569 !important;
    font-size: 0.72rem !important;
    letter-spacing: 0.05em !important;
    border-bottom: 1px solid #e2e8f0 !important;
  }

  td {
    border-bottom: 1px solid #f1f5f9 !important;
  }

  tr.item-row:hover {
    background-color: #f8fafc !important;
  }
}

.account-card-box {
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
}
</style>
