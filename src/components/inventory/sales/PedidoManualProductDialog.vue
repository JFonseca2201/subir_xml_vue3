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
  requiredRule: {
    type: Function,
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
    max-width="500"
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
          <VIcon icon="ri-add-circle-line" />
        </div>
        <h3 class="custom-dialog-title">
          Agregar Producto Manual
        </h3>
        <p class="custom-dialog-subtitle">
          Registra un repuesto puntual en el pedido al distribuidor
        </p>
      </div>

      <VCardText class="pa-5 bg-surface">
        <VForm
          ref="manualFormRef"
          @submit.prevent="submit"
        >
          <VRow dense>
            <VCol cols="12">
              <VTextField
                v-model="props.product.description"
                label="Descripción del Producto *"
                placeholder="Ej: Filtro de Aceite Especial"
                variant="outlined"
                density="comfortable"
                :rules="[requiredRule]"
                color="primary"
              />
            </VCol>
            <VCol cols="12">
              <VTextField
                v-model="props.product.sku"
                label="Código / Referencia (Opcional)"
                placeholder="Ej: FLT-9988"
                variant="outlined"
                density="comfortable"
                color="primary"
              />
            </VCol>
            <VCol cols="6">
              <VTextField
                v-model.number="props.product.quantity"
                type="number"
                min="1"
                label="Cantidad *"
                variant="outlined"
                density="comfortable"
                :rules="[requiredRule]"
                color="primary"
              />
            </VCol>
            <VCol cols="6">
              <VTextField
                v-model.number="props.product.price"
                type="number"
                min="0"
                step="0.01"
                label="Precio Compra Est. ($)"
                prefix="$"
                variant="outlined"
                density="comfortable"
                :rules="[requiredRule]"
                color="primary"
              />
            </VCol>
          </VRow>
        </VForm>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 bg-surface d-flex justify-end align-center gap-3">
        <VBtn
          color="secondary"
          variant="outlined"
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
          @click="submit"
        >
          Agregar al Pedido
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
