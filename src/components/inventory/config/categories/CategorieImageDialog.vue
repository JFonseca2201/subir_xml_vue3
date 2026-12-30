<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  title: {
    type: String,
    default: 'Imagen de Categoría',
  },
  imageSrc: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="500px"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-image-line" />
        </div>
        <h3 class="custom-dialog-title">
          {{ title || 'Imagen de Categoría' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Vista previa de la imagen asociada
        </p>
      </div>

      <VCardText class="pa-6 text-center">
        <VImg
          :src="imageSrc"
          max-width="360"
          max-height="280"
          contain
          class="rounded-lg mx-auto border"
        />
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center bg-surface">
        <VBtn
          color="secondary"
          variant="outlined"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
