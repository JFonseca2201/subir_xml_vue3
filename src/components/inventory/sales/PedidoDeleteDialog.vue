<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  pedido: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  formatDate: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
  getStatusClass: {
    type: Function,
    required: true,
  },
  getStatusInfo: {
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
    <VCard
      v-if="pedido"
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
          Eliminar Pedido
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción removerá el pedido a distribuidor seleccionado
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
              icon="ri-truck-line"
              size="36"
            />
          </VAvatar>

          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis">
              ¿Eliminar este pedido a distribuidor?
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              Pedido <strong class="font-mono text-error font-weight-bold">#{{ String(pedido.id).padStart(5, '0') }}</strong>
            </p>

            <div
              class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat"
              style="background-color: #f8fafc;"
            >
              <div
                v-if="pedido.distribuidor?.name"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Distribuidor:</span>
                <span
                  class="text-caption font-weight-bold text-slate-900 text-truncate"
                  style="max-width: 220px;"
                >
                  {{ pedido.distribuidor.name }}
                </span>
              </div>

              <div
                v-if="pedido.distribuidor?.ruc"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">RUC:</span>
                <span class="text-caption font-mono font-weight-medium">
                  {{ pedido.distribuidor.ruc }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Fecha:</span>
                <span class="text-caption font-mono font-weight-medium">
                  {{ formatDate(pedido.created_at) }}
                </span>
              </div>

              <div
                v-if="pedido.usuario?.name"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Solicitado por:</span>
                <span class="text-caption font-weight-medium text-slate-800">
                  {{ pedido.usuario.name }}
                </span>
              </div>

              <div
                v-if="pedido.estado"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Estado:</span>
                <div
                  class="status-pill-clean"
                  :class="getStatusClass(pedido.estado)"
                >
                  <span class="status-dot" />
                  <span>{{ getStatusInfo(pedido.estado).text }}</span>
                </div>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Total del Pedido:</span>
                <span class="text-caption font-mono font-weight-bold text-primary">
                  {{ formatCurrency(pedido.total) }}
                </span>
              </div>
            </div>

            <div class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium text-center">
              <VIcon
                icon="ri-error-warning-line"
                size="16"
              />
              <span>Esta acción es irreversible y no se puede deshacer.</span>
            </div>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3"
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
