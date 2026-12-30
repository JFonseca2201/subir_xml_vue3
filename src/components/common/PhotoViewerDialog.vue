<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  photos: {
    type: Array,
    default: () => [],
  },
  currentIndex: {
    type: Number,
    default: 0,
  },
  docNumber: {
    type: String,
    default: '',
  },
  isDownloading: {
    type: Boolean,
    default: false,
  },
  getUrl: {
    type: Function,
    required: true,
  },
  isImage: {
    type: Boolean,
    default: true,
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:currentIndex',
  'download',
  'manage',
])

const activePhoto = computed(() => props.photos[props.currentIndex] || null)

const close = () => {
  emit('update:modelValue', false)
}

const prev = () => {
  if (props.currentIndex > 0) emit('update:currentIndex', props.currentIndex - 1)
}

const next = () => {
  if (props.currentIndex < props.photos.length - 1) emit('update:currentIndex', props.currentIndex + 1)
}

const manageAttachments = () => {
  close()
  emit('manage')
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="920"
    scrollable
    class="photo-viewer-dialog"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="rounded-xl overflow-hidden elevation-10">
      <!-- Header -->
      <VCardTitle class="d-flex align-center justify-space-between bg-primary text-white pa-3 pa-sm-4 flex-none gap-2">
        <div
          class="d-flex align-center gap-2 gap-sm-3 overflow-hidden me-1"
          style="min-width: 0; flex: 1 1 auto;"
        >
          <VAvatar
            color="white"
            variant="tonal"
            size="36"
            rounded="lg"
            class="flex-shrink-0"
          >
            <VIcon
              icon="ri-image-line"
              color="white"
              size="20"
            />
          </VAvatar>
          <div
            style="min-width: 0;"
            class="overflow-hidden"
          >
            <div class="text-subtitle-1 font-weight-bold text-white leading-tight text-truncate">
              {{ activePhoto?.file_name || 'Comprobante de Pago' }}
            </div>
            <div class="text-caption text-white opacity-80 text-truncate">
              Archivo {{ currentIndex + 1 }} de {{ photos.length }}
              <span v-if="docNumber"> • {{ docNumber }}</span>
            </div>
          </div>
        </div>
        <div class="d-flex align-center gap-1 gap-sm-2 flex-shrink-0">
          <VBtn
            color="white"
            variant="tonal"
            size="small"
            class="font-weight-medium text-white me-1"
            :loading="isDownloading"
            @click="emit('download', activePhoto)"
          >
            <VIcon
              icon="ri-download-2-line"
              class="me-sm-1"
            />
            <span class="d-none d-sm-inline">Descargar</span>
          </VBtn>
          <VBtn
            icon="ri-close-line"
            variant="text"
            color="white"
            size="small"
            @click="close"
          />
        </div>
      </VCardTitle>

      <!-- Body -->
      <VCardText
        class="pa-2 pa-sm-4 d-flex align-center justify-center position-relative"
        style="min-height: 380px; max-height: 75vh; overflow: auto; background: rgba(var(--v-theme-on-surface), 0.04);"
      >
        <VBtn
          v-if="photos.length > 1"
          icon="ri-arrow-left-s-line"
          variant="elevated"
          color="primary"
          class="position-absolute elevation-4"
          style="left: 12px; z-index: 10;"
          :disabled="currentIndex === 0"
          @click="prev"
        />

        <div
          v-if="isImage"
          class="d-flex align-center justify-center w-100 h-100 pa-2"
        >
          <img
            :src="getUrl(activePhoto)"
            :alt="activePhoto?.file_name || 'Comprobante'"
            class="img-fluid rounded-xl elevation-4 border"
            style="max-width: 100%; max-height: 68vh; object-fit: contain; background: transparent;"
          >
        </div>

        <div
          v-else
          class="d-flex flex-column align-center justify-center pa-4 pa-sm-8 text-center"
        >
          <VAvatar
            color="error"
            size="64"
            variant="tonal"
            class="mb-3"
          >
            <VIcon
              icon="ri-file-pdf-2-line"
              size="36"
            />
          </VAvatar>
          <div
            class="text-subtitle-1 font-weight-bold mb-1 text-high-emphasis text-truncate"
            style="max-width: 280px;"
          >
            Documento PDF
          </div>
          <div
            class="text-caption text-medium-emphasis mb-4 text-truncate"
            style="max-width: 280px;"
          >
            {{ activePhoto?.file_name }}
          </div>
          <div
            class="d-flex flex-column flex-sm-row gap-2 w-100 justify-center"
            style="max-width: 320px;"
          >
            <VBtn
              color="primary"
              variant="elevated"
              prepend-icon="ri-external-link-line"
              target="_blank"
              :href="getUrl(activePhoto)"
              size="small"
            >
              Abrir PDF en pestaña
            </VBtn>
            <VBtn
              color="success"
              variant="tonal"
              prepend-icon="ri-download-2-line"
              size="small"
              @click="emit('download', activePhoto)"
            >
              Descargar PDF
            </VBtn>
          </div>
        </div>

        <VBtn
          v-if="photos.length > 1"
          icon="ri-arrow-right-s-line"
          variant="elevated"
          color="primary"
          class="position-absolute elevation-4"
          style="right: 12px; z-index: 10;"
          :disabled="currentIndex === photos.length - 1"
          @click="next"
        />
      </VCardText>

      <!-- Footer -->
      <VCardActions class="pa-3 pa-sm-4 bg-surface border-t d-flex flex-column flex-sm-row justify-space-between align-stretch align-sm-center flex-none gap-2">
        <div class="text-caption text-medium-emphasis font-weight-medium text-center text-sm-start order-1 order-sm-0">
          <span v-if="activePhoto?.file_size">
            Tamaño: {{ (activePhoto.file_size / 1024).toFixed(1) }} KB
          </span>
        </div>
        <div class="photo-viewer-buttons d-flex flex-column flex-sm-row gap-2 order-0 order-sm-1">
          <VBtn
            variant="elevated"
            color="primary"
            size="small"
            prepend-icon="ri-attachment-2"
            class="font-weight-medium"
            @click="manageAttachments"
          >
            Gestionar Adjuntos
          </VBtn>
          <VBtn
            variant="outlined"
            prepend-icon="ri-close-line"
            color="secondary"
            size="small"
            class="font-weight-medium px-4"
            @click="close"
          >
            Cerrar
          </VBtn>
        </div>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
