<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  credit: {
    type: Object,
    default: null,
  },
  formatMoney: {
    type: Function,
    required: true,
  },
  formatDate: {
    type: Function,
    required: true,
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
    max-width="600"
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
          <VIcon icon="ri-history-line" />
        </div>
        <h3 class="custom-dialog-title">
          Historial de Cruces y Aplicaciones
        </h3>
        <p class="custom-dialog-subtitle">
          Ref: {{ credit?.reference_number || 'Crédito #' + credit?.id }}
        </p>
      </div>

      <VCardText class="pa-5">
        <div
          v-if="!credit?.usages || credit.usages.length === 0"
          class="text-center py-6"
        >
          <VIcon
            icon="ri-time-line"
            size="36"
            color="grey-lighten-1"
            class="mb-2"
          />
          <p class="text-body-2 text-medium-emphasis mb-0">
            Este saldo aún no ha sido aplicado en ninguna compra posterior.
          </p>
        </div>

        <VTable
          v-else
          class="usages-table border rounded-lg"
        >
          <thead class="bg-grey-lighten-4">
            <tr>
              <th class="text-left py-2 px-3 text-caption font-weight-bold">
                Factura de Compra
              </th>
              <th class="text-right py-2 px-3 text-caption font-weight-bold">
                Monto Aplicado
              </th>
              <th class="text-left py-2 px-3 text-caption font-weight-bold">
                Fecha
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="usage in credit.usages"
              :key="usage.id"
            >
              <td class="py-2 px-3 text-body-2 font-weight-medium">
                {{ usage.invoice?.invoice_number || 'Compra #' + (usage.invoice_id || 'N/A') }}
              </td>
              <td class="py-2 px-3 text-right font-weight-bold text-primary">
                {{ formatMoney(usage.amount_applied) }}
              </td>
              <td class="py-2 px-3 text-caption text-medium-emphasis">
                {{ formatDate(usage.created_at) }}
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCardText>

      <VCardActions class="pa-4 bg-surface d-flex justify-end align-center border-t border-light">
        <VBtn
          variant="outlined"
          color="secondary"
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
