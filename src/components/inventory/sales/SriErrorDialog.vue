<script setup>
import { computed } from 'vue'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  errorMsg: {
    type: String,
    default: '',
  },
  sale: {
    type: Object,
    default: null,
  },
  isSyncing: {
    type: Boolean,
    default: false,
  },
  isResending: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits([
  'update:isDialogVisible',
  'verify-sri',
  'sync-status',
  'resend',
])

const isSriNetworkError = computed(() => {
  if (!props.errorMsg) return false
  const err = props.errorMsg.toLowerCase()
  
  return (
    err.includes('curl') ||
    err.includes('timeout') ||
    err.includes('timed out') ||
    err.includes('conexión') ||
    err.includes('conexion') ||
    err.includes('503') ||
    err.includes('502') ||
    err.includes('504') ||
    err.includes('fuera de servicio') ||
    err.includes('servidor') ||
    err.includes('connection refused')
  )
})

const isSaleCanceled = computed(() => props.sale?.status === 'canceled')

const closeDialog = () => {
  if (props.isSyncing || props.isResending) return
  emit('update:isDialogVisible', false)
}

const onVerifySri = () => {
  emit('verify-sri')
}

const onSyncStatus = () => {
  if (props.sale && !props.isSyncing && !props.isResending) {
    emit('sync-status', props.sale)
  }
}

const onResend = () => {
  if (props.sale && !props.isSyncing && !props.isResending) {
    emit('resend', props.sale)
  }
}
</script>

<template>
  <VDialog
    :model-value="isDialogVisible"
    max-width="620"
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-error">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="isSyncing || isResending"
          @click="closeDialog"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-alert-line" />
        </div>
        <h3 class="custom-dialog-title">
          Detalle de Respuesta SRI
        </h3>
        <p
          v-if="sale?.document_number"
          class="custom-dialog-subtitle"
        >
          Factura {{ sale.document_number }}
        </p>
      </div>

      <VCardText class="pa-5">
        <p class="text-body-2 text-medium-emphasis mb-3">
          El Servicio de Rentas Internas (SRI) retornó la siguiente observación al procesar este comprobante:
        </p>
        <div class="bg-surface pa-4 rounded-lg text-body-2 font-weight-medium text-high-emphasis text-wrap font-monospace border mb-4">
          {{ errorMsg || 'Sin detalle de error registrado por el SRI.' }}
        </div>

        <VAlert
          v-if="isSriNetworkError"
          type="warning"
          variant="tonal"
          border="start"
          class="rounded-lg"
        >
          <template #prepend>
            <VIcon icon="ri-wifi-off-line" />
          </template>
          <div class="text-caption">
            <strong>Posible Caída del Servidor SRI:</strong> Este error indica problemas de conectividad o tiempo de
            espera
            agotado con los servidores del SRI. Puedes verificar el estado actual de los Web Services y reintentar el
            envío
            una vez que el SRI esté operativo.
          </div>
        </VAlert>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-space-between flex-wrap gap-2 bg-surface">
        <VBtn
          color="info"
          variant="tonal"
          prepend-icon="ri-wifi-line"
          :disabled="isSyncing || isResending"
          @click="onVerifySri"
        >
          Verificar Servidores SRI
        </VBtn>

        <div class="d-flex gap-2">
          <VBtn
            color="secondary"
            variant="outlined"
            prepend-icon="ri-close-line"
            class="rounded-lg px-5 font-weight-medium"
            height="40"
            :disabled="isSyncing || isResending"
            @click="closeDialog"
          >
            Cerrar
          </VBtn>
          <VBtn
            v-if="sale && !isSaleCanceled"
            color="info"
            variant="tonal"
            prepend-icon="ri-refresh-line"
            :loading="isSyncing"
            :disabled="isResending"
            @click="onSyncStatus"
          >
            Consultar Autorización SRI
          </VBtn>
          <VBtn
            v-if="sale && !isSaleCanceled"
            color="primary"
            variant="elevated"
            prepend-icon="ri-restart-line"
            :loading="isResending"
            :disabled="isSyncing"
            @click="onResend"
          >
            Reenviar al SRI
          </VBtn>
        </div>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
