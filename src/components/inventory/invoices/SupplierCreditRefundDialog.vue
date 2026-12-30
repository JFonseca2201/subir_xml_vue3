<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  credit: {
    type: Object,
    default: null,
  },
  form: {
    type: Object,
    required: true,
  },
  accounts: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  formatMoney: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="520"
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
          :disabled="loading"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-refund-2-line" />
        </div>
        <h3 class="custom-dialog-title">
          Reembolso de Saldo a Favor
        </h3>
        <p class="custom-dialog-subtitle">
          Ingreso de fondos por devolución del proveedor
        </p>
      </div>

      <VCardText class="pa-6">
        <div
          v-if="credit"
          class="pa-3 rounded-lg bg-grey-lighten-4 border mb-5"
        >
          <div class="d-flex align-center justify-space-between flex-wrap gap-2">
            <div>
              <div class="text-caption text-medium-emphasis">
                Proveedor
              </div>
              <div class="text-body-2 font-weight-bold text-high-emphasis">
                {{ credit.supplier?.trade_name || credit.supplier?.name || 'Proveedor' }}
              </div>
              <div
                v-if="credit.supplier?.ruc || credit.supplier?.tax_id"
                class="text-caption text-medium-emphasis"
              >
                RUC: {{ credit.supplier?.ruc || credit.supplier?.tax_id }}
              </div>
            </div>
            <div class="text-right">
              <div class="text-caption text-medium-emphasis">
                Saldo Disponible
              </div>
              <div class="text-h6 font-weight-bold text-primary">
                {{ formatMoney(credit.remaining_balance) }}
              </div>
            </div>
          </div>
        </div>

        <VRow dense>
          <VCol
            cols="12"
            class="mb-3"
          >
            <label class="text-caption font-weight-bold text-grey-darken-3 d-block mb-1">
              Cuenta de Destino del Reembolso <span class="text-error">*</span>
            </label>
            <VSelect
              v-model="props.form.account_id"
              :items="accounts"
              item-title="display_name"
              item-value="id"
              placeholder="Seleccione cuenta destino..."
              variant="outlined"
              density="compact"
              hide-details="auto"
              prepend-inner-icon="ri-bank-card-line"
            />
          </VCol>

          <VCol
            cols="12"
            class="mb-3"
          >
            <label class="text-caption font-weight-bold text-grey-darken-3 d-block mb-1">
              Monto a Reembolsar ($) <span class="text-error">*</span>
            </label>
            <VTextField
              v-model.number="props.form.amount"
              type="number"
              step="0.01"
              min="0.01"
              :max="credit?.remaining_balance"
              prefix="$"
              variant="outlined"
              density="compact"
              hide-details="auto"
              prepend-inner-icon="ri-money-dollar-circle-line"
            />
            <div class="text-caption text-medium-emphasis mt-1 d-flex justify-space-between align-center">
              <span>Máximo disponible: {{ formatMoney(credit?.remaining_balance) }}</span>
              <span
                class="text-primary cursor-pointer font-weight-medium"
                @click="props.form.amount = Number(credit?.remaining_balance || 0)"
              >
                Usar Total
              </span>
            </div>
          </VCol>

          <VCol cols="12">
            <label class="text-caption font-weight-bold text-grey-darken-3 d-block mb-1">
              Observación / Referencia
            </label>
            <VTextField
              v-model="props.form.notes"
              placeholder="Ej: Transferencia recibida por devolución #..."
              variant="outlined"
              density="compact"
              hide-details="auto"
              prepend-inner-icon="ri-file-text-line"
            />
          </VCol>
        </VRow>
      </VCardText>

      <VCardActions class="pa-4 bg-surface d-flex justify-end align-center gap-3 border-t border-light">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          :disabled="loading"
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
          :loading="loading"
          :disabled="loading"
          @click="emit('confirm')"
        >
          Confirmar Reembolso
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
