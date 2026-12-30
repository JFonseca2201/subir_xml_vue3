<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  selectedItem: {
    type: Object,
    default: null,
  },
  itemType: {
    type: Number,
    default: 1,
  },
  itemCategory: {
    type: [Number, String, null],
    default: null,
  },
  brandValue: {
    type: String,
    default: '',
  },
  applyToSimilar: {
    type: Boolean,
    default: false,
  },
  categories: {
    type: Array,
    default: () => [],
  },
  brands: {
    type: Array,
    default: () => [],
  },
  popularBrands: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:itemType',
  'update:itemCategory',
  'update:brandValue',
  'update:applyToSimilar',
  'confirm',
])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="560"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-16">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-settings-4-line" />
        </div>
        <h3 class="custom-dialog-title">
          Configuración y Clasificación del Ítem
        </h3>
        <p class="custom-dialog-subtitle">
          Define si este ítem es Producto para venta, Insumo de taller o Gasto directo (logística/flete)
        </p>
      </div>

      <VCardText class="pa-4">
        <div class="pa-3 rounded-xl bg-slate-50 border border-slate-200 mb-4">
          <div class="d-flex align-center justify-space-between mb-1">
            <span class="text-caption font-weight-bold text-slate-500 text-uppercase tracking-wider">
              Ítem en la Factura
            </span>
            <div class="d-flex align-center gap-1.5">
              <VChip
                v-if="selectedItem?.code"
                size="x-small"
                color="primary"
                variant="tonal"
                class="font-weight-bold"
              >
                SKU: {{ selectedItem.code }}
              </VChip>
              <VChip
                v-if="selectedItem?.subtotal"
                size="x-small"
                color="success"
                variant="tonal"
                class="font-weight-bold font-mono"
              >
                ${{ Number(selectedItem.subtotal).toFixed(2) }}
              </VChip>
            </div>
          </div>
          <div class="text-body-2 font-weight-bold text-slate-900">
            {{ selectedItem?.description || 'Sin descripción' }}
          </div>
        </div>

        <div class="mb-4">
          <label class="text-caption font-weight-bold text-slate-700 mb-1.5 d-block">
            ¿Cómo debe registrarse este ítem en el sistema?
          </label>
          <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
            <button
              type="button"
              class="item-type-select-btn"
              :class="{ 'active primary-active': itemType === 1 }"
              @click="emit('update:itemType', 1)"
            >
              <VIcon
                icon="ri-box-3-line"
                size="22"
                class="mb-1"
              />
              <div class="btn-main-title">
                Producto
              </div>
              <div class="btn-sub-title">
                Stock Venta
              </div>
            </button>

            <button
              type="button"
              class="item-type-select-btn"
              :class="{ 'active warning-active': itemType === 3 }"
              @click="emit('update:itemType', 3)"
            >
              <VIcon
                icon="ri-archive-line"
                size="22"
                class="mb-1"
              />
              <div class="btn-main-title">
                Insumo
              </div>
              <div class="btn-sub-title">
                Uso Taller
              </div>
            </button>

            <button
              type="button"
              class="item-type-select-btn"
              :class="{ 'active info-active': itemType === 2 }"
              @click="emit('update:itemType', 2)"
            >
              <VIcon
                icon="ri-tools-line"
                size="22"
                class="mb-1"
              />
              <div class="btn-main-title">
                Gasto / Flete
              </div>
              <div class="btn-sub-title">
                Logística
              </div>
            </button>
          </div>
        </div>

        <div v-if="itemType === 1">
          <div class="mb-3">
            <label class="text-caption font-weight-bold text-slate-700 mb-1 d-block">
              Categoría del Producto *:
            </label>
            <VSelect
              :model-value="itemCategory"
              :items="categories"
              item-title="title"
              item-value="id"
              placeholder="Seleccione la categoría..."
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-folders-line"
              clearable
              @update:model-value="val => emit('update:itemCategory', val)"
            />
          </div>

          <div class="mb-3">
            <label class="text-caption font-weight-bold text-slate-700 mb-1 d-block">
              Marca del Amortiguador / Producto:
            </label>
            <VCombobox
              :model-value="brandValue"
              :items="brands"
              placeholder="Seleccionar o escribir marca (ej: TOKICO, KYB, MONROE)..."
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-price-tag-3-line"
              clearable
              :return-object="false"
              @update:model-value="val => emit('update:brandValue', val)"
              @keydown.enter="emit('confirm')"
            />
          </div>

          <div class="mb-3">
            <div class="text-caption font-weight-medium text-slate-500 mb-1">
              Marcas frecuentes (clic rápido):
            </div>
            <div class="d-flex flex-wrap gap-1.5">
              <VChip
                v-for="b in popularBrands"
                :key="b"
                size="small"
                variant="outlined"
                :color="brandValue?.toUpperCase() === b ? 'primary' : 'default'"
                class="cursor-pointer font-weight-medium"
                :class="{ 'bg-primary-tonal font-weight-bold border-primary': brandValue?.toUpperCase() === b }"
                @click="emit('update:brandValue', b)"
              >
                {{ b }}
              </VChip>
            </div>
          </div>

          <div class="pa-2.5 rounded-lg bg-grey-lighten-4 border border-dashed mb-2">
            <VCheckbox
              :model-value="applyToSimilar"
              color="primary"
              density="compact"
              hide-details
              @update:model-value="val => emit('update:applyToSimilar', val)"
            >
              <template #label>
                <span class="text-caption font-weight-medium text-slate-800">
                  Aplicar también esta marca y categoría a otros productos similares en esta compra
                </span>
              </template>
            </VCheckbox>
          </div>
        </div>

        <div v-else-if="itemType === 3">
          <VAlert
            type="warning"
            variant="tonal"
            density="compact"
            class="rounded-lg mb-3 text-caption"
            icon="ri-archive-line"
          >
            Este ítem ingresará al inventario interno de taller por caja/envase cerrado (salida por consumo en 1 clic). NO se venderá en el punto de venta.
          </VAlert>

          <div class="mb-3">
            <label class="text-caption font-weight-bold text-slate-700 mb-1 d-block">
              Marca del Insumo (Opcional):
            </label>
            <VCombobox
              :model-value="brandValue"
              :items="brands"
              placeholder="Seleccionar o escribir marca (ej: SM, WURTH, ABRO)..."
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-price-tag-3-line"
              clearable
              :return-object="false"
              @update:model-value="val => emit('update:brandValue', val)"
            />
          </div>
        </div>

        <div v-else-if="itemType === 2">
          <VAlert
            type="info"
            variant="tonal"
            density="compact"
            class="rounded-lg mb-2 text-caption"
            icon="ri-tools-line"
          >
            <strong>Gasto Directo / Operativo:</strong> Este ítem (ej. flete, transporte, logística, servicios o consumibles) se registrará como egreso contable directo sin crear un producto en el catálogo comercial ni alterar stock.
          </VAlert>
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
          class="rounded-lg px-5 font-weight-medium"
          height="40"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-check-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('confirm')"
        >
          Guardar Configuración
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
