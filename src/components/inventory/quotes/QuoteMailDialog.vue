<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  quote: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  getClientName: {
    type: Function,
    required: true,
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
    max-width="480"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card">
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
          <VIcon icon="ri-mail-send-line" />
        </div>
        <h3 class="custom-dialog-title">
          Enviar Cotización
        </h3>
        <p class="custom-dialog-subtitle">
          Se enviará la cotización por correo electrónico
        </p>
      </div>

      <VCardText class="pa-6">
        <div class="text-center mb-6">
          <p class="text-body-2 text-medium-emphasis mb-2">
            ¿Estás seguro de enviar este documento a:
          </p>
          <div class="text-h6 font-weight-bold text-grey-darken-4 mb-1">
            {{ getClientName(quote?.client) }}
          </div>
          <div
            class="d-flex align-center justify-center text-body-2"
            :class="quote?.client?.email ? 'text-medium-emphasis' : 'text-error font-weight-medium'"
          >
            <VIcon
              :icon="quote?.client?.email ? 'ri-mail-line' : 'ri-error-warning-line'"
              size="16"
              class="mr-2"
            />
            {{ quote?.client?.email || 'El cliente no tiene correo registrado' }}
          </div>
        </div>

        <VCard
          variant="tonal"
          color="primary"
          class="rounded-lg border-opacity-25"
        >
          <VCardText class="pa-4 d-flex justify-space-between align-center">
            <div class="d-flex flex-column">
              <span
                class="text-caption font-weight-bold text-primary text-uppercase mb-1"
                style="letter-spacing: 0.5px;"
              >Documento</span>
              <div class="d-flex align-center gap-2">
                <VIcon
                  icon="ri-file-text-line"
                  size="18"
                  color="primary"
                />
                <span class="font-weight-bold text-grey-darken-4 text-subtitle-1">{{ quote?.document_number }}</span>
              </div>
            </div>
            <VChip
              size="small"
              color="primary"
              variant="elevated"
              elevation="1"
              class="font-weight-medium text-capitalize px-3"
            >
              Cotización
            </VChip>
          </VCardText>
        </VCard>
      </VCardText>

      <VDivider class="border-opacity-25" />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          color="secondary"
          variant="outlined"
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
          prepend-icon="ri-send-plane-fill"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="loading"
          :disabled="!quote?.client?.email"
          @click="emit('confirm')"
        >
          Enviar Correo
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
