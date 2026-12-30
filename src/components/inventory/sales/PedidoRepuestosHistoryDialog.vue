<script setup>
import StandardSkeleton from '@/components/common/StandardSkeleton.vue'

defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  searchRepuesto: {
    type: String,
    default: '',
  },
  filterCategory: {
    type: String,
    default: 'Todas',
  },
  filterRangeDate: {
    type: [String, Array, null],
    default: '',
  },
  categoriesList: {
    type: Array,
    default: () => [],
  },
  items: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  loadingRepuestos: {
    type: Boolean,
    default: false,
  },
  formatShortDate: {
    type: Function,
    required: true,
  },
  getCategoryPillClass: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:searchRepuesto',
  'update:filterCategory',
  'update:filterRangeDate',
  'reset-filters',
  'refresh',
])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="1200px"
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
          <VIcon icon="ri-history-line" />
        </div>
        <h3 class="custom-dialog-title">
          Historial de Repuestos & Mantenimiento
        </h3>
        <p class="custom-dialog-subtitle">
          Registro histórico de ítems procesados
        </p>
      </div>

      <VCardText class="pa-3 pa-sm-6 bg-grey-lighten-5">
        <div class="d-flex flex-wrap align-center gap-3 mb-4 mb-sm-5 bg-white pa-3 pa-sm-4 rounded-lg border">
          <VTextField
            :model-value="searchRepuesto"
            label="Buscar por repuesto, placa, marca..."
            placeholder="Ej. Aceite, GSM-1234..."
            prepend-inner-icon="ri-search-line"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            class="w-100 flex-grow-1"
            style="min-width: 200px;"
            color="primary"
            :loading="loading"
            @update:model-value="val => emit('update:searchRepuesto', val)"
          />

          <VSelect
            :model-value="filterCategory"
            :items="categoriesList"
            label="Categoría"
            variant="outlined"
            density="compact"
            hide-details
            class="w-100 w-sm-auto flex-grow-1"
            style="min-width: 140px;"
            color="primary"
            @update:model-value="val => emit('update:filterCategory', val)"
          />

          <AppDateTimePicker
            :model-value="filterRangeDate"
            label="Rango de Fechas"
            placeholder="Seleccionar rango"
            :config="{ mode: 'range' }"
            variant="outlined"
            density="compact"
            hide-details
            class="w-100 w-sm-auto flex-grow-1"
            style="min-width: 200px;"
            color="primary"
            @update:model-value="val => emit('update:filterRangeDate', val)"
          />

          <div class="d-flex gap-2 ms-auto w-100 w-sm-auto justify-end">
            <VBtn
              color="secondary"
              variant="outlined"
              prepend-icon="ri-filter-off-line"
              size="comfortable"
              class="flex-grow-1 flex-sm-grow-0"
              @click="emit('reset-filters')"
            >
              Limpiar
            </VBtn>
            <VBtn
              color="primary"
              variant="tonal"
              prepend-icon="ri-refresh-line"
              :loading="loadingRepuestos"
              size="comfortable"
              class="flex-grow-1 flex-sm-grow-0"
              @click="emit('refresh')"
            >
              Actualizar
            </VBtn>
          </div>
        </div>

        <StandardSkeleton
          v-if="loadingRepuestos"
          :rows="6"
          :columns="6"
        />

        <div
          v-else-if="items.length > 0"
          class="d-none d-md-block rounded-lg border bg-white overflow-hidden elevation-0"
        >
          <VTable
            hover
            class="pedidos-table"
          >
            <thead class="bg-grey-lighten-4">
              <tr>
                <th class="text-left font-weight-bold text-grey-darken-3">
                  FECHA
                </th>
                <th class="text-left font-weight-bold text-grey-darken-3">
                  COMPROBANTE
                </th>
                <th class="text-left font-weight-bold text-grey-darken-3">
                  CATEGORÍA
                </th>
                <th class="text-center font-weight-bold text-grey-darken-3">
                  CANT.
                </th>
                <th class="text-left font-weight-bold text-grey-darken-3">
                  REPUESTO
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in items"
                :key="item.id"
                class="align-middle"
              >
                <td class="text-no-wrap text-caption text-grey-darken-3">
                  {{ formatShortDate(item.fecha) }}
                </td>
                <td class="text-no-wrap text-caption text-grey-darken-3">
                  {{ item.comprobante }}
                </td>
                <td>
                  <div
                    class="status-pill-clean"
                    :class="getCategoryPillClass(item.categoria)"
                  >
                    <span class="status-dot" />
                    <span>{{ item.categoria }}</span>
                  </div>
                </td>
                <td class="text-center font-weight-bold">
                  {{ item.cantidad }}
                </td>
                <td>
                  <div class="text-wrap font-weight-medium max-w-200">
                    {{ item.repuesto }}
                  </div>
                  <div
                    v-if="item.sku"
                    class="text-caption text-medium-emphasis mt-0"
                  >
                    SKU: {{ item.sku }}
                  </div>
                </td>
              </tr>
            </tbody>
          </VTable>
        </div>

        <div
          v-if="!loadingRepuestos && items.length > 0"
          class="d-md-none d-flex flex-column gap-3"
        >
          <VCard
            v-for="item in items"
            :key="item.id"
            class="border rounded-xl pa-3 bg-white elevation-0"
          >
            <div class="d-flex justify-space-between align-start mb-2">
              <div class="flex-grow-1 me-2">
                <div class="font-weight-bold text-slate-900 text-body-2">
                  {{ item.repuesto }}
                </div>
                <div
                  v-if="item.sku"
                  class="text-caption text-medium-emphasis"
                >
                  SKU: {{ item.sku }}
                </div>
              </div>
              <div
                class="status-pill-clean shrink-0"
                :class="getCategoryPillClass(item.categoria)"
              >
                <span class="status-dot" />
                <span>{{ item.categoria }}</span>
              </div>
            </div>

            <VDivider class="my-2" />

            <div class="d-flex justify-space-between align-center text-caption text-medium-emphasis">
              <div class="d-flex align-center gap-1">
                <VIcon
                  icon="ri-calendar-line"
                  size="14"
                />
                <span>{{ formatShortDate(item.fecha) }}</span>
              </div>
              <div class="d-flex align-center gap-1">
                <VIcon
                  icon="ri-file-text-line"
                  size="14"
                />
                <span class="font-weight-medium">{{ item.comprobante }}</span>
              </div>
              <div class="d-flex align-center gap-1 font-weight-bold text-high-emphasis">
                <span>Cant:</span>
                <span class="font-mono font-weight-bold text-body-2 text-primary">{{ item.cantidad }}</span>
              </div>
            </div>
          </VCard>
        </div>

        <div
          v-else-if="!loadingRepuestos && items.length === 0"
          class="text-center py-12 bg-white rounded-xl border"
        >
          <VAvatar
            size="80"
            color="grey-lighten-3"
            class="mb-4"
          >
            <VIcon
              icon="ri-file-history-line"
              size="40"
              class="text-grey-darken-1"
            />
          </VAvatar>
          <h4 class="text-h6 font-weight-bold text-grey-darken-3 mb-1">
            Sin registros encontrados
          </h4>
          <p class="text-body-2 text-medium-emphasis mb-0 max-w-400 mx-auto">
            No se encontraron repuestos vendidos que coincidan con la búsqueda o no hay ventas registradas con estos componentes.
          </p>
        </div>
      </VCardText>

      <VCardActions
        class="pa-4 bg-surface d-flex justify-end align-center gap-3 border-t"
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
