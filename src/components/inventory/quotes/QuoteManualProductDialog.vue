<script setup>
import { ref } from 'vue'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  product: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const manualFormRef = ref(null)

const close = () => {
  emit('update:modelValue', false)
}

const submit = async () => {
  const { valid } = await (manualFormRef.value?.validate() || { valid: true })
  if (!valid) return
  emit('confirm')
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="540"
    persistent
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-file-add-line" />
        </div>
        <h3 class="custom-dialog-title">
          Agregar Producto Manual a Cotización
        </h3>
        <p class="custom-dialog-subtitle">
          Ingresa un ítem personalizado fuera del catálogo
        </p>
      </div>

      <VCardText class="pa-5">
        <VForm
          ref="manualFormRef"
          @submit.prevent="submit"
        >
          <VRow dense>
            <VCol cols="12">
              <VTextField
                v-model="props.product.description"
                label="Descripción del Producto o Repuesto *"
                placeholder="Ej. Batería Bosch 75Ah, Pastillas Especiales..."
                variant="outlined"
                density="comfortable"
                :rules="[v => !!v || 'La descripción es obligatoria']"
                autofocus
              />
            </VCol>

            <VCol
              cols="12"
              sm="6"
            >
              <VTextField
                v-model="props.product.sku"
                label="Código / Referencia (Opcional)"
                placeholder="Ej. BOSCH-75"
                variant="outlined"
                density="comfortable"
              />
            </VCol>

            <VCol
              cols="12"
              sm="6"
            >
              <VSelect
                v-model="props.product.type"
                label="Tipo de Ítem"
                :items="[
                  { title: 'Producto / Repuesto', value: 'product' },
                  { title: 'Servicio / Mano de Obra', value: 'service' },
                ]"
                item-title="title"
                item-value="value"
                variant="outlined"
                density="comfortable"
              />
            </VCol>

            <VCol
              cols="12"
              sm="4"
            >
              <VTextField
                v-model.number="props.product.quantity"
                type="number"
                min="1"
                label="Cantidad *"
                variant="outlined"
                density="comfortable"
                :rules="[v => (Number(v) > 0) || 'Debe ser mayor a 0']"
              />
            </VCol>

            <VCol
              cols="12"
              sm="4"
            >
              <VTextField
                v-model.number="props.product.price"
                type="number"
                min="0"
                step="0.01"
                prefix="$"
                label="PVP Unitario ($) *"
                placeholder="0.00"
                variant="outlined"
                density="comfortable"
                :rules="[v => (v !== '' && v !== null && Number(v) >= 0) || 'Precio obligatorio']"
              />
            </VCol>

            <VCol
              cols="12"
              sm="4"
            >
              <VTextField
                v-model.number="props.product.discount"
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
          </VRow>
        </VForm>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 bg-surface d-flex justify-end gap-2">
        <VBtn
          variant="outlined"
          color="secondary"
          class="rounded-lg px-4"
          prepend-icon="ri-close-line"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          class="rounded-lg px-6 font-weight-bold"
          prepend-icon="ri-save-line"
          @click="submit"
        >
          Agregar Ítem
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
