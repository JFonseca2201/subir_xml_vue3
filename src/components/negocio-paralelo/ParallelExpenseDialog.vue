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
  categories: {
    type: Array,
    default: () => [],
  },
  units: {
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

const emit = defineEmits(['update:modelValue', 'update:showDatePicker', 'save'])

const expenseFormRef = ref(null)

const close = () => {
  emit('update:modelValue', false)
}

const submit = async () => {
  const { valid } = await (expenseFormRef.value?.validate() || { valid: true })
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
          <VIcon icon="ri-indent-decrease" />
        </div>
        <h3 class="custom-dialog-title">
          {{ isEditing ? 'Editar Egreso' : 'Registrar Egreso' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Gestión de egresos para la caja de negocio independiente
        </p>
      </div>

      <VCardText
        class="pa-5"
        style="max-height: 60vh;"
      >
        <VForm
          ref="expenseFormRef"
          @submit.prevent="submit"
        >
          <VRow dense>
            <VCol
              cols="12"
              class="pb-3"
            >
              <VCombobox
                v-model="props.form.category"
                label="Categoría de Egreso *"
                :items="categories"
                variant="outlined"
                clearable
                placeholder="Seleccione o escriba una categoría"
                :rules="[rules.required]"
              />
            </VCol>

            <VCol
              cols="12"
              class="pb-3"
            >
              <VTextField
                v-model="props.form.description"
                label="Concepto / Gasto *"
                placeholder="Ej: Gasto ingredientes o pago"
                variant="outlined"
                :rules="[rules.required]"
              />
            </VCol>

            <VCol
              cols="6"
              class="pb-3"
            >
              <VTextField
                v-model.number="props.form.unitCost"
                label="Costo Unitario ($) *"
                type="number"
                step="0.01"
                min="0.01"
                variant="outlined"
                prefix="$"
                :rules="[rules.required, rules.positive, rules.number]"
              />
            </VCol>

            <VCol
              cols="6"
              class="pb-3"
            >
              <VTextField
                v-model.number="props.form.quantity"
                label="Cantidad de compra *"
                type="number"
                min="1"
                variant="outlined"
                :rules="[rules.required, rules.positive, rules.number]"
              />
            </VCol>

            <VCol
              cols="12"
              class="pb-3"
            >
              <VCombobox
                v-model="props.form.unit"
                label="Unidad de medida *"
                :items="units"
                variant="outlined"
                placeholder="Seleccione o escriba la unidad"
                :rules="[rules.required]"
              />
            </VCol>

            <VCol
              cols="12"
              class="pb-3"
            >
              <VSelect
                v-model="props.form.account"
                label="Cuenta de Pago *"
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
          color="error"
          variant="elevated"
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          {{ isEditing ? 'Actualizar Egreso' : 'Guardar Egreso' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
