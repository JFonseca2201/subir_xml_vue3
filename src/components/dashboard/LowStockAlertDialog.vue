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
  products: {
    type: Array,
    default: () => [],
  },
  totalCount: {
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
})

const emit = defineEmits(['update:modelValue', 'update:searchQuery', 'scroll'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="820"
    scrollable
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <div class="custom-dialog-header-primary pb-4">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-alert-line" />
        </div>
        <h3 class="custom-dialog-title">
          Productos Bajo Stock Mínimo
        </h3>
        <p class="custom-dialog-subtitle mb-3">
          Artículos del inventario que requieren reabastecimiento urgente
        </p>

        <div
          class="mx-auto px-4 w-100"
          style="max-width: 540px;"
        >
          <VTextField
            :model-value="searchQuery"
            placeholder="Buscar por descripción o código SKU..."
            prepend-inner-icon="ri-search-line"
            variant="solo"
            density="compact"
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
        class="pa-3 pa-sm-4 bg-grey-lighten-4"
        style="max-height: 520px; overflow-y: auto;"
        @scroll="e => emit('scroll', e)"
      >
        <div
          v-if="loading && products.length === 0"
          class="text-center py-10 bg-white rounded-lg border"
        >
          <VProgressCircular
            indeterminate
            size="36"
            color="primary"
            class="mb-2"
          /><br>
          <span class="text-caption text-medium-emphasis">Cargando productos bajo stock...</span>
        </div>

        <div
          v-else-if="!loading && products.length === 0"
          class="text-center py-10 text-medium-emphasis bg-white rounded-lg border"
        >
          <VIcon
            icon="ri-checkbox-circle-line"
            size="48"
            color="success"
            class="mb-2"
          /><br>
          <span class="text-body-1 font-weight-medium">
            {{ searchQuery ? 'No se encontraron productos con ese criterio de búsqueda.' : '¡Excelente! No hay productos con stock menor o igual al mínimo.' }}
          </span>
        </div>

        <template v-else>
          <div class="border rounded-lg overflow-hidden bg-white">
            <VTable
              class="w-100"
              density="comfortable"
              hover
            >
              <thead
                class="bg-grey-lighten-5"
                style="position: sticky; top: 0; z-index: 2;"
              >
                <tr>
                  <th
                    class="text-left font-weight-bold text-grey-darken-3"
                    style="min-width: 250px;"
                  >
                    Producto / Repuesto
                  </th>
                  <th
                    class="text-center font-weight-bold text-grey-darken-3"
                    style="width: 120px;"
                  >
                    Stock Actual
                  </th>
                  <th
                    class="text-center font-weight-bold text-grey-darken-3"
                    style="width: 110px;"
                  >
                    Stock Mín.
                  </th>
                  <th
                    class="text-center font-weight-bold text-grey-darken-3"
                    style="width: 110px;"
                  >
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in products"
                  :key="item.id"
                >
                  <td class="py-3">
                    <div class="d-flex align-center gap-3">
                      <VAvatar
                        color="error"
                        variant="tonal"
                        size="14"
                        rounded="lg"
                        class="flex-shrink-0"
                      >
                        <VIcon
                          icon="ri-error-warning-line"
                          size="10"
                        />
                      </VAvatar>
                      <div style="min-width: 0;">
                        <div
                          class="font-weight-bold text-high-emphasis text-body-2 text-wrap"
                          style="line-height: 1.35; word-break: break-word;"
                        >
                          {{ item.description }}
                        </div>
                        <div class="text-caption text-medium-emphasis mt-1">
                          <code class="text-primary bg-primary-lighten-5 px-1 rounded font-weight-medium">{{ item.sku || 'N/A' }}</code>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td class="text-center py-3">
                    <VChip
                      :color="Number(item.stock) <= 0 ? 'error' : 'warning'"
                      size="small"
                      class="font-weight-bold"
                    >
                      {{ Number(item.stock).toFixed(2) }}
                    </VChip>
                  </td>
                  <td class="text-center py-3">
                    <span class="text-medium-emphasis text-body-2 font-weight-bold">
                      {{ Number(item.min_stock).toFixed(2) }}
                    </span>
                  </td>
                  <td class="text-center py-3">
                    <VChip
                      :color="Number(item.stock) <= 0 ? 'error' : 'warning'"
                      variant="tonal"
                      size="x-small"
                      class="font-weight-bold"
                    >
                      {{ Number(item.stock) <= 0 ? 'Agotado' : 'Crítico' }}
                    </VChip>
                  </td>
                </tr>
              </tbody>
            </VTable>
          </div>

          <div
            v-if="loadingMore"
            class="d-flex justify-center align-center py-4 gap-2"
          >
            <VProgressCircular
              indeterminate
              size="24"
              width="2"
              color="primary"
            />
            <span class="text-caption text-medium-emphasis font-weight-medium">Cargando más productos...</span>
          </div>

          <div
            v-else-if="!hasMore && products.length > 0"
            class="text-center py-3 text-caption text-disabled"
          >
            Has llegado al final de la lista ({{ products.length }} productos)
          </div>
        </template>
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-4 d-flex justify-space-between align-center bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <div class="text-caption text-medium-emphasis ps-2">
          Mostrando <strong>{{ products.length }}</strong> de <strong>{{ totalCount }}</strong> productos
        </div>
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
