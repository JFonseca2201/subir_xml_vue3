<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  workOrder: {
    type: Object,
    default: null,
  },
  formatNumber: {
    type: Function,
    required: true,
  },
  getClientName: {
    type: Function,
    required: true,
  },
  getVehicleInfo: {
    type: Function,
    required: true,
  },
  getTotalAmount: {
    type: Function,
    required: true,
  },
  isInvoiced: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'go-to-sale', 'print-pdf'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="820"
    :fullscreen="$vuetify.display.smAndDown"
    persistent
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard
      v-if="workOrder"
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
          <VIcon icon="ri-file-list-3-line" />
        </div>
        <h3 class="custom-dialog-title">
          Detalles de Orden {{ formatNumber(workOrder.number, workOrder.id) }}
        </h3>
        <p class="custom-dialog-subtitle">
          Información técnica de servicios, repuestos y montos asignados
        </p>
      </div>

      <VCardText class="pa-6">
        <VRow
          dense
          class="mb-4"
        >
          <VCol
            cols="12"
            sm="6"
          >
            <div class="pa-3 rounded-xl border info-card-flat h-100">
              <div class="d-flex align-center gap-2 mb-1.5">
                <VIcon
                  icon="ri-user-3-line"
                  size="18"
                  color="primary"
                />
                <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Cliente</span>
              </div>
              <div class="text-body-1 font-weight-bold text-slate-900">
                {{ getClientName(workOrder.client) }}
              </div>
              <div
                v-if="workOrder.client?.n_document"
                class="text-caption text-medium-emphasis font-mono mt-0.5"
              >
                Doc: {{ workOrder.client.n_document }}
              </div>
            </div>
          </VCol>
          <VCol
            cols="12"
            sm="6"
          >
            <div class="pa-3 rounded-xl border info-card-flat h-100">
              <div class="d-flex align-center justify-space-between mb-1.5">
                <div class="d-flex align-center gap-2">
                  <VIcon
                    icon="ri-car-line"
                    size="18"
                    color="primary"
                  />
                  <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Vehículo</span>
                </div>
                <span
                  v-if="workOrder.vehicle?.license_plate"
                  class="license-plate-badge"
                >
                  {{ workOrder.vehicle.license_plate.toUpperCase() }}
                </span>
              </div>
              <div class="text-body-1 font-weight-bold text-slate-900">
                {{ getVehicleInfo(workOrder.vehicle) }}
              </div>
              <div class="d-flex align-center gap-3 text-caption text-medium-emphasis mt-1">
                <span>KM: <strong class="font-mono text-high-emphasis">{{ workOrder.mileage || 'N/A' }}</strong></span>
                <span>•</span>
                <span>Combustible: <strong class="text-high-emphasis">{{ workOrder.fuel_level || 'N/A' }}</strong></span>
              </div>
            </div>
          </VCol>
        </VRow>

        <div class="d-flex align-center justify-space-between mb-2">
          <span class="text-subtitle-2 font-weight-bold text-slate-900 d-flex align-center gap-1.5">
            <VIcon
              icon="ri-tools-line"
              size="18"
              color="primary"
            />
            Servicios y Repuestos Asignados
          </span>
          <VChip
            size="small"
            variant="tonal"
            color="primary"
            class="font-weight-bold"
          >
            {{ (workOrder.items || []).length }} ítem(s)
          </VChip>
        </div>

        <div class="rounded-xl border overflow-hidden mb-4">
          <VTable density="comfortable">
            <thead>
              <tr class="bg-grey-lighten-5">
                <th class="text-left py-3 font-weight-bold text-uppercase text-caption">
                  Descripción
                </th>
                <th
                  class="text-center py-3 font-weight-bold text-uppercase text-caption"
                  style="width: 90px;"
                >
                  Cant.
                </th>
                <th
                  class="text-right py-3 font-weight-bold text-uppercase text-caption"
                  style="width: 120px;"
                >
                  P. Unit
                </th>
                <th
                  class="text-right py-3 font-weight-bold text-uppercase text-caption"
                  style="width: 120px;"
                >
                  Subtotal
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(item, idx) in (workOrder.items || [])"
                :key="idx"
                class="border-b"
              >
                <td class="py-2.5 font-weight-medium text-body-2 text-slate-900">
                  {{ item.description || item.product?.title || '-' }}
                </td>
                <td class="py-2.5 text-center font-mono text-body-2">
                  {{ item.quantity || 1 }}
                </td>
                <td class="py-2.5 text-right font-mono text-body-2 text-medium-emphasis">
                  ${{ parseFloat(item.unit_price || item.price_unit || item.price || 0).toFixed(2) }}
                </td>
                <td class="py-2.5 text-right font-mono font-weight-bold text-body-2 text-slate-900">
                  ${{ parseFloat(item.subtotal || ((item.quantity || 1) * (item.unit_price || 0))).toFixed(2) }}
                </td>
              </tr>
              <tr v-if="!workOrder.items || !workOrder.items.length">
                <td
                  colspan="4"
                  class="text-center py-6 text-medium-emphasis"
                >
                  <VIcon
                    icon="ri-inbox-line"
                    size="24"
                    class="d-block mx-auto mb-1 text-disabled"
                  />
                  No hay ítems registrados en la orden
                </td>
              </tr>
            </tbody>
          </VTable>
        </div>

        <div class="pa-4 rounded-xl border d-flex justify-space-between align-center bg-surface">
          <div class="d-flex align-center gap-2.5">
            <VAvatar
              size="38"
              color="primary"
              variant="tonal"
              class="rounded-lg"
            >
              <VIcon
                icon="ri-money-dollar-circle-line"
                size="22"
                color="primary"
              />
            </VAvatar>
            <div>
              <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">
                Total de la Orden
              </div>
              <div class="text-caption text-medium-emphasis">
                Monto acumulado de servicios y repuestos
              </div>
            </div>
          </div>
          <span class="text-h5 font-weight-black font-mono text-primary">
            ${{ getTotalAmount(workOrder).toFixed(2) }}
          </span>
        </div>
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
        <VBtn
          v-if="['ready', 'delivered'].includes(workOrder?.status) && !isInvoiced"
          color="success"
          variant="elevated"
          prepend-icon="ri-shopping-cart-2-line"
          class="rounded-lg px-6 font-weight-bold elevation-2"
          height="40"
          @click="emit('go-to-sale', workOrder.id)"
        >
          Facturar / Vender
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-printer-line"
          class="rounded-lg px-6 font-weight-bold elevation-2"
          height="40"
          @click="emit('print-pdf', workOrder.id)"
        >
          Imprimir PDF
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
