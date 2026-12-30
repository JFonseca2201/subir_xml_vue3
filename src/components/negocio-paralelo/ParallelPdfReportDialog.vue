<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  pdfRange: {
    type: String,
    default: 'today',
  },
  pdfStartDate: {
    type: String,
    default: '',
  },
  pdfEndDate: {
    type: String,
    default: '',
  },
  pdfAccount: {
    type: String,
    default: 'ALL',
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:pdfRange',
  'update:pdfStartDate',
  'update:pdfEndDate',
  'update:pdfAccount',
  'generate',
])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="450"
    scrollable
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
          <VIcon icon="ri-file-pdf-line" />
        </div>
        <h3 class="custom-dialog-title">
          Reporte PDF
        </h3>
        <p class="custom-dialog-subtitle">
          Exporta el reporte detallado de operaciones
        </p>
      </div>

      <VCardText
        class="pa-5"
        style="max-height: 60vh;"
      >
        <VRow dense>
          <VCol
            cols="12"
            class="pb-3"
          >
            <VSelect
              :model-value="pdfRange"
              :items="[
                { title: 'Día de Hoy', value: 'today' },
                { title: 'Esta Semana', value: 'week' },
                { title: 'Este Mes', value: 'month' },
                { title: 'Rango Personalizado', value: 'custom' },
              ]"
              label="Período de Reporte *"
              variant="outlined"
              @update:model-value="val => emit('update:pdfRange', val)"
            />
          </VCol>

          <VCol
            v-if="pdfRange === 'custom'"
            cols="6"
            class="pb-3"
          >
            <VTextField
              :model-value="pdfStartDate"
              label="Fecha Inicio *"
              type="date"
              variant="outlined"
              @update:model-value="val => emit('update:pdfStartDate', val)"
            />
          </VCol>

          <VCol
            v-if="pdfRange === 'custom'"
            cols="6"
            class="pb-3"
          >
            <VTextField
              :model-value="pdfEndDate"
              label="Fecha Fin *"
              type="date"
              variant="outlined"
              @update:model-value="val => emit('update:pdfEndDate', val)"
            />
          </VCol>

          <VCol
            cols="12"
            class="pb-3"
          >
            <VSelect
              :model-value="pdfAccount"
              :items="[
                { title: 'Todas las Cuentas', value: 'ALL' },
                { title: 'Efectivo', value: 'EFECTIVO' },
                { title: 'Transferencia', value: 'TRANSFERENCIA' },
              ]"
              label="Filtrar por Cuenta"
              variant="outlined"
              @update:model-value="val => emit('update:pdfAccount', val)"
            />
          </VCol>
        </VRow>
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
          color="primary"
          variant="elevated"
          prepend-icon="ri-download-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('generate')"
        >
          Generar Reporte
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
