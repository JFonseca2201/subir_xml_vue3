<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  pedido: {
    type: Object,
    default: null,
  },
  statusOptions: {
    type: Array,
    default: () => [],
  },
  getStatusClass: {
    type: Function,
    required: true,
  },
  getStatusInfo: {
    type: Function,
    required: true,
  },
  formatDate: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'update-status', 'generate-pdf', 'print'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="800"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard
      v-if="pedido"
      class="custom-dialog-card"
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
          <VIcon icon="ri-truck-line" />
        </div>
        <h3 class="custom-dialog-title">
          Detalle de Pedido #{{ String(pedido.id).padStart(5, '0') }}
        </h3>
        <p class="custom-dialog-subtitle mb-2">
          Información del distribuidor y repuestos solicitados
        </p>

        <VMenu close-on-content-click>
          <template #activator="{ props }">
            <div
              v-bind="props"
              class="status-pill-clean cursor-pointer shadow-sm"
              :class="getStatusClass(pedido.estado)"
            >
              <span class="status-dot" />
              <span>{{ getStatusInfo(pedido.estado).text }}</span>
              <VIcon
                icon="ri-arrow-down-s-line"
                size="14"
                class="ms-0.5 opacity-70"
              />
            </div>
          </template>
          <VList
            density="compact"
            class="py-1 rounded-lg elevation-4 border"
          >
            <VListItem
              v-for="status in statusOptions.filter(s => s.value !== 'all')"
              :key="status.value"
              @click="emit('update-status', pedido, status.value)"
            >
              <template #prepend>
                <VIcon
                  :icon="status.icon"
                  :color="status.color"
                  class="mr-2"
                  size="18"
                />
              </template>
              <VListItemTitle class="font-weight-medium text-body-2">
                {{ status.label }}
              </VListItemTitle>
            </VListItem>
          </VList>
        </VMenu>
      </div>

      <VCardText class="pa-6">
        <VRow class="mb-4">
          <VCol
            cols="12"
            sm="6"
          >
            <div class="text-caption text-medium-emphasis">
              Distribuidor / Proveedor:
            </div>
            <div class="text-body-1 font-weight-bold">
              {{ pedido.distribuidor?.name || 'DESCONOCIDO' }}
            </div>
            <div
              v-if="pedido.distribuidor?.ruc"
              class="text-body-2 mt-1"
            >
              RUC: {{ pedido.distribuidor.ruc }}
            </div>
            <div
              v-if="pedido.distribuidor?.address"
              class="text-body-2"
            >
              Dirección: {{ pedido.distribuidor.address }}
            </div>
          </VCol>
          <VCol
            cols="12"
            sm="6"
          >
            <div class="text-caption text-medium-emphasis">
              Generado por:
            </div>
            <div class="text-body-1 font-weight-bold">
              {{ pedido.usuario?.name || 'S/N' }}
            </div>
            <div class="text-caption text-medium-emphasis mt-2">
              Fecha y Hora:
            </div>
            <div class="text-body-2">
              {{ formatDate(pedido.created_at) }}
            </div>
          </VCol>
        </VRow>

        <VDivider class="mb-4" />

        <div class="text-h6 font-weight-bold mb-3">
          Ítems Solicitados
        </div>

        <div class="pedido-items-table-wrap d-none d-md-block">
          <VTable class="pedido-items-table w-100">
            <thead class="bg-grey-lighten-5">
              <tr>
                <th
                  class="font-weight-bold text-left text-grey-darken-3"
                  style="font-size: 0.72rem; letter-spacing: 0.6px;"
                >
                  PRODUCTO
                </th>
                <th
                  class="font-weight-bold text-center text-grey-darken-3"
                  style="width: 100px; font-size: 0.72rem; letter-spacing: 0.6px;"
                >
                  CANTIDAD
                </th>
                <th
                  class="font-weight-bold text-right text-grey-darken-3"
                  style="width: 160px; font-size: 0.72rem; letter-spacing: 0.6px;"
                >
                  PRECIO COMPRA EST.
                </th>
                <th
                  class="font-weight-bold text-right text-grey-darken-3"
                  style="width: 130px; font-size: 0.72rem; letter-spacing: 0.6px;"
                >
                  SUBTOTAL
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in pedido.detalles"
                :key="item.id"
              >
                <td>
                  <div class="font-weight-medium text-grey-darken-4 text-wrap">
                    {{ item.description }}
                  </div>
                  <div
                    v-if="item.producto?.sku"
                    class="text-caption text-medium-emphasis mt-0.5"
                  >
                    SKU: {{ item.producto.sku }}
                  </div>
                  <div
                    v-if="!item.producto_id"
                    class="status-pill-clean status-partial mt-1 d-inline-flex"
                  >
                    <span class="status-dot" />
                    <span>Ingreso Manual</span>
                  </div>
                </td>
                <td class="text-center font-weight-bold">
                  {{ item.cantidad }}
                </td>
                <td class="text-right">
                  {{ formatCurrency(item.precio_compra_estimado) }}
                </td>
                <td class="text-right font-weight-bold text-primary">
                  {{ formatCurrency(item.cantidad * item.precio_compra_estimado) }}
                </td>
              </tr>
            </tbody>
          </VTable>
        </div>

        <div class="d-md-none d-flex flex-column gap-3">
          <VCard
            v-for="item in pedido.detalles"
            :key="item.id"
            class="border rounded-xl pa-3 bg-white elevation-0"
          >
            <div class="d-flex justify-space-between align-start mb-2">
              <div class="flex-grow-1 me-2">
                <div class="font-weight-medium text-grey-darken-4 text-body-2">
                  {{ item.description }}
                </div>
                <div
                  v-if="item.producto?.sku"
                  class="text-caption text-medium-emphasis mt-0.5"
                >
                  SKU: {{ item.producto.sku }}
                </div>
              </div>
              <div
                v-if="!item.producto_id"
                class="status-pill-clean status-partial shrink-0"
              >
                <span class="status-dot" />
                <span>Manual</span>
              </div>
            </div>

            <VDivider class="my-2" />

            <div class="d-flex justify-space-between align-center text-caption">
              <div>
                <span class="text-medium-emphasis">Cant: </span>
                <span class="font-weight-bold text-high-emphasis">{{ item.cantidad }}</span>
              </div>
              <div>
                <span class="text-medium-emphasis">P. Unit: </span>
                <span class="font-weight-medium">{{ formatCurrency(item.precio_compra_estimado) }}</span>
              </div>
              <div class="text-right">
                <span class="text-medium-emphasis">Subtotal: </span>
                <span class="font-weight-bold text-primary">{{ formatCurrency(item.cantidad * item.precio_compra_estimado) }}</span>
              </div>
            </div>
          </VCard>
        </div>

        <div class="d-flex justify-end pt-5">
          <div class="text-right">
            <span class="text-subtitle-1 text-medium-emphasis mr-4">Total Estimado del Pedido:</span>
            <span class="text-h5 font-weight-black text-primary">{{ formatCurrency(pedido.total) }}</span>
          </div>
        </div>
      </VCardText>

      <VCardActions
        class="pa-4 border-top-light d-flex justify-end align-center gap-3 bg-surface flex-wrap"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          color="success"
          variant="elevated"
          prepend-icon="ri-file-pdf-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('generate-pdf', pedido)"
        >
          Generar PDF
        </VBtn>
        <VBtn
          color="info"
          variant="tonal"
          prepend-icon="ri-printer-line"
          class="rounded-lg px-4 font-weight-medium"
          height="40"
          @click="emit('print', pedido.id)"
        >
          Imprimir
        </VBtn>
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
