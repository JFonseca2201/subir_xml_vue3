<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  aporte: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm', 'close'])

const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(Number(value) || 0)
}

const cleanAccountName = name => {
  if (!name) return 'N/A'

  return String(name)
    .replace(/\(EFECTIVO\)/gi, '')
    .replace(/\(TRANSFERENCIA\)/gi, '')
    .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
    .trim()
}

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
          Eliminar Aporte
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción revertirá el saldo y no se puede deshacer
        </p>
      </div>

      <VCardText
        v-if="aporte"
        class="pa-6"
      >
        <div class="text-center">
          <VAvatar
            size="72"
            color="primary"
            variant="tonal"
            class="mb-3"
          >
            <VIcon
              icon="ri-hand-coin-line"
              size="36"
            />
          </VAvatar>

          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis">
              ¿Eliminar este aporte de capital?
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              Socio: <strong class="text-high-emphasis font-weight-bold">{{ aporte.partner_nombre }}</strong>
            </p>

            <div class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat">
              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Socio Inversionista:</span>
                <span class="text-caption font-weight-bold text-slate-900">
                  {{ aporte.partner_nombre }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Cuenta Receptora:</span>
                <span class="text-caption font-weight-bold text-primary">
                  {{ cleanAccountName(aporte.cuenta) }}
                </span>
              </div>

              <div
                v-if="aporte.metodo_pago"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Método de Pago:</span>
                <span class="text-caption text-medium-emphasis text-uppercase font-weight-medium">
                  {{ aporte.metodo_pago }}
                </span>
              </div>

              <div
                v-if="aporte.descripcion"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Descripción:</span>
                <span
                  class="text-caption text-high-emphasis text-truncate"
                  style="max-width: 220px;"
                >
                  {{ aporte.descripcion }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Monto Aportado:</span>
                <span class="text-caption font-weight-bold text-success font-mono">
                  +{{ formatCurrency(aporte.monto) }}
                </span>
              </div>
            </div>

            <div class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium text-center">
              <VIcon
                icon="ri-error-warning-line"
                size="16"
              />
              <span>Esta acción revertirá los fondos de la cuenta asociada y no se puede deshacer.</span>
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
          :disabled="loading"
          @click="emit('confirm')"
        >
          Confirmar Eliminación
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
