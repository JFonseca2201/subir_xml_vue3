<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  workOrder: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  hasAuthorizedInvoice: {
    type: Boolean,
    default: false,
  },
  formatNumber: {
    type: Function,
    required: true,
  },
  getClientName: {
    type: Function,
    required: true,
  },
  formatDate: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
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
    <VCard
      v-if="workOrder"
      class="custom-dialog-card elevation-12"
    >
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
          Eliminar Orden de Trabajo
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción removerá permanentemente la orden seleccionada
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
              icon="ri-file-settings-line"
              size="36"
            />
          </VAvatar>

          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis">
              ¿Eliminar permanentemente esta orden?
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              Orden <strong class="font-mono text-error font-weight-bold">{{ formatNumber(workOrder.number, workOrder.id) }}</strong>
            </p>

            <div class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat">
              <div
                v-if="workOrder.client"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Cliente:</span>
                <span
                  class="text-caption font-weight-bold text-slate-900 text-truncate"
                  style="max-width: 220px;"
                >
                  {{ getClientName(workOrder.client) }}
                </span>
              </div>

              <div
                v-if="workOrder.vehicle"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Vehículo:</span>
                <span class="text-caption font-mono font-weight-bold text-primary">
                  {{ workOrder.vehicle.license_plate ? workOrder.vehicle.license_plate.toUpperCase() : 'SIN PLACA' }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Fecha:</span>
                <span class="text-caption font-mono font-weight-medium">
                  {{ formatDate(workOrder.date || workOrder.created_at) }}
                </span>
              </div>

              <div
                v-if="workOrder.total"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Total:</span>
                <span class="text-caption font-mono font-weight-bold text-slate-900">
                  ${{ parseFloat(workOrder.total || 0).toFixed(2) }}
                </span>
              </div>
            </div>

            <VAlert
              v-if="hasAuthorizedInvoice"
              type="error"
              variant="tonal"
              class="mt-4 text-start rounded-lg"
              border="start"
            >
              <template #prepend>
                <VIcon icon="ri-shield-cross-line" />
              </template>
              <div class="text-caption font-weight-medium">
                <strong>Factura Autorizada por el SRI:</strong> Esta orden de trabajo ya cuenta con una factura autorizada por el SRI. Por regulaciones fiscales y tributarias, no puede ser eliminada.
              </div>
            </VAlert>

            <div
              v-else
              class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium text-center"
            >
              <VIcon
                icon="ri-error-warning-line"
                size="16"
              />
              <span>Esta acción es irreversible y eliminará todos los registros asociados.</span>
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
          {{ hasAuthorizedInvoice ? 'Cerrar' : 'Cancelar' }}
        </VBtn>
        <VBtn
          v-if="!hasAuthorizedInvoice"
          color="error"
          variant="elevated"
          prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold elevation-2"
          height="40"
          :loading="loading"
          @click="emit('confirm')"
        >
          Sí, Eliminar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
