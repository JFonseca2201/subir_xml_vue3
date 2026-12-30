<script setup>
import { ref } from 'vue'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  isEditing: {
    type: Boolean,
    default: false,
  },
  form: {
    type: Object,
    required: true,
  },
  productSelect: {
    type: [String, Object, null],
    default: null,
  },
  productList: {
    type: Array,
    default: () => [],
  },
  showDatePicker: {
    type: Boolean,
    default: false,
  },
  rules: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:productSelect',
  'update:showDatePicker',
  'product-change',
  'save',
])

const incomeFormRef = ref(null)

const close = () => {
  emit('update:modelValue', false)
}

const submit = async () => {
  const { valid } = await (incomeFormRef.value?.validate() || { valid: true })
  if (!valid) return
  emit('save')
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="500"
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
          <VIcon icon="ri-add-circle-line" />
        </div>
        <h3 class="custom-dialog-title">
          {{ isEditing ? 'Editar Ingreso' : 'Registrar Ingreso' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Gestión de ingresos para la caja de negocio independiente
        </p>
      </div>

      <VCardText
        class="pa-5"
        style="max-height: 65vh;"
      >
        <VForm
          ref="incomeFormRef"
          @submit.prevent="submit"
        >
          <VRow dense>
            <VCol
              cols="12"
              class="pb-3"
            >
              <VCombobox
                :model-value="productSelect"
                label="Concepto / Producto *"
                placeholder="Seleccione o escriba un producto"
                :items="productList"
                variant="outlined"
                :rules="[rules.required]"
                clearable
                @update:model-value="val => { emit('update:productSelect', val); emit('product-change', val) }"
              />
            </VCol>

            <VCol
              cols="6"
              class="pb-3"
            >
              <VTextField
                v-model.number="props.form.quantity"
                label="Cantidad *"
                type="number"
                min="1"
                variant="outlined"
                :rules="[rules.required, rules.positive, rules.number]"
              />
            </VCol>

            <VCol
              cols="6"
              class="pb-3"
            >
              <VTextField
                v-model.number="props.form.unitCost"
                label="Precio Unitario ($) *"
                type="number"
                step="0.01"
                min="0.01"
                variant="outlined"
                prefix="$"
                :rules="[rules.required, rules.positive, rules.number]"
              />
            </VCol>

            <VCol
              cols="12"
              class="pb-3"
            >
              <VSelect
                v-model="props.form.account"
                label="Cuenta de Destino *"
                :items="['EFECTIVO', 'TRANSFERENCIA']"
                variant="outlined"
                :rules="[rules.required]"
              />
            </VCol>

            <VCol
              cols="12"
              class="pb-1"
            >
              <VSwitch
                :model-value="showDatePicker"
                label="Editar fecha del registro"
                color="primary"
                density="compact"
                hide-details
                @update:model-value="val => emit('update:showDatePicker', val)"
              />
            </VCol>

            <VCol
              v-if="showDatePicker"
              cols="12"
              class="pb-3"
            >
              <VTextField
                v-model="props.form.date"
                label="Fecha de Registro *"
                type="date"
                variant="outlined"
                :rules="[rules.required]"
              />
            </VCol>
          </VRow>
        </VForm>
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
          color="success"
          variant="elevated"
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          {{ isEditing ? 'Actualizar Ingreso' : 'Guardar Ingreso' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
