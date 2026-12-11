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

// Desglose de pago mixto (desde detailData o desde el movimiento consolidado recibido)
const paymentBreakdown = computed(() => {
  if (detailData.value && Array.isArray(detailData.value.payment_breakdown) && detailData.value.payment_breakdown.length > 0) {
    return detailData.value.payment_breakdown
  }
  if (props.movement && Array.isArray(props.movement.payment_breakdown) && props.movement.payment_breakdown.length > 0) {
    return props.movement.payment_breakdown
  }

  return []
})

const isMixedPayment = computed(() => {
  if (detailData.value?.is_mixed_payment !== undefined) {
    return Boolean(detailData.value.is_mixed_payment && paymentBreakdown.value.length > 1)
  }

  return Boolean(props.movement?.is_mixed_payment && paymentBreakdown.value.length > 1)
})

const accountsCount = computed(() => {
  return detailData.value?.accounts_count
    || props.movement?.accounts_count
    || paymentBreakdown.value.length
    || 1
})

const consolidatedAmount = computed(() => {
  if (transferInfo.value?.amount) return transferInfo.value.amount
  if (detailData.value?.movement?.amount !== undefined && detailData.value?.movement?.amount !== null) {
    return detailData.value.movement.amount
  }
  if (isMixedPayment.value && paymentBreakdown.value.length > 0) {
    return paymentBreakdown.value.reduce((acc, leg) => acc + Number(leg.amount || 0), 0)
  }

  return props.movement?.amount || 0
})

const openLegVoucher = leg => {
  const legAtts = leg?.voucher?.attachments || []
  if (legAtts.length === 0) return

  // Buscar coincidencia en el arreglo de attachments del diálogo para abrir en el Lightbox
  const firstId = legAtts[0]?.id
  const idx = attachments.value.findIndex(a => String(a.id) === String(firstId))
  if (idx >= 0) {
    openLightbox(idx)
  } else {
    // Si no estaba aún en attachments, añadirlos y abrir
    attachments.value = [...attachments.value, ...legAtts]
    openLightbox(attachments.value.length - legAtts.length)
  }
}

// Nombre de la cuenta origen / destino
const accountInfo = computed(() => {
  if (!props.movement) return { from: 'N/A', to: 'N/A', single: 'N/A' }
  const m = props.movement

  if (isMixedPayment.value) {
    return { single: `Pago Mixto (${accountsCount.value} cuentas)` }
  }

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
  if (isMixedPayment.value) return `Pago Mixto (${accountsCount.value} cuentas)`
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
  <VDialog :model-value="props.modelValue" max-width="820" scrollable persistent @update:model-value="closeDialog">
    <VCard class="movement-note-dialog-card rounded-xl overflow-hidden elevation-12 d-flex flex-column"
      style="max-height: 92vh;">
      <!-- Header Banner Gradiente (Acorde al sistema) -->
      <div class="note-dialog-header flex-none">
        <div class="d-flex align-start justify-space-between gap-3">
          <div class="d-flex align-center gap-3 min-w-0">
            <div class="note-header-avatar flex-shrink-0">
              <VIcon :icon="typeIcon" color="white" size="24" />
            </div>
            <div class="min-w-0">
              <h3 class="text-h6 font-weight-bold text-white mb-0 leading-tight text-truncate">
                {{ typeTitle }}
              </h3>
              <div class="d-flex flex-wrap align-center gap-1.5 mt-1.5">
                <span class="note-glass-pill font-mono">
                  <VIcon icon="ri-hashtag" size="12" class="me-1 opacity-80" />
                  {{ docNumber }}
                </span>
                <span class="note-glass-pill">
                  <VIcon icon="ri-calendar-event-line" size="12" class="me-1 opacity-80" />
                  {{ formattedDate }}
                </span>
                <span v-if="props.movement?.id" class="note-glass-pill font-mono opacity-90">
                  ID #{{ props.movement.id }}
                </span>
              </div>
            </div>
          </div>

          <div class="d-flex align-center gap-1.5 flex-shrink-0">
            <VBtn color="white" variant="tonal" size="small"
              class="note-header-pdf-btn font-weight-semibold text-none rounded-lg"
              :loading="isDownloadingPdf" @click="downloadMovementPdf">
              <VIcon icon="ri-printer-line" size="15" class="me-sm-1" />
              <span class="d-none d-sm-inline">Imprimir PDF</span>
            </VBtn>
            <VBtn icon="ri-close-line" variant="text" size="small" class="note-header-close-btn"
              @click="closeDialog" />
          </div>
        </div>
      </div>

      <!-- Contenido Principal con Scroll -->
      <VCardText class="pa-4 pa-sm-5 overflow-y-auto note-dialog-body" style="flex: 1 1 auto;">
        <!-- 1. TARJETA HERO UNIFICADA: Monto, Concepto y Flujo / Datos Clave -->
        <VCard variant="flat" class="note-hero-card rounded-xl border mb-5 overflow-hidden bg-surface">
          <!-- Franja Superior: Monto + Estado -->
          <div class="note-hero-top pa-4 pa-sm-5" :class="`hero-accent-${movementType}`">
            <div class="d-flex flex-wrap align-center justify-space-between gap-3">
              <div class="min-w-0">
                <div class="text-caption font-weight-bold text-uppercase tracking-wider text-medium-emphasis mb-1">
                  {{ movementType === 'transfer' ? 'Monto Transferido' : (movementType === 'income' ? 'Monto Ingresado' : 'Monto Egresado') }}
                </div>
                <div class="note-hero-amount font-mono font-weight-black"
                  :class="movementType === 'income' ? 'text-success' : (movementType === 'expense' ? 'text-error' : 'text-primary')">
                  {{ movementType === 'income' ? '+' : (movementType === 'expense' ? '-' : '') }}{{
                    formatCurrency(consolidatedAmount) }}
                </div>
              </div>

              <div class="d-flex flex-column align-end gap-2 flex-shrink-0">
                <div class="status-pill-clean"
                  :class="movementType === 'income' ? 'status-paid' : (movementType === 'expense' ? 'status-pending' : 'status-transfer')">
                  <span class="status-dot" />
                  <span>{{ movementType === 'income' ? 'Ingreso' : (movementType === 'expense' ? 'Egreso' : 'Transferencia') }}</span>
                </div>
                <div class="method-pill-subtle">
                  <VIcon icon="ri-secure-payment-line" size="13" />
                  <span>{{ paymentMethod }}</span>
                </div>
              </div>
            </div>

            <!-- Bloque claro y dedicado para Concepto / Descripción -->
            <div class="note-description-box mt-4">
              <div class="note-description-label">
                <VIcon icon="ri-file-text-line" size="12" class="me-1" />
                Concepto / Descripción
              </div>
              <div class="note-description-text">
                {{ props.movement?.description || 'Sin descripción registrada' }}
              </div>
            </div>
          </div>

          <VDivider />

          <!-- MODO TRANSFERENCIA: Caja Unificada Origen | Destino (Estilo Bancario Limpio) -->
          <div v-if="movementType === 'transfer' || transferInfo" class="pa-4 pa-sm-5 bg-surface">
            <div class="transfer-split-box">
              <!-- Cuenta Origen (Salida) -->
              <div class="transfer-split-side side-origin">
                <div class="d-flex align-center justify-space-between gap-2 mb-2">
                  <span class="node-direction-tag tag-out">
                    <VIcon icon="ri-arrow-right-up-line" size="11" />
                    Cuenta Origen · Salida
                  </span>
                  <VAvatar size="28" color="error" variant="tonal" rounded="lg">
                    <VIcon
                      :icon="(transferInfo?.from_account || accountInfo.from || '').toLowerCase().includes('caja') || (transferInfo?.from_account || accountInfo.from || '').toLowerCase().includes('efectivo') ? 'ri-money-dollar-circle-line' : 'ri-bank-line'"
                      size="15" />
                  </VAvatar>
                </div>
                <div class="text-subtitle-1 font-weight-bold text-high-emphasis text-truncate"
                  :title="transferInfo?.from_account || accountInfo.from || 'Cuenta Origen'">
                  {{ transferInfo?.from_account || accountInfo.from || 'Cuenta Origen' }}
                </div>
              </div>

              <!-- Separador sutil con indicador minimalista -->
              <div class="transfer-split-divider" aria-hidden="true">
                <span class="split-chevron-pill">
                  <VIcon icon="ri-arrow-right-s-line" size="18" />
                </span>
              </div>

              <!-- Cuenta Destino (Entrada) -->
              <div class="transfer-split-side side-destination">
                <div class="d-flex align-center justify-space-between gap-2 mb-2">
                  <span class="node-direction-tag tag-in">
                    <VIcon icon="ri-arrow-right-down-line" size="11" />
                    Cuenta Destino · Entrada
                  </span>
                  <VAvatar size="28" color="success" variant="tonal" rounded="lg">
                    <VIcon
                      :icon="(transferInfo?.to_account || accountInfo.to || '').toLowerCase().includes('caja') || (transferInfo?.to_account || accountInfo.to || '').toLowerCase().includes('efectivo') ? 'ri-money-dollar-circle-line' : 'ri-bank-line'"
                      size="15" />
                  </VAvatar>
                </div>
                <div class="text-subtitle-1 font-weight-bold text-primary text-truncate"
                  :title="transferInfo?.to_account || accountInfo.to || 'Cuenta Destino'">
                  {{ transferInfo?.to_account || accountInfo.to || 'Cuenta Destino' }}
                </div>
              </div>
            </div>

            <!-- Metadatos compactos de la transferencia -->
            <div v-if="transferInfo?.user_name || transferInfo?.reference_number"
              class="d-flex flex-wrap align-center gap-4 mt-3.5 pt-3 border-t text-caption text-medium-emphasis">
              <div v-if="transferInfo?.user_name" class="d-flex align-center gap-1.5">
                <VIcon icon="ri-user-3-line" size="14" color="primary" />
                <span>Registrado por: <strong class="text-high-emphasis">{{ transferInfo.user_name }}</strong></span>
              </div>
              <div v-if="transferInfo?.reference_number" class="d-flex align-center gap-1.5">
                <VIcon icon="ri-hashtag" size="14" color="primary" />
                <span>Referencia: <strong class="text-high-emphasis font-mono">{{ transferInfo.reference_number }}</strong></span>
              </div>
            </div>
          </div>

          <!-- MODO INGRESO / EGRESO: Grid limpio de metadatos -->
          <div v-else class="pa-4 bg-surface">
            <VRow dense class="row-gap-2">
              <!-- Cliente / Proveedor / Socio -->
              <VCol v-if="party" cols="12" :sm="vehicle ? 6 : 12">
                <div class="meta-tile">
                  <VAvatar size="34" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
                    <VIcon
                      :icon="party.type === 'supplier' ? 'ri-truck-line' : (party.type === 'partner' ? 'ri-hand-coin-line' : 'ri-user-3-line')"
                      size="17" />
                  </VAvatar>
                  <div class="meta-tile-content">
                    <div class="meta-tile-label">
                      {{ party.type === 'supplier' ? 'Proveedor' : (party.type === 'partner' ? 'Socio' : 'Cliente') }}
                    </div>
                    <div class="meta-tile-value" :title="party.name">{{ party.name }}</div>
                    <div v-if="party.document" class="text-caption text-medium-emphasis font-mono mt-0.5" style="font-size: 0.72rem;">
                      {{ party.document }} <span v-if="party.phone && party.phone !== '-'">• {{ party.phone }}</span>
                    </div>
                  </div>
                </div>
              </VCol>

              <!-- Cuenta -->
              <VCol cols="12" sm="6">
                <div class="meta-tile">
                  <VAvatar size="34" :color="movementType === 'income' ? 'success' : 'error'" variant="tonal"
                    rounded="lg" class="flex-shrink-0">
                    <VIcon icon="ri-bank-line" size="17" />
                  </VAvatar>
                  <div class="meta-tile-content">
                    <div class="meta-tile-label">
                      {{ movementType === 'income' ? 'Cuenta Destino' : 'Cuenta Origen' }}
                    </div>
                    <div class="meta-tile-value text-primary" :title="accountInfo.single">{{ accountInfo.single }}</div>
                  </div>
                </div>
              </VCol>

              <!-- Vehículo si existe -->
              <VCol v-if="vehicle" cols="12" sm="6">
                <div class="meta-tile">
                  <VAvatar size="34" color="indigo" variant="tonal" rounded="lg" class="flex-shrink-0">
                    <VIcon icon="ri-car-line" size="17" />
                  </VAvatar>
                  <div class="meta-tile-content">
                    <div class="meta-tile-label">Vehículo Asociado</div>
                    <div class="meta-tile-value d-flex align-center gap-1.5 flex-wrap">
                      <span class="font-mono text-uppercase">{{ vehicle.license_plate }}</span>
                      <span v-if="vehicle.brand || vehicle.model" class="text-caption text-medium-emphasis font-weight-normal">
                        ({{ [vehicle.brand, vehicle.model].filter(Boolean).join(' ') }})
                      </span>
                    </div>
                  </div>
                </div>
              </VCol>

              <!-- Documento -->
              <VCol cols="12" sm="6">
                <div class="meta-tile">
                  <VAvatar size="34" color="secondary" variant="tonal" rounded="lg" class="flex-shrink-0">
                    <VIcon icon="ri-file-text-line" size="17" />
                  </VAvatar>
                  <div class="meta-tile-content">
                    <div class="meta-tile-label">Comprobante / OT / Código</div>
                    <div class="meta-tile-value font-mono">{{ docNumber }}</div>
                  </div>
                </div>
              </VCol>
            </VRow>
          </div>
        </VCard>

        <!-- 1.5. SUBTABLA DE DESGLOSE POR CUENTA (Solo en Pagos Mixtos) -->
        <VCard
          v-if="isMixedPayment && paymentBreakdown.length > 1"
          variant="flat"
          class="rounded-xl border pa-4 mb-5 bg-surface"
          style="border-color: rgba(var(--v-theme-info), 0.28) !important;"
        >
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-3">
            <div class="d-flex align-center gap-2">
              <VAvatar size="32" color="info" variant="tonal" rounded="lg">
                <VIcon icon="ri-funds-box-line" size="18" />
              </VAvatar>
              <div>
                <h4 class="text-subtitle-2 font-weight-bold text-high-emphasis mb-0">
                  Desglose de Pago por Cuenta
                </h4>
                <span class="text-caption text-medium-emphasis">
                  Distribución contable de esta operación en {{ accountsCount }} cuentas
                </span>
              </div>
            </div>
            <VChip size="small" color="info" variant="tonal" class="font-weight-bold">
              Pago Mixto ({{ accountsCount }} cuentas)
            </VChip>
          </div>

          <div class="border rounded-lg overflow-hidden">
            <VTable density="compact" class="movement-items-table">
              <thead>
                <tr>
                  <th class="text-left font-weight-bold text-uppercase">Cuenta</th>
                  <th class="text-left font-weight-bold text-uppercase">Método de Pago</th>
                  <th class="text-center font-weight-bold text-uppercase">Comprobante</th>
                  <th class="text-right font-weight-bold text-uppercase">Monto</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(leg, legIdx) in paymentBreakdown" :key="leg.movement_id || legIdx" class="item-row">
                  <td class="py-2.5">
                    <div class="d-flex align-center gap-2">
                      <VAvatar
                        size="26"
                        :color="leg.account_type === 'cash' ? 'success' : 'primary'"
                        variant="tonal"
                        rounded="md"
                      >
                        <VIcon
                          :icon="leg.account_type === 'cash' ? 'ri-money-dollar-circle-line' : 'ri-bank-line'"
                          size="14"
                        />
                      </VAvatar>
                      <span class="text-body-2 font-weight-bold text-high-emphasis">
                        {{ leg.account_name }}
                      </span>
                    </div>
                  </td>
                  <td class="py-2.5">
                    <VChip size="x-small" color="secondary" variant="tonal" class="font-weight-semibold text-uppercase">
                      {{ leg.payment_method || '-' }}
                    </VChip>
                  </td>
                  <td class="py-2.5 text-center">
                    <VBtn
                      v-if="leg.voucher && leg.voucher.count > 0"
                      size="x-small"
                      color="primary"
                      variant="tonal"
                      prepend-icon="ri-attachment-2"
                      class="font-weight-semibold"
                      @click="openLegVoucher(leg)"
                    >
                      {{ leg.voucher.count }} {{ leg.voucher.count === 1 ? 'adjunto' : 'adjuntos' }}
                    </VBtn>
                    <span v-else class="text-caption text-disabled">Sin adjunto</span>
                  </td>
                  <td class="py-2.5 text-right font-mono font-weight-bold text-success">
                    +{{ formatCurrency(leg.amount) }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr class="bg-grey-lighten-5">
                  <td colspan="3" class="py-2.5 text-right text-caption font-weight-bold text-uppercase text-medium-emphasis">
                    Total Consolidado
                  </td>
                  <td class="py-2.5 text-right font-mono text-subtitle-2 font-weight-black text-success">
                    +{{ formatCurrency(consolidatedAmount) }}
                  </td>
                </tr>
              </tfoot>
            </VTable>
          </div>
        </VCard>

        <!-- 2. Sección de Productos / Ítems (Solo para Ventas, Compras, OTs o cuando hay ítems; oculta en Transferencias) -->
        <VCard
          v-if="movementType !== 'transfer' && !transferInfo && (isLoadingDetail || items.length > 0 || sourceType === 'sale' || sourceType === 'invoice' || sourceType === 'work_order')"
          variant="flat" class="rounded-xl border pa-4 mb-5 bg-surface">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-3">
            <div class="d-flex align-center gap-2">
              <VAvatar size="32" color="primary" variant="tonal" rounded="lg">
                <VIcon
                  :icon="sourceType === 'work_order' ? 'ri-tools-line' : (sourceType === 'invoice' ? 'ri-receipt-line' : 'ri-shopping-bag-3-line')"
                  size="18" />
              </VAvatar>
              <div class="d-flex align-center gap-2 flex-wrap">
                <span class="text-subtitle-2 font-weight-bold text-high-emphasis">
                  {{ sourceType === 'sale' ? 'Productos y Servicios Vendidos' : (sourceType === 'invoice'
                    ? 'Productos e Insumos Comprados' : (sourceType === 'work_order'
                      ? 'Servicios y Repuestos Asignados' : 'Ítems y Conceptos de la Operación')) }}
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
                prepend-icon="ri-file-pdf-2-line" class="font-weight-semibold text-none rounded-lg"
                @click="openInvoicePdfPreview">
                Ver Factura PDF (SRI)
              </VBtn>
              <VBtn size="small" variant="tonal" color="primary" prepend-icon="ri-external-link-line"
                class="font-weight-semibold text-none rounded-lg" @click="openFullSource">
                <span v-if="sourceType === 'sale'">Ver Venta Completa</span>
                <span v-else-if="sourceType === 'invoice'">Ver Detalle</span>
                <span v-else-if="sourceType === 'work_order'">Ver Orden de Trabajo</span>
              </VBtn>
            </div>
          </div>

          <!-- Loading Skeleton -->
          <div v-if="isLoadingDetail" class="py-4 text-center">
            <VProgressCircular indeterminate size="28" width="3" color="primary" class="mb-2" />
            <div class="text-caption text-medium-emphasis">Cargando detalle de la operación...</div>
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
        </VCard>

        <!-- 3. Sección de Comprobantes de Respaldo -->
        <VCard variant="flat" class="rounded-xl border pa-4 bg-surface">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-3">
            <div class="d-flex align-center gap-2">
              <VAvatar size="30" color="primary" variant="tonal" rounded="lg">
                <VIcon icon="ri-attachment-2" size="17" />
              </VAvatar>
              <span class="text-subtitle-2 font-weight-bold text-high-emphasis">
                Comprobantes de Respaldo
              </span>
              <VChip size="x-small" color="primary" variant="tonal" class="font-weight-bold">
                {{ attachments.length }} {{ attachments.length === 1 ? 'archivo' : 'archivos' }}
              </VChip>
            </div>
          </div>

          <!-- Estado Cargando Adjuntos -->
          <div v-if="isLoadingAttachments" class="py-2">
            <VRow dense>
              <VCol cols="6" sm="4">
                <VSkeletonLoader type="card" height="145" class="rounded-xl" />
              </VCol>
              <VCol cols="6" sm="4">
                <VSkeletonLoader type="card" height="145" class="rounded-xl" />
              </VCol>
            </VRow>
          </div>

          <!-- Estado Sin Adjuntos -->
          <div v-else-if="attachments.length === 0"
            class="pa-6 text-center rounded-xl border border-dashed text-medium-emphasis note-empty-attachments">
            <VAvatar color="secondary" variant="tonal" size="44" class="mb-2">
              <VIcon icon="ri-file-cloud-line" size="22" />
            </VAvatar>
            <div class="text-body-2 font-weight-semibold text-high-emphasis">
              Sin comprobantes adjuntos
            </div>
            <div class="text-caption text-medium-emphasis mt-0.5">
              No se han cargado respaldos de imagen o PDF para este registro.
            </div>
          </div>

          <!-- Galería de Comprobantes Adjuntos -->
          <div v-else class="d-flex flex-wrap gap-3">
            <VCard v-for="(att, idx) in attachments" :key="att.id || idx" variant="flat"
              class="rounded-xl overflow-hidden border position-relative attachment-card bg-surface"
              style="width: 100%; max-width: 235px;">
              <!-- Miniatura para Imagen (contain para que el recibo no se recorte) -->
              <div v-if="isImageFile(att)"
                class="position-relative cursor-pointer attachment-preview-canvas d-flex align-center justify-center"
                @click="openLightbox(idx)">
                <img :src="getFullUrl(att.file_path || att.url)" :alt="att.file_name"
                  class="attachment-preview-img">
                <div class="image-hover-overlay d-flex align-center justify-center gap-1">
                  <VChip size="small" color="white" variant="flat" class="font-weight-bold text-primary elevation-2">
                    <VIcon icon="ri-zoom-in-line" size="15" class="me-1" />
                    Ampliar
                  </VChip>
                </div>
              </div>

              <!-- Miniatura para PDF -->
              <div v-else
                class="d-flex flex-column align-center justify-center attachment-preview-canvas pa-4 cursor-pointer"
                @click="openLightbox(idx)">
                <VAvatar size="54" color="error" variant="tonal" rounded="xl" class="mb-1.5">
                  <VIcon icon="ri-file-pdf-2-fill" size="30" />
                </VAvatar>
                <span class="text-caption font-weight-bold text-high-emphasis">
                  Documento PDF
                </span>
              </div>

              <!-- Info & Acciones del Card -->
              <div class="pa-3 border-t bg-surface">
                <div class="text-caption font-weight-bold text-high-emphasis text-truncate" :title="att.file_name">
                  {{ att.file_name || 'Comprobante' }}
                </div>
                <div class="text-caption text-medium-emphasis mb-2.5" style="font-size: 0.7rem;">
                  {{ att.file_size ? `${(att.file_size / 1024).toFixed(0)} KB` : 'Archivo adjunto' }}
                </div>

                <div class="d-flex align-center justify-space-between gap-1">
                  <VBtn size="x-small" variant="tonal" color="primary" prepend-icon="ri-eye-line"
                    class="font-weight-semibold rounded-lg text-none px-2.5" @click="openLightbox(idx)">
                    Ver
                  </VBtn>
                  <div class="d-flex align-center gap-1">
                    <VBtn size="x-small" variant="tonal" color="secondary" icon="ri-download-2-line"
                      class="rounded-lg" title="Descargar archivo" @click.stop="downloadSingleAttachment(att)" />
                    <VBtn size="x-small" variant="tonal" color="error" icon="ri-delete-bin-line"
                      class="rounded-lg" title="Eliminar comprobante" @click.stop="openDeleteConfirm(att)" />
                  </div>
                </div>
              </div>
            </VCard>
          </div>
        </VCard>
      </VCardText>

      <VDivider />

      <!-- Footer Fijo de Acciones -->
      <VCardActions class="pa-4 bg-surface d-flex justify-space-between align-center flex-wrap gap-2">
        <div class="d-flex align-center gap-2 flex-wrap">
          <VBtn v-if="sourceType === 'invoice'" variant="flat" color="success" prepend-icon="ri-file-pdf-2-line"
            size="small" class="font-weight-bold rounded-lg text-none" height="36" @click="openInvoicePdfPreview">
            Ver Factura SRI (PDF)
          </VBtn>
          <VBtn variant="flat" color="primary" prepend-icon="ri-download-2-line" size="small"
            class="font-weight-bold rounded-lg text-none" height="36" :loading="isDownloadingPdf"
            @click="downloadMovementPdf">
            Descargar Nota PDF
          </VBtn>
        </div>
        <VBtn variant="outlined" color="secondary" class="rounded-lg px-5 font-weight-medium text-none w-100 w-sm-auto"
          height="36" prepend-icon="ri-close-line" @click="closeDialog">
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
.note-dialog-header {
  background: linear-gradient(135deg, #6366f1 0%, #4338ca 100%);
  color: #ffffff;
  padding: 1rem 1.25rem;
  box-shadow: 0 4px 16px rgba(79, 70, 229, 0.18);
}

.note-header-avatar {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(8px);
  border: 1.5px solid rgba(255, 255, 255, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}

.note-glass-pill {
  display: inline-flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 9999px;
  padding: 2px 9px;
  font-size: 0.72rem;
  font-weight: 600;
  color: #ffffff;
  line-height: 1.35;
}

.note-header-pdf-btn {
  background: rgba(255, 255, 255, 0.18) !important;
  border: 1px solid rgba(255, 255, 255, 0.28) !important;
  color: #ffffff !important;

  &:hover {
    background: rgba(255, 255, 255, 0.28) !important;
  }
}

.note-header-close-btn {
  color: #ffffff !important;
  background: rgba(255, 255, 255, 0.14) !important;
  border-radius: 8px !important;

  &:hover {
    background: rgba(255, 255, 255, 0.28) !important;
  }
}

.note-dialog-body {
  background-color: rgba(var(--v-theme-on-surface), 0.02);
}

.note-hero-card {
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}

.note-hero-top {
  &.hero-accent-transfer {
    background: linear-gradient(135deg, rgba(99, 102, 241, 0.07) 0%, rgba(59, 130, 246, 0.03) 60%, transparent 100%);
  }

  &.hero-accent-income {
    background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 60%, transparent 100%);
  }

  &.hero-accent-expense {
    background: linear-gradient(135deg, rgba(239, 68, 68, 0.07) 0%, rgba(239, 68, 68, 0.02) 60%, transparent 100%);
  }
}

.note-hero-amount {
  font-size: 2rem;
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.method-pill-subtle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 8px;
  font-size: 0.72rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.72);
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.note-description-box {
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(var(--v-theme-surface), 0.85);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.note-description-label {
  display: flex;
  align-items: center;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.55);
  margin-bottom: 3px;
}

.note-description-text {
  font-size: 0.9rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
  line-height: 1.35;
}

// Caja unificada Origen | Destino (Estilo Bancario Minimalista)
.transfer-split-box {
  display: grid;
  grid-template-columns: 1fr 1px 1fr;
  align-items: stretch;
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-surface), 1);
  overflow: visible;
  position: relative;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
    grid-template-rows: auto 1px auto;
  }
}

.transfer-split-side {
  padding: 14px 18px;
  min-width: 0;

  &.side-origin {
    background: linear-gradient(135deg, rgba(239, 68, 68, 0.025) 0%, transparent 100%);
    border-radius: 12px 0 0 12px;
    padding-right: 26px;

    @media (max-width: 600px) {
      border-radius: 12px 12px 0 0;
      padding-right: 18px;
      padding-bottom: 20px;
    }
  }

  &.side-destination {
    background: linear-gradient(135deg, rgba(99, 102, 241, 0.035) 0%, transparent 100%);
    border-radius: 0 12px 12px 0;
    padding-left: 26px;

    @media (max-width: 600px) {
      border-radius: 0 0 12px 12px;
      padding-left: 18px;
      padding-top: 20px;
    }
  }
}

.transfer-split-divider {
  position: relative;
  background: rgba(var(--v-theme-on-surface), 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
}

.split-chevron-pill {
  position: absolute;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.65);
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;

  @media (max-width: 600px) {
    transform: rotate(90deg);
  }
}

.node-direction-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 2px 7px;
  border-radius: 6px;

  &.tag-out {
    background: rgba(239, 68, 68, 0.1);
    color: #dc2626;
  }

  &.tag-in {
    background: rgba(16, 185, 129, 0.12);
    color: #059669;
  }
}

// Utilidad flex para evitar desbordamiento de texto en contenedores flex
.min-w-0 {
  min-width: 0 !important;
}

// Tiles de metadatos para Ingresos / Egresos
.meta-tile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  height: 100%;
  min-width: 0;
  overflow: hidden;
}

.meta-tile-content {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
}

.meta-tile-label {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: rgba(var(--v-theme-on-surface), 0.55);
  line-height: 1.2;
}

.meta-tile-value {
  font-size: 0.86rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
  margin-top: 2px;
  line-height: 1.3;
  white-space: normal;
  word-break: break-word;
  overflow-wrap: break-word;
}

.note-empty-attachments {
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.attachment-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.08) !important;
    border-color: rgba(var(--v-theme-primary), 0.35) !important;
  }
}

.attachment-preview-canvas {
  height: 155px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
  padding: 8px;
  overflow: hidden;
}

.attachment-preview-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 6px;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
}

.image-hover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.38);
  backdrop-filter: blur(1px);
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
