<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  novelty: {
    type: Object,
    default: null,
  },
  loading: {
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
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <div class="custom-dialog-header-danger">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-delete-bin-line" />
        </div>
        <h3 class="custom-dialog-title">
          Eliminar Novedad
        </h3>
        <p class="custom-dialog-subtitle">
          Confirmación de eliminación del registro
        </p>
      </div>

      <VCardText class="pa-5 text-body-2">
        ¿Seguro que deseas eliminar la novedad de
        <strong>{{ novelty?.employee?.full_name }}</strong>
        del <strong>{{ novelty?.novelty_date }}</strong> ({{ novelty?.reason }})?
        <VAlert
          v-if="novelty?.deducts_vacation && Number(novelty?.hours || 0) > 0"
          type="info"
          variant="tonal"
          density="compact"
          class="mt-3 rounded-lg"
        >
          Se revertirán automáticamente <strong>+{{ novelty.hours }}h</strong> a su bolsa de vacaciones.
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
          color="error"
          variant="elevated"
          :loading="loading"
          prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('confirm')"
        >
          Eliminar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
