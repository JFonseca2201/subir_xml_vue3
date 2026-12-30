<script setup>
import StandardSkeleton from '@/components/common/StandardSkeleton.vue'

defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  title: {
    type: String,
    default: 'Vista previa PDF',
  },
  subtitle: {
    type: String,
    default: 'Vista previa del documento oficial para impresión',
  },
  url: {
    type: String,
    default: '',
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'loaded'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="960"
    scrollable
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary py-3 px-5 d-flex align-center justify-space-between position-relative">
        <div class="d-flex align-center gap-3">
          <VAvatar
            size="38"
            color="white"
            variant="tonal"
            class="rounded-lg"
          >
            <VIcon
              icon="ri-file-pdf-line"
              size="22"
              color="white"
            />
          </VAvatar>
          <div class="text-start">
            <h3 class="text-subtitle-1 font-weight-bold text-white mb-0">
              {{ title }}
            </h3>
            <p class="text-caption text-white opacity-80 mb-0">
              {{ subtitle }}
            </p>
          </div>
        </div>
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
      </div>

      <VCardText
        class="pa-0 position-relative"
        style="height: 720px; overflow: hidden;"
      >
        <div
          v-if="loading"
          class="pa-6 position-absolute bg-surface"
          style="inset: 0; z-index: 2;"
        >
          <StandardSkeleton
            :rows="10"
            :columns="2"
          />
        </div>
        <iframe
          v-if="url"
          :src="url"
          width="100%"
          height="100%"
          style="border: none;"
          @load="emit('loaded')"
        />
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-3 px-5 d-flex justify-end align-center bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="38"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
