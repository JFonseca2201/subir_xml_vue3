<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  transfer: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  getAccountName: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
  formatDate: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm', 'close'])

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
  emit('close')
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="500"
    persistent
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="loading"
          @click="close"
        />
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
          <VAvatar
            size="72"
            color="primary"
            variant="tonal"
            class="mb-3"
          >
            <VIcon
              icon="ri-arrow-left-right-line"
              size="36"
            />
          </VAvatar>

          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis">
              ¿Eliminar esta transferencia?
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              Monto a revertir: <strong class="text-error font-weight-bold font-mono">{{ formatCurrency(transfer?.amount) }}</strong>
            </p>

            <div class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat">
              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Cuenta Origen (Sale de):</span>
                <span class="text-caption font-weight-bold text-error">
                  {{ getAccountName(transfer?.source_account) }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Cuenta Destino (Ingresa a):</span>
                <span class="text-caption font-weight-bold text-success">
                  {{ getAccountName(transfer?.destination_account) }}
                </span>
              </div>

              <div
                v-if="transfer?.description"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Descripción:</span>
                <span
                  class="text-caption text-high-emphasis text-truncate"
                  style="max-width: 220px;"
                >
                  {{ transfer.description }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Fecha:</span>
                <span class="text-caption font-mono font-weight-medium">
                  {{ formatDate(transfer?.transfer_date || transfer?.created_at) }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Monto Transferido:</span>
                <span class="text-caption font-weight-bold text-primary font-mono">
                  {{ formatCurrency(transfer?.amount) }}
                </span>
              </div>
            </div>

            <div class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium text-center">
              <VIcon
                icon="ri-error-warning-line"
                size="16"
              />
              <span>Esta acción revertirá los fondos a sus cuentas de origen y destino originales.</span>
            </div>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          :disabled="loading"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="error"
          variant="elevated"
          prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold elevation-2"
          height="40"
          :loading="loading"
          @click="emit('confirm')"
        >
          Confirmar Eliminación
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
