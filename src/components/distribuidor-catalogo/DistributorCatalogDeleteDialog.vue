<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  catalog: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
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
    max-width="460"
    persistent
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card rounded-xl elevation-16 overflow-hidden">
      <div class="custom-dialog-header-danger bg-error text-white pa-5 text-center position-relative">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="loading"
          @click="close"
        />
        <div class="custom-dialog-avatar mx-auto mb-2 d-flex align-center justify-center rounded-circle">
          <VIcon
            icon="ri-delete-bin-line"
            size="30"
          />
        </div>
        <h3 class="custom-dialog-title font-weight-bold mb-1 text-white">
          Eliminar Catálogo PDF
        </h3>
        <p class="custom-dialog-subtitle text-caption mb-0 text-white opacity-80">
          Esta acción removerá el archivo PDF del servidor y su índice de texto plano
        </p>
      </div>

      <VCardText class="pa-5 text-center">
        <div
          v-if="catalog"
          class="d-flex flex-column align-center"
        >
          <VAvatar
            color="error"
            variant="tonal"
            size="52"
            class="rounded-xl mb-3"
          >
            <VIcon
              icon="ri-file-pdf-fill"
              size="30"
              color="error"
            />
          </VAvatar>

          <h4 class="text-subtitle-1 font-weight-bold text-high-emphasis mb-1">
            {{ catalog.title || catalog.file_name }}
          </h4>
          <div class="text-caption text-medium-emphasis mb-3">
            Distribuidor: <strong>{{ catalog.supplier_name }}</strong>
          </div>

          <div class="pa-3 rounded-xl border d-flex flex-column gap-1.5 text-start w-100 mb-3 bg-background">
            <div class="d-flex justify-space-between align-center">
              <span class="text-caption text-medium-emphasis">Archivo físico:</span>
              <span
                class="text-caption font-mono font-weight-bold text-truncate"
                style="max-width: 220px;"
              >
                {{ catalog.original_filename || catalog.file_name }}
              </span>
            </div>
            <div class="d-flex justify-space-between align-center">
              <span class="text-caption text-medium-emphasis">Tamaño / Páginas:</span>
              <span class="text-caption font-mono">
                {{ catalog.formatted_file_size }} • {{ catalog.total_pages }} págs.
              </span>
            </div>
          </div>

          <div class="d-flex align-center justify-center gap-1.5 text-error text-caption font-weight-medium">
            <VIcon
              icon="ri-error-warning-line"
              size="16"
            />
            <span>Esta acción es irreversible y no se puede deshacer.</span>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium text-none"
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
          class="rounded-lg px-5 font-weight-bold elevation-2 text-none"
          height="40"
          :loading="loading"
          @click="emit('confirm')"
        >
          Eliminar Catálogo
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
