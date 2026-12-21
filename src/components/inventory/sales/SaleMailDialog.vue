<script setup>
import { ref, computed, watch } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  saleSelected: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits([
  'update:isDialogVisible',
  'mail-sent',
])

const { showNotification } = useGlobalToast()
const isMailSending = ref(false)
const recipientEmail = ref('')

watch(
  () => [props.isDialogVisible, props.saleSelected],
  ([visible, sale]) => {
    if (visible && sale) {
      recipientEmail.value = (sale.client?.email || sale.email_sent_to || '').trim()
    }
  },
  { immediate: true },
)

const isValidEmail = computed(() => {
  const val = (recipientEmail.value || '').trim()

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)
})

const wasPreviouslySent = computed(() => {
  return Boolean(props.saleSelected?.email_sent_at || props.saleSelected?.email_send_status === 'sent')
})

const formatDateTime = val => {
  if (!val) return ''
  try {
    const d = new Date(val)
    if (Number.isNaN(d.getTime())) return String(val)

    return new Intl.DateTimeFormat('es-EC', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d)
  } catch (_) {
    return String(val)
  }
}

const getClientName = client => {
  if (!client) return 'Cliente no disponible'

  return client.full_name || `${client.name || ''} ${client.surname || ''}`.trim() || client.n_document || 'Cliente sin nombre'
}

const getDocumentTypeInfo = type => {
  const map = {
    invoice: { color: 'primary', text: 'Factura' },
    quote: { color: 'info', text: 'Cotización' },
    sale_note: { color: 'warning', text: 'Nota de Venta' },
  }

  return map[type] || { color: 'grey', text: type || 'Documento' }
}

const closeDialog = () => {
  if (isMailSending.value) return
  emit('update:isDialogVisible', false)
}

const confirmSendMail = async () => {
  if (!props.saleSelected?.id || !isValidEmail.value) return

  isMailSending.value = true
  try {
    const isInvoice = props.saleSelected.document_type === 'invoice'
    const targetEmail = recipientEmail.value.trim()

    const endpoint = isInvoice
      ? `sales/${props.saleSelected.id}/sri/enviar-email`
      : `sales/${props.saleSelected.id}/enviar-cotizacion`

    const response = await $api(endpoint, {
      method: 'POST',
      body: { email: targetEmail },
    })

    if (response?.success) {
      showNotification(response.message || `Comprobante enviado exitosamente a ${targetEmail}.`, 'success')
      emit('mail-sent', {
        saleId: props.saleSelected.id,
        email_sent_at: response.email_sent_at || new Date().toISOString(),
        email_sent_to: response.email_sent_to || targetEmail,
        email_send_status: response.email_send_status || 'sent',
      })
      closeDialog()
    } else {
      showNotification(response?.message || 'Error al despachar el correo.', 'error')
      emit('mail-sent', {
        saleId: props.saleSelected.id,
        email_send_status: 'failed',
        email_send_error: response?.message || 'Error al despachar el correo.',
      })
    }
  } catch (error) {
    console.error('Error al enviar correo:', error)
    const msg = error?.response?._data?.message || error?.data?.message || 'Error al despachar el correo.'
    showNotification(msg, 'error')
    emit('mail-sent', {
      saleId: props.saleSelected.id,
      email_send_status: 'failed',
      email_send_error: msg,
    })
  } finally {
    isMailSending.value = false
  }
}
</script>

<template>
  <VDialog
    :model-value="isDialogVisible"
    scrollable
    max-width="500"
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card">
      <!-- Header Banner Primary -->
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="isMailSending"
          @click="closeDialog"
        />
        <div class="custom-dialog-avatar">
          <VIcon :icon="wasPreviouslySent ? 'ri-mail-check-line' : 'ri-mail-send-line'" />
        </div>
        <h3 class="custom-dialog-title">
          {{ wasPreviouslySent ? 'Reenviar Comprobante' : 'Enviar por Correo' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Se enviará el comprobante adjunto al correo electrónico indicado
        </p>
      </div>

      <VCardText class="pa-5">
        <!-- Acuse previo si ya fue enviado -->
        <VAlert
          v-if="wasPreviouslySent"
          type="success"
          variant="tonal"
          density="compact"
          icon="ri-mail-check-line"
          class="mb-4 rounded-lg text-caption"
        >
          <strong>Enviado anteriormente</strong>
          <span v-if="saleSelected?.email_sent_to"> a {{ saleSelected.email_sent_to }}</span>
          <span v-if="saleSelected?.email_sent_at"> el {{ formatDateTime(saleSelected.email_sent_at) }}</span>.
        </VAlert>

        <VAlert
          v-else-if="saleSelected?.email_send_status === 'failed'"
          type="error"
          variant="tonal"
          density="compact"
          icon="ri-mail-close-line"
          class="mb-4 rounded-lg text-caption"
        >
          <strong>Último envío fallido:</strong> {{ saleSelected.email_send_error || 'Error de envío SMTP' }}
        </VAlert>

        <!-- Tarjeta de Documento y Cliente -->
        <VCard
          variant="tonal"
          color="primary"
          class="rounded-lg mb-4"
        >
          <VCardText class="pa-3.5 d-flex justify-space-between align-center gap-3">
            <div class="min-w-0">
              <div class="text-caption font-weight-bold text-primary text-uppercase">
                {{ getClientName(saleSelected?.client) }}
              </div>
              <div class="d-flex align-center gap-1.5 mt-0.5">
                <VIcon icon="ri-file-text-line" size="16" color="primary" />
                <span class="font-weight-bold text-high-emphasis font-mono text-body-1">
                  {{ saleSelected?.document_number }}
                </span>
              </div>
            </div>
            <VChip
              size="small"
              :color="getDocumentTypeInfo(saleSelected?.document_type)?.color"
              variant="flat"
              class="font-weight-semibold text-capitalize flex-shrink-0"
            >
              {{ getDocumentTypeInfo(saleSelected?.document_type)?.text }}
            </VChip>
          </VCardText>
        </VCard>

        <!-- Correo destinatario (prellenado del cliente, editable si se desea) -->
        <VTextField
          v-model="recipientEmail"
          label="Correo electrónico de destino *"
          placeholder="cliente@ejemplo.com"
          prepend-inner-icon="ri-mail-line"
          variant="outlined"
          density="comfortable"
          color="primary"
          clearable
          :disabled="isMailSending"
          :error="Boolean(recipientEmail) && !isValidEmail"
          :error-messages="Boolean(recipientEmail) && !isValidEmail ? ['Ingresa un correo electrónico válido'] : []"
          hint="Puedes confirmar el correo del cliente o ingresar otro destinatario."
          persistent-hint
          @keyup.enter="confirmSendMail"
        />
      </VCardText>

      <VDivider class="border-opacity-25" />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          color="secondary"
          variant="outlined"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium text-none"
          height="40"
          :disabled="isMailSending"
          @click="closeDialog"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-send-plane-fill"
          class="rounded-lg px-5 font-weight-bold text-none"
          height="40"
          :loading="isMailSending"
          :disabled="!isValidEmail"
          @click="confirmSendMail"
        >
          {{ wasPreviouslySent ? 'Reenviar Ahora' : 'Enviar Ahora' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
