<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  summaryDate: {
    type: String,
    default: '',
  },
  totalIncome: {
    type: Number,
    default: 0,
  },
  totalExpense: {
    type: Number,
    default: 0,
  },
  netBalance: {
    type: Number,
    default: 0,
  },
  cash: {
    type: Number,
    default: 0,
  },
  transfer: {
    type: Number,
    default: 0,
  },
  incomesGrouped: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:modelValue', 'update:summaryDate'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="600"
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
          <VIcon icon="ri-calendar-check-line" />
        </div>
        <h3 class="custom-dialog-title">
          Resumen Consolidado del Día
        </h3>
        <p class="custom-dialog-subtitle">
          Desglose de balance y movimientos financieros del día
        </p>
      </div>

      <VCardText
        class="pa-5"
        style="max-height: 65vh;"
      >
        <VRow class="mb-4">
          <VCol cols="12">
            <VTextField
              :model-value="summaryDate"
              label="Consultar Fecha"
              type="date"
              variant="outlined"
              hide-details
              @update:model-value="val => emit('update:summaryDate', val)"
            />
          </VCol>
        </VRow>

        <VRow
          dense
          class="mb-4 text-center"
        >
          <VCol
            cols="12"
            sm="4"
          >
            <div class="text-caption text-medium-emphasis">
              Ingresos Totales
            </div>
            <div class="text-h6 text-success font-weight-bold">
              +${{ totalIncome.toFixed(2) }}
            </div>
          </VCol>
          <VCol
            cols="12"
            sm="4"
          >
            <div class="text-caption text-medium-emphasis">
              Egresos Totales
            </div>
            <div class="text-h6 text-error font-weight-bold">
              -${{ totalExpense.toFixed(2) }}
            </div>
          </VCol>
          <VCol
            cols="12"
            sm="4"
          >
            <div class="text-caption text-medium-emphasis">
              Balance Neto
            </div>
            <div
              class="text-h6 font-weight-bold"
              :class="[netBalance >= 0 ? 'text-success' : 'text-error']"
            >
              {{ netBalance >= 0 ? '' : '-' }}${{ Math.abs(netBalance).toFixed(2) }}
            </div>
          </VCol>
        </VRow>

        <VRow
          dense
          class="mb-4 bg-background rounded-lg pa-3"
          style="background-color: rgba(var(--v-theme-on-surface), 0.04);"
        >
          <VCol
            cols="6"
            class="text-center border-e"
          >
            <VIcon
              icon="ri-money-dollar-circle-line"
              color="success"
              class="mb-1"
            />
            <div class="text-caption">
              Efectivo
            </div>
            <div class="text-subtitle-2 font-weight-bold">
              ${{ cash.toFixed(2) }}
            </div>
          </VCol>
          <VCol
            cols="6"
            class="text-center"
          >
            <VIcon
              icon="ri-bank-card-line"
              color="primary"
              class="mb-1"
            />
            <div class="text-caption">
              Transferencias
            </div>
            <div class="text-subtitle-2 font-weight-bold">
              ${{ transfer.toFixed(2) }}
            </div>
          </VCol>
        </VRow>

        <div class="text-subtitle-1 font-weight-bold mb-2">
          Desglose de Ventas
        </div>
        <VTable
          density="compact"
          class="border rounded-lg"
          style="background: transparent;"
        >
          <thead>
            <tr>
              <th class="text-left font-weight-bold">
                Producto
              </th>
              <th class="text-center font-weight-bold">
                Cant.
              </th>
              <th class="text-right font-weight-bold">
                Subtotal
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="incomesGrouped.length === 0">
              <td
                colspan="3"
                class="text-center py-4 text-disabled"
              >
                No hay ventas registradas
              </td>
            </tr>
            <tr
              v-for="(item, index) in incomesGrouped"
              :key="index"
            >
              <td>
                <div class="font-weight-medium">
                  {{ item.description }}
                </div>
                <div
                  v-if="item.unit_cost"
                  class="text-caption text-disabled"
                >
                  x ${{ item.unit_cost.toFixed(2) }}
                </div>
              </td>
              <td class="text-center">
                {{ item.total_quantity }}
              </td>
              <td class="text-right text-success font-weight-bold">
                ${{ item.total_amount.toFixed(2) }}
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCardText>

      <VDivider />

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
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
