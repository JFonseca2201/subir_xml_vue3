<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  item: {
    type: Object,
    required: true,
  },
  itemTypeOptions: {
    type: Array,
    default: () => [],
  },
  brands: {
    type: Array,
    default: () => [],
  },
  categories: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="600"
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
          <VIcon icon="ri-add-box-line" />
        </div>
        <h3 class="custom-dialog-title">
          {{ Number(props.item.item_type) === 1 ? 'Ingresar Producto al Inventario' : (Number(props.item.item_type) === 3 ? 'Ingresar Insumo por Envase / Caja' : 'Ingresar Gasto Directo de Taller') }}
        </h3>
        <p class="custom-dialog-subtitle">
          {{ Number(props.item.item_type) === 1 ? 'Agrega un producto comercial al catálogo con stock para venta' : (Number(props.item.item_type) === 3 ? 'Agrega un insumo por caja/envase cerrado para inventario interno y salidas de taller' : 'Agrega un gasto operativo o consumible directo sin inventario') }}
        </p>
      </div>

      <VCardText class="pa-4">
        <VRow dense>
          <VCol
            cols="12"
            class="mb-2"
          >
            <VTextField
              v-model="props.item.description"
              label="Descripción / Nombre del Producto *"
              placeholder="Ej: Aceite Sintético 5W30 4L o Flete de transporte"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-text"
            />
          </VCol>

          <VCol
            cols="12"
            sm="6"
            class="mb-2"
          >
            <VSelect
              v-model="props.item.item_type"
              :items="itemTypeOptions"
              item-title="title"
              item-value="value"
              label="Tipo de Ítem *"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-price-tag-2-line"
            />
          </VCol>

          <VCol
            cols="12"
            sm="6"
            class="mb-2"
          >
            <VTextField
              v-model="props.item.code"
              label="Código / SKU"
              placeholder="Ej: PROD-101 (Opcional)"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-barcode-line"
            />
          </VCol>

          <VCol
            v-if="Number(props.item.item_type) === 1 || Number(props.item.item_type) === 3"
            cols="12"
            sm="6"
            class="mb-2"
          >
            <VCombobox
              v-model="props.item.brand"
              :items="brands"
              :label="Number(props.item.item_type) === 1 ? 'Marca del Producto' : 'Marca del Insumo'"
              placeholder="Seleccionar o escribir marca nueva..."
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-price-tag-3-line"
              clearable
              :return-object="false"
            />
          </VCol>

          <VCol
            v-if="Number(props.item.item_type) === 1"
            cols="12"
            sm="6"
            class="mb-2"
          >
            <VSelect
              v-model="props.item.product_categorie_id"
              :items="categories"
              item-title="title"
              item-value="id"
              label="Categoría del Producto *"
              placeholder="Seleccione categoría"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-folders-line"
            />
          </VCol>

          <VCol
            cols="12"
            sm="4"
            class="mb-2"
          >
            <VTextField
              v-model.number="props.item.quantity"
              type="number"
              min="0.01"
              step="1"
              label="Cantidad *"
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol
            cols="12"
            sm="4"
            class="mb-2"
          >
            <VTextField
              v-model.number="props.item.unit_price"
              type="number"
              min="0"
              step="0.01"
              prefix="$"
              label="Precio Unitario *"
              placeholder="0.00"
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol
            cols="12"
            sm="4"
            class="mb-2"
          >
            <VTextField
              v-model.number="props.item.discount"
              type="number"
              min="0"
              step="0.01"
              prefix="$"
              label="Descuento ($)"
              placeholder="0.00"
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol cols="12">
            <VSwitch
              v-model="props.item.is_taxable"
              label="Aplica IVA (15%)"
              color="primary"
              hide-details
            />
          </VCol>
        </VRow>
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
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-add-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('confirm')"
        >
          Añadir a la Compra
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
