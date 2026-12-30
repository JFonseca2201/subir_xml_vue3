<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  searchQuery: {
    type: String,
    default: '',
  },
  items: {
    type: Array,
    default: () => [],
  },
  totalPendingCount: {
    type: Number,
    default: 0,
  },
  totalFilteredCount: {
    type: Number,
    default: 0,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  loadingMore: {
    type: Boolean,
    default: false,
  },
  hasMore: {
    type: Boolean,
    default: false,
  },
  isItemInOrder: {
    type: Function,
    required: true,
  },
  getItemQtyInOrder: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'update:searchQuery', 'scroll', 'add-to-order', 'mark-acquired'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="950"
    scrollable
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card rounded-xl overflow-hidden">
      <div class="custom-dialog-header-primary pb-5">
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
        <h2 class="custom-dialog-title">
          Repuestos Sugeridos a Reponer
        </h2>
        <p class="custom-dialog-subtitle">
          Repuestos solicitados en órdenes de trabajo que necesitan reposición
        </p>
        <div class="d-flex justify-center mb-3">
          <VChip
            size="small"
            color="white"
            variant="tonal"
            class="font-weight-bold text-white border"
          >
            {{ totalPendingCount }} Repuestos Pendientes
          </VChip>
        </div>
        <div
          class="mx-auto px-2"
          style="max-width: 650px;"
        >
          <VTextField
            :model-value="searchQuery"
            placeholder="Buscar por repuesto, código SKU o distribuidor sugerido..."
            prepend-inner-icon="ri-search-line"
            variant="solo"
            density="comfortable"
            clearable
            hide-details
            bg-color="white"
            class="elevation-1 rounded-lg text-body-2 text-grey-darken-4"
            :loading="loading"
            @update:model-value="val => emit('update:searchQuery', val)"
          />
        </div>
      </div>

      <VCardText
        class="pa-4 bg-grey-lighten-4"
        style="max-height: 560px; overflow-y: auto;"
        @scroll="e => emit('scroll', e)"
      >
        <div class="border rounded-lg overflow-hidden bg-white">
          <VTable
            class="w-100"
            density="comfortable"
            hover
          >
            <thead class="bg-grey-lighten-5">
              <tr>
                <th class="text-left font-weight-bold text-grey-darken-3">
                  Repuesto
                </th>
                <th class="text-left font-weight-bold text-grey-darken-3">
                  Distribuidor Sugerido
                </th>
                <th
                  class="text-right font-weight-bold text-grey-darken-3"
                  style="width: 130px;"
                >
                  Costo Adq.
                </th>
                <th
                  class="text-center font-weight-bold text-grey-darken-3"
                  style="width: 140px;"
                >
                  Estado
                </th>
                <th
                  class="text-center font-weight-bold text-grey-darken-3"
                  style="width: 150px;"
                >
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in items"
                :key="item.id"
              >
                <td class="py-3">
                  <div class="font-weight-medium text-body-2 text-grey-darken-4">
                    {{ item.description }}
                  </div>
                  <div
                    v-if="item.sku"
                    class="text-caption text-medium-emphasis font-mono"
                  >
                    SKU: {{ item.sku }}
                  </div>
                </td>
                <td class="py-3">
                  <div class="font-weight-medium text-body-2 text-grey-darken-4">
                    {{ item.supplier?.name || 'Sin Proveedor' }}
                  </div>
                  <div
                    v-if="item.supplier?.ruc"
                    class="text-caption text-medium-emphasis"
                  >
                    RUC: {{ item.supplier.ruc }}
                  </div>
                </td>
                <td class="py-3 text-right font-weight-bold font-mono text-body-2">
                  ${{ parseFloat(item.purchase_price || 0).toFixed(2) }}
                </td>
                <td class="py-3 text-center">
                  <VChip
                    v-if="isItemInOrder(item)"
                    size="small"
                    color="success"
                    variant="tonal"
                    class="font-weight-bold"
                  >
                    <VIcon
                      icon="ri-check-line"
                      size="14"
                      class="mr-1"
                    />
                    En Pedido ({{ getItemQtyInOrder(item) }})
                  </VChip>
                  <VChip
                    v-else
                    size="small"
                    color="warning"
                    variant="tonal"
                  >
                    Pendiente
                  </VChip>
                </td>
                <td class="py-3 text-center">
                  <div class="d-flex justify-center align-center gap-2">
                    <VBtn
                      icon="ri-add-line"
                      :color="isItemInOrder(item) ? 'success' : 'primary'"
                      variant="tonal"
                      size="small"
                      :title="isItemInOrder(item) ? 'Sumar 1 unidad más al pedido' : 'Agregar producto al pedido'"
                      @click="emit('add-to-order', item)"
                    />
                    <VBtn
                      icon="ri-check-line"
                      variant="tonal"
                      color="secondary"
                      size="small"
                      title="Marcar como adquirido en bodega"
                      @click="emit('mark-acquired', item.id)"
                    />
                  </div>
                </td>
              </tr>

              <tr v-if="loadingMore">
                <td
                  colspan="5"
                  class="text-center py-3 bg-grey-lighten-5"
                >
                  <div class="d-flex align-center justify-center gap-2 text-caption text-primary font-weight-medium">
                    <VProgressCircular
                      indeterminate
                      size="18"
                      width="2"
                      color="primary"
                    />
                    <span>Cargando más repuestos sugeridos...</span>
                  </div>
                </td>
              </tr>

              <tr v-if="loading && items.length === 0">
                <td
                  colspan="5"
                  class="text-center py-8"
                >
                  <VProgressCircular
                    indeterminate
                    size="36"
                    color="primary"
                    class="mb-2"
                  /><br>
                  <span class="text-caption text-medium-emphasis">Cargando repuestos pendientes...</span>
                </td>
              </tr>

              <tr v-else-if="!loading && items.length === 0">
                <td
                  colspan="5"
                  class="text-center py-8 text-medium-emphasis"
                >
                  <VIcon
                    icon="ri-search-line"
                    size="40"
                    color="grey-lighten-1"
                    class="mb-2"
                  /><br>
                  {{ searchQuery ? 'No se encontraron repuestos con ese término de búsqueda.' : 'No hay repuestos pendientes de reposición.' }}
                </td>
              </tr>

              <tr v-else-if="!hasMore && items.length > 0">
                <td
                  colspan="5"
                  class="text-center py-2 text-caption text-medium-emphasis bg-grey-lighten-5"
                >
                  Has llegado al final de los repuestos sugeridos ({{ totalFilteredCount }})
                </td>
              </tr>
            </tbody>
          </VTable>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 bg-surface d-flex justify-space-between align-center">
        <div class="text-caption text-medium-emphasis">
          Mostrando {{ items.length }} de {{ totalFilteredCount }} repuestos sugeridos
        </div>
        <VBtn
          color="secondary"
          variant="outlined"
          prepend-icon="ri-close-line"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
