<script setup>
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  account: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  showBalances: {
    type: Boolean,
    default: true,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm', 'close'])

const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(Number(value) || 0)
}

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
  emit('close')
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="500"
    persistent
    transition="dialog-bottom-transition"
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
          <VIcon icon="ri-delete-bin-line" />
        </div>
        <h3 class="custom-dialog-title">
          Eliminar Cuenta
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción removerá la cuenta financiera seleccionada
        </p>
      </div>

      <VCardText class="pa-6">
        <div class="text-center">
          <VAvatar
            size="72"
            color="primary"
            variant="tonal"
            class="mb-3"
          >
            <VIcon
              :icon="account?.type === 'bank' ? 'ri-bank-line' : 'ri-money-dollar-circle-line'"
              size="36"
            />
          </VAvatar>

          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis text-uppercase">
              {{ account?.name || 'Cuenta sin nombre' }}
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              {{ account?.type === 'bank' ? 'Cuenta Bancaria' : 'Caja / Efectivo' }}
            </p>

            <div class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat">
              <div
                v-if="account?.bank_name"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Banco / Entidad:</span>
                <span class="text-caption font-weight-bold text-uppercase">{{ account.bank_name }}</span>
              </div>

              <div
                v-if="account?.account_number"
                class="d-flex justify-space-between align-center"
              >
                <span class="text-caption text-medium-emphasis">Número de Cuenta:</span>
                <span class="text-caption font-mono font-weight-bold">{{ account.account_number }}</span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Saldo Actual:</span>
                <span class="text-caption font-weight-bold text-primary font-mono">
                  {{ showBalances ? formatCurrency(account?.current_balance || 0) : '$ ••••••' }}
                </span>
              </div>
            </div>

            <div class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium">
              <VIcon
                icon="ri-error-warning-line"
                size="16"
              />
              <span>Esta acción es irreversible y deshabilitará la cuenta.</span>
            </div>
          </div>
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
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          :disabled="loading"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="error"
          variant="elevated"
          prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold elevation-2"
          height="40"
          :loading="loading"
          @click="emit('confirm')"
        >
          Eliminar Cuenta
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
