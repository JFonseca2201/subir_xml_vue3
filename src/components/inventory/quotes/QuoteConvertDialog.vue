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
  documentType: {
    type: String,
    default: 'invoice',
  },
  docTypeOptions: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  getClientName: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'update:documentType', 'confirm'])

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="600"
    persistent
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
          <VIcon icon="ri-exchange-dollar-line" />
        </div>
        <h3 class="custom-dialog-title">
          Facturar / Convertir
        </h3>
        <p class="custom-dialog-subtitle">
          Crea una nota de venta o factura de esta cotización
        </p>
      </div>

      <VCardText class="pa-6">
        <div
          class="rounded-lg pa-4 mb-5 d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center gap-2"
          style="background-color: #f0f1ff; border: 1px solid #666cff2b;"
        >
          <div>
            <div
              class="text-caption text-uppercase font-weight-bold mb-1"
              style="color: #666cff;"
            >
              Cotización a Facturar
            </div>
            <div class="text-h6 font-weight-bold text-grey-darken-4">
              {{ quote?.document_number }}
            </div>
            <div class="text-body-2 text-medium-emphasis">
              {{ getClientName(quote?.client) }}
            </div>
          </div>
          <div class="text-sm-right mt-2 mt-sm-0">
            <div
              class="text-caption text-uppercase font-weight-bold mb-1"
              style="color: #666cff;"
            >
              Monto Total
            </div>
            <div
              class="text-h5 font-weight-bold"
              style="color: #666cff;"
            >
              {{ formatCurrency(quote?.total) }}
            </div>
          </div>
        </div>

        <VRow>
          <VCol cols="12">
            <VSelect
              :model-value="documentType"
              :items="docTypeOptions"
              item-title="title"
              item-value="value"
              label="Seleccionar destino *"
              variant="outlined"
              density="comfortable"
              color="primary"
              prepend-inner-icon="ri-file-list-3-line"
              @update:model-value="val => emit('update:documentType', val)"
            />
          </VCol>

          <VCol cols="12">
            <VAlert
              type="info"
              variant="tonal"
              density="comfortable"
              class="rounded-lg"
            >
              <div class="font-weight-medium">
                {{ documentType === 'work_order'
                  ? 'Se abrirá la interfaz de creación de Orden de Trabajo.'
                  : 'Se abrirá la interfaz de Facturación con todos los datos.' }}
              </div>
            </VAlert>
          </VCol>
        </VRow>
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          color="secondary"
          variant="outlined"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-arrow-right-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('confirm')"
        >
          {{ documentType === 'work_order' ? 'Continuar a Crear OT' : 'Continuar a Facturar Venta' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
