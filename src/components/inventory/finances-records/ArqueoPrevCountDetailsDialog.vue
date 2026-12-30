<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  initialBalances: {
    type: Object,
    default: () => ({}),
  },
  billsList: {
    type: Array,
    default: () => [],
  },
  coinsList: {
    type: Array,
    default: () => [],
  },
  getPrevBillQty: {
    type: Function,
    required: true,
  },
  getPrevCoinQty: {
    type: Function,
    required: true,
  },
  toCents: {
    type: Function,
    required: true,
  },
  fromCents: {
    type: Function,
    required: true,
  },
  formatCurrency: {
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
    scrollable
    max-width="600"
    :fullscreen="$vuetify.display.smAndDown"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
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
          Desglose de Efectivo del Día Anterior
        </h3>
        <p class="custom-dialog-subtitle">
          Fecha del cierre: {{ initialBalances.origin_date || 'N/A' }}
        </p>
      </div>

      <VCardText
        v-if="initialBalances.cash_details"
        class="pa-6"
      >
        <VRow>
          <VCol
            cols="12"
            sm="6"
            class="border-right-divider pr-sm-4"
          >
            <div class="d-flex align-center gap-2 mb-3 pb-2 border-b">
              <VIcon
                icon="ri-bill-line"
                color="primary"
                size="18"
              />
              <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Billetes</span>
            </div>
            <table class="w-100 table-cash text-uppercase">
              <thead>
                <tr>
                  <th class="text-left py-1 text-slate-500 text-caption font-weight-bold">
                    Denom.
                  </th>
                  <th class="text-center py-1 text-slate-500 text-caption font-weight-bold">
                    Cant.
                  </th>
                  <th class="text-right py-1 text-slate-500 text-caption font-weight-bold">
                    Subtotal
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="denom in billsList"
                  :key="`prev-bill-${denom}`"
                >
                  <td class="py-2">
                    <div class="bill-badge">
                      <VIcon
                        icon="ri-bill-line"
                        size="13"
                        class="me-1 opacity-70"
                      />
                      <span>${{ denom }}</span>
                    </div>
                  </td>
                  <td class="py-2 text-center font-weight-bold font-mono text-slate-800">
                    {{ getPrevBillQty(denom) }}
                  </td>
                  <td class="py-2 text-right font-weight-bold font-mono text-slate-900">
                    {{ formatCurrency(denom * getPrevBillQty(denom)) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </VCol>

          <VCol
            cols="12"
            sm="6"
            class="pl-sm-4"
          >
            <div class="d-flex align-center gap-2 mb-3 pb-2 border-b">
              <VIcon
                icon="ri-coins-line"
                color="secondary"
                size="18"
              />
              <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Monedas</span>
            </div>
            <table class="w-100 table-cash text-uppercase">
              <thead>
                <tr>
                  <th class="text-left py-1 text-slate-500 text-caption font-weight-bold">
                    Denom.
                  </th>
                  <th class="text-center py-1 text-slate-500 text-caption font-weight-bold">
                    Cant.
                  </th>
                  <th class="text-right py-1 text-slate-500 text-caption font-weight-bold">
                    Subtotal
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="denom in coinsList"
                  :key="`prev-coin-${denom}`"
                >
                  <td class="py-2">
                    <div class="coin-badge">
                      <VIcon
                        icon="ri-copper-coin-line"
                        size="13"
                        class="me-1 opacity-70"
                      />
                      <span>${{ denom }}</span>
                    </div>
                  </td>
                  <td class="py-2 text-center font-weight-bold font-mono text-slate-800">
                    {{ getPrevCoinQty(denom) }}
                  </td>
                  <td class="py-2 text-right font-weight-bold font-mono text-slate-900">
                    {{ formatCurrency(fromCents(toCents(denom) * getPrevCoinQty(denom))) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </VCol>
        </VRow>

        <VDivider class="my-4" />

        <div class="d-flex justify-space-between align-center px-2 py-1">
          <span class="font-weight-bold text-subtitle-1 text-slate-900">Total Efectivo Día Anterior:</span>
          <span class="text-h6 font-weight-black text-success font-mono">{{ formatCurrency(initialBalances.cash) }}</span>
        </div>
      </VCardText>

      <VCardText
        v-else
        class="pa-8 text-center"
      >
        <VIcon
          size="48"
          color="warning"
          class="mb-2"
        >
          ri-information-line
        </VIcon>
        <p class="text-body-1 text-medium-emphasis mb-0">
          No se encontraron detalles de billetes y monedas registrados para el día anterior ({{ initialBalances.origin_date || 'N/A' }}).
        </p>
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
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
