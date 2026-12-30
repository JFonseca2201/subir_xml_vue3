<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  hasServices: {
    type: Boolean,
    default: false,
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
    max-width="460"
    persistent
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <div class="custom-dialog-header-warning">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-car-line" />
        </div>
        <h3 class="custom-dialog-title">
          Orden sin Vehículo
        </h3>
        <p class="custom-dialog-subtitle">
          Confirmación antes de continuar
        </p>
      </div>

      <VCardText class="pa-5 text-center">
        <p class="text-body-1 font-weight-semibold text-high-emphasis mb-2">
          ¿Está seguro que desea generar la orden sin un vehículo?
        </p>
        <p class="text-caption text-medium-emphasis mb-0">
          No se ha seleccionado ningún vehículo para esta orden de trabajo. Si deseas vincular uno, presiona Cancelar para seleccionarlo o registrarlo.
        </p>
        <VAlert
          v-if="hasServices"
          type="warning"
          variant="tonal"
          density="compact"
          class="mt-3 text-left text-caption"
        >
          Esta orden incluye servicios. Puedes continuar sin vehículo si lo deseas, o cancelar para asociar el vehículo atendido.
        </VAlert>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium"
          height="40"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-check-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('confirm')"
        >
          Sí, continuar sin vehículo
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
