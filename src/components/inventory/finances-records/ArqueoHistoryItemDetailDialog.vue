<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  item: {
    type: Object,
    default: null,
  },
  billsList: {
    type: Array,
    default: () => [],
  },
  coinsList: {
    type: Array,
    default: () => [],
  },
  formatDateDMY: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'load-date'])

const close = () => {
  emit('update:modelValue', false)
}

const loadDate = countDate => {
  close()
  emit('load-date', countDate)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="650"
    :fullscreen="$vuetify.display.smAndDown"
    scrollable
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard
      v-if="item"
      class="custom-dialog-card elevation-12"
    >
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-money-dollar-circle-line" />
        </div>
        <h3 class="custom-dialog-title">
          Detalle de Efectivo & Observaciones
        </h3>
        <p class="custom-dialog-subtitle font-mono">
          Fecha de Corte: {{ formatDateDMY(item.count_date) }}
        </p>
      </div>

      <VDivider />

      <VCardText class="pa-5">
        <div class="d-flex justify-space-between align-center flex-wrap gap-2 mb-4 pa-3 bg-slate-50 rounded-lg border">
          <div>
            <span class="text-caption text-slate-500 d-block">Responsable:</span>
            <span class="font-weight-bold text-slate-900 text-body-2">{{ item.user?.name || 'Sistema' }}</span>
          </div>
          <div>
            <span class="text-caption text-slate-500 d-block">Estado:</span>
            <VChip
              :color="item.is_sealed ? 'error' : 'success'"
              variant="tonal"
              size="small"
              class="font-weight-bold"
            >
              {{ item.is_sealed ? 'Sellado' : 'Registrado' }}
            </VChip>
          </div>
          <div>
            <span class="text-caption text-slate-500 d-block text-right">Total Efectivo:</span>
            <span class="font-mono font-weight-black text-h6 text-success text-right d-block">
              {{ formatCurrency(item.cash_total) }}
            </span>
          </div>
        </div>

        <VRow class="mb-3">
          <VCol
            cols="12"
            sm="6"
          >
            <div class="d-flex align-center gap-2 mb-2 pb-1 border-b">
              <VIcon
                icon="ri-money-dollar-box-line"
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
                  :key="`detail-bill-${denom}`"
                >
                  <td class="py-1.5">
                    <div class="bill-badge">
                      <VIcon
                        icon="ri-bill-line"
                        size="13"
                        class="me-1 opacity-70"
                      />
                      <span>${{ denom }}</span>
                    </div>
                  </td>
                  <td class="py-1.5 text-center font-weight-bold font-mono text-slate-800">
                    {{ item.cash_details?.bills?.[denom] || 0 }}
                  </td>
                  <td class="py-1.5 text-right font-weight-bold font-mono text-slate-900">
                    {{ formatCurrency(denom * (item.cash_details?.bills?.[denom] || 0)) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </VCol>

          <VCol
            cols="12"
            sm="6"
          >
            <div class="d-flex align-center gap-2 mb-2 pb-1 border-b">
              <VIcon
                icon="ri-coins-line"
                color="warning"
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
                  :key="`detail-coin-${denom}`"
                >
                  <td class="py-1.5">
                    <div class="coin-badge">
                      <VIcon
                        icon="ri-copper-coin-line"
                        size="13"
                        class="me-1 opacity-70"
                      />
                      <span>${{ denom }}</span>
                    </div>
                  </td>
                  <td class="py-1.5 text-center font-weight-bold font-mono text-slate-800">
                    {{ item.cash_details?.coins?.[denom] || 0 }}
                  </td>
                  <td class="py-1.5 text-right font-weight-bold font-mono text-slate-900">
                    {{ formatCurrency(parseFloat(denom) * (item.cash_details?.coins?.[denom] || 0)) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </VCol>
        </VRow>

        <div class="pa-3 rounded-lg border observations-box">
          <div class="d-flex align-center gap-2 mb-1">
            <VIcon
              icon="ri-message-3-line"
              size="16"
              color="primary"
            />
            <span class="text-caption font-weight-bold text-slate-700 text-uppercase">Observaciones del Cuadre:</span>
          </div>
          <p class="text-body-2 text-slate-800 mb-0 font-weight-medium">
            {{ item.observations || 'Sin observaciones registradas para este día.' }}
          </p>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-space-between align-center bg-surface flex-wrap gap-2">
        <VBtn
          color="primary"
          variant="elevated"
          class="rounded-lg font-weight-bold px-5"
          height="40"
          prepend-icon="ri-arrow-right-line"
          @click="loadDate(item.count_date)"
        >
          Cargar este Arqueo en Pantalla
        </VBtn>
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium"
          height="40"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
