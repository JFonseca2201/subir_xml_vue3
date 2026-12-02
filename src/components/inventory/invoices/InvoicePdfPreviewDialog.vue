<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  invoice: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:isDialogVisible'])

const { showNotification } = useGlobalToast()

const isLoading = ref(false)
const errorMessage = ref('')
const pdfBlobUrl = ref('')
const pdfBlob = ref(null)
const iframeRef = ref(null)

const dialogVisible = computed({
  get: () => props.isDialogVisible,
  set: val => emit('update:isDialogVisible', val),
})

const docTypeLabel = computed(() => {
  const dt = props.invoice?.document_type
  if (dt === 'sale_note') return 'Nota de Venta'
  if (dt === 'internal') return 'Comprobante Interno'

  return 'Factura de Compra'
})

const buildDownloadFileName = () => {
  const dt = props.invoice?.document_type
  const prefix = dt === 'sale_note' ? 'Nota_Venta_Compra' : (dt === 'internal' ? 'Comprobante_Compra' : 'Factura_Compra')
  const num = String(props.invoice?.invoice_number || props.invoice?.id || 'SN').replace(/[^A-Za-z0-9\-_]/g, '')
  const rawSupplier = String(props.invoice?.supplier?.name || 'PROVEEDOR')
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, 32)

  return `${prefix}_${num}_${rawSupplier || 'PROVEEDOR'}.pdf`
}

const revokeBlobUrl = () => {
  if (pdfBlobUrl.value) {
    URL.revokeObjectURL(pdfBlobUrl.value)
    pdfBlobUrl.value = ''
  }
  pdfBlob.value = null
}

const loadPdf = async () => {
  if (!props.invoice?.id) return

  revokeBlobUrl()
  isLoading.value = true
  errorMessage.value = ''

  try {
    const response = await $api(`invoices/${props.invoice.id}/pdf`, {
      method: 'GET',
      responseType: 'blob',
    })

    const blob = response instanceof Blob
      ? (response.type === 'application/pdf' ? response : new Blob([response], { type: 'application/pdf' }))
      : new Blob([response], { type: 'application/pdf' })

    pdfBlob.value = blob
    pdfBlobUrl.value = URL.createObjectURL(blob)
  } catch (error) {
    console.error('Error al generar PDF de compra:', error)
    errorMessage.value = 'No se pudo cargar el PDF del comprobante de compra. Intenta nuevamente.'
    showNotification('Error al generar el PDF de compra', 'error')
  } finally {
    isLoading.value = false
  }
}

const downloadPdf = () => {
  if (!pdfBlobUrl.value) return

  const link = document.createElement('a')
  link.href = pdfBlobUrl.value
  link.download = buildDownloadFileName()
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

const openInNewTab = () => {
  if (!pdfBlobUrl.value) return
  window.open(pdfBlobUrl.value, '_blank', 'noopener,noreferrer')
}

const printPdf = () => {
  if (!pdfBlobUrl.value) return

  try {
    const win = iframeRef.value?.contentWindow
    if (win) {
      win.focus()
      win.print()

      return
    }
  } catch (e) {
    console.warn('No se pudo imprimir desde el iframe, abriendo en nueva pestaña:', e)
  }

  openInNewTab()
}

const closeDialog = () => {
  dialogVisible.value = false
}

watch(
  () => [props.isDialogVisible, props.invoice?.id],
  ([visible, invoiceId]) => {
    if (visible && invoiceId) {
      loadPdf()
    } else if (!visible) {
      revokeBlobUrl()
      errorMessage.value = ''
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  revokeBlobUrl()
})
</script>

<template>
  <VDialog
    v-model="dialogVisible"
    max-width="980"
    :fullscreen="$vuetify.display.smAndDown"
    transition="dialog-bottom-transition"
  >
    <VCard class="rounded-xl overflow-hidden d-flex flex-column" style="max-height: 92vh;">
      <!-- Cabecera -->
      <div class="pdf-preview-header d-flex align-center justify-space-between gap-3 px-4 px-sm-5 py-3.5">
        <div class="d-flex align-center gap-3 min-w-0">
          <div class="pdf-header-icon flex-shrink-0">
            <VIcon icon="ri-file-pdf-2-line" size="22" color="white" />
          </div>
          <div class="min-w-0">
            <div class="d-flex align-center gap-2 flex-wrap">
              <h3 class="text-subtitle-1 font-weight-bold text-white mb-0 text-truncate">
                {{ docTypeLabel }} #{{ invoice?.invoice_number || 'S/N' }}
              </h3>
              <VChip
                size="x-small"
                color="success"
                variant="flat"
                class="font-weight-bold text-white"
              >
                Formato SRI · Solo Taller
              </VChip>
            </div>
            <p class="text-caption text-white-75 mb-0 text-truncate">
              {{ invoice?.supplier?.name || 'Proveedor' }}
            </p>
          </div>
        </div>

        <div class="d-flex align-center gap-2 flex-shrink-0">
          <VBtn
            color="white"
            variant="flat"
            size="small"
            prepend-icon="ri-download-2-line"
            class="text-primary font-weight-bold rounded-lg text-none"
            :disabled="isLoading || !pdfBlobUrl"
            @click="downloadPdf"
          >
            Descargar PDF
          </VBtn>

          <VBtn
            variant="tonal"
            color="white"
            size="small"
            icon="ri-printer-line"
            class="rounded-lg d-none d-sm-inline-flex"
            title="Imprimir PDF"
            :disabled="isLoading || !pdfBlobUrl"
            @click="printPdf"
          />

          <VBtn
            variant="tonal"
            color="white"
            size="small"
            icon="ri-external-link-line"
            class="rounded-lg d-none d-sm-inline-flex"
            title="Abrir en nueva pestaña"
            :disabled="isLoading || !pdfBlobUrl"
            @click="openInNewTab"
          />

          <VBtn
            icon="ri-close-line"
            variant="text"
            size="small"
            class="pdf-close-btn"
            title="Cerrar"
            @click="closeDialog"
          />
        </div>
      </div>

      <!-- Visor PDF -->
      <VCardText class="pa-0 flex-grow-1 position-relative bg-slate-100" style="min-height: 70vh;">
        <div
          v-if="isLoading"
          class="d-flex flex-column align-center justify-center h-100 py-16 gap-3"
          style="min-height: 70vh;"
        >
          <VProgressCircular indeterminate color="primary" size="48" width="4" />
          <div class="text-body-2 font-weight-medium text-medium-emphasis">
            Generando comprobante de compra en formato SRI...
          </div>
        </div>

        <div
          v-else-if="errorMessage"
          class="d-flex flex-column align-center justify-center h-100 pa-8 text-center gap-3"
          style="min-height: 70vh;"
        >
          <VAvatar color="error" variant="tonal" size="56">
            <VIcon icon="ri-error-warning-line" size="30" />
          </VAvatar>
          <div class="text-subtitle-1 font-weight-bold text-high-emphasis">
            No se pudo generar la vista previa
          </div>
          <div class="text-body-2 text-medium-emphasis" style="max-width: 420px;">
            {{ errorMessage }}
          </div>
          <VBtn color="primary" variant="flat" prepend-icon="ri-refresh-line" @click="loadPdf">
            Reintentar
          </VBtn>
        </div>

        <iframe
          v-else-if="pdfBlobUrl"
          ref="iframeRef"
          :src="pdfBlobUrl"
          title="Vista previa PDF de Compra"
          class="purchase-pdf-iframe"
        />
      </VCardText>

      <!-- Footer -->
      <VDivider />
      <VCardActions class="px-4 px-sm-5 py-3 bg-surface d-flex align-center justify-space-between flex-wrap gap-2">
        <span class="text-caption text-medium-emphasis d-flex align-center gap-1.5">
          <VIcon icon="ri-information-line" size="15" color="primary" />
          Subtotal, IVA y Total calculados exclusivamente con los gastos y rubros del taller.
        </span>

        <div class="d-flex align-center gap-2 ms-auto">
          <VBtn
            color="primary"
            variant="tonal"
            size="small"
            prepend-icon="ri-download-2-line"
            class="rounded-lg text-none font-weight-semibold"
            :disabled="isLoading || !pdfBlobUrl"
            @click="downloadPdf"
          >
            Descargar
          </VBtn>
          <VBtn
            color="secondary"
            variant="outlined"
            size="small"
            prepend-icon="ri-close-line"
            class="rounded-lg text-none"
            @click="closeDialog"
          >
            Cerrar
          </VBtn>
        </div>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style lang="scss" scoped>
.pdf-preview-header {
  background: linear-gradient(135deg, #4f46e5 0%, #3730a3 100%);
  color: #ffffff;
}

.pdf-header-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}

.pdf-close-btn {
  color: #ffffff !important;
  background: rgba(255, 255, 255, 0.16) !important;
  border-radius: 8px !important;

  &:hover {
    background: rgba(255, 255, 255, 0.28) !important;
  }
}

.text-white-75 {
  color: rgba(255, 255, 255, 0.8);
}

.bg-slate-100 {
  background-color: #f1f5f9;
}

.purchase-pdf-iframe {
  width: 100%;
  height: 74vh;
  border: none;
  display: block;
}
</style>
