<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  quote: {
    type: Object,
    default: null,
  },
  getClientName: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="500"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-close-circle-line" />
        </div>
        <h3 class="custom-dialog-title">
          Anular Cotización
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción cambiará el estado de la cotización
        </p>
      </div>

      <VCardText class="pa-6 text-center">
        <p class="text-body-1 mb-2">
          ¿Está seguro que desea anular la cotización <strong>{{ quote?.document_number }}</strong>?
        </p>
        <p class="text-body-2 text-medium-emphasis mb-3">
          Esta acción no se puede revertir y la cotización pasará a estado Anulada.
        </p>
        <div
          v-if="quote?.client"
          class="rounded-lg pa-3 text-caption text-medium-emphasis border"
          style="background: rgba(var(--v-theme-on-surface), 0.02);"
        >
          Cliente: <strong class="text-high-emphasis">{{ getClientName(quote?.client) }}</strong>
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
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="error"
          variant="elevated"
          prepend-icon="ri-close-circle-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('confirm')"
        >
          Anular
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
