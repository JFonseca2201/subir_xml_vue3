<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  loading: {
    type: Boolean,
    default: false,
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
    persistent
    max-width="480"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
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
          <VIcon icon="ri-lock-password-line" />
        </div>
        <h3 class="custom-dialog-title">
          Confirmar Sellado del Día
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción cerrará permanentemente los registros de arqueo
        </p>
      </div>

      <VCardText class="pa-6 text-center text-body-1">
        ¿Estás seguro de que deseas sellar el día seleccionado? Esta acción no podrá deshacerse.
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
          color="primary"
          variant="elevated"
          prepend-icon="ri-check-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="loading"
          :disabled="loading"
          @click="emit('confirm')"
        >
          Confirmar Sellado
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
