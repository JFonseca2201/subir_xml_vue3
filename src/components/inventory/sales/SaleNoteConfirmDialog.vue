<script setup>
import { computed } from 'vue'
import { getBrandNameById } from '@/data/vehicleBrands'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  client: {
    type: Object,
    default: null,
  },
  vehicle: {
    type: Object,
    default: null,
  },
  sale: {
    type: Object,
    default: () => ({}),
  },
  paymentDistributions: {
    type: Array,
    default: () => [],
  },
  accounts: {
    type: Array,
    default: () => [],
  },
  total: {
    type: Number,
    default: 0,
  },
  advanceAmount: {
    type: Number,
    default: 0,
  },
  isSubmitting: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits([
  'update:isDialogVisible',
  'confirm',
])

const clientDisplayName = computed(() => {
  if (!props.client) return 'Consumidor Final'

  return (
    props.client.full_name ||
    `${props.client.name || ''} ${props.client.surname || ''}`.trim() ||
    props.client.n_document ||
    'Consumidor Final'
  )
})

const vehicleLabel = computed(() => {
  if (!props.vehicle) return ''
  const brand = props.vehicle.brand ? getBrandNameById(props.vehicle.brand) : ''
  const model = props.vehicle.model || ''
  const plate = props.vehicle.license_plate || props.vehicle.plate || ''

  return [brand, model, plate ? `(${plate})` : ''].filter(Boolean).join(' ').trim()
})

const paymentStatusMeta = computed(() => {
  const status = props.sale?.payment_status || 'pending'
  if (status === 'paid') return { label: 'Pagado', color: 'success' }
  if (status === 'partial') return { label: 'Pago Parcial', color: 'warning' }

  return { label: 'Crédito / Pendiente', color: 'error' }
})

const balanceToCollect = computed(() => {
  return Math.max(0, Number((Number(props.total || 0) - Number(props.advanceAmount || 0)).toFixed(2)))
})

const formatCurrency = val => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(Number(val) || 0)
}

const resolveAccountName = accountId => {
  if (!accountId) return 'Sin cuenta'
  const acc = props.accounts.find(a => String(a.id) === String(accountId))

  return acc?.name || acc?.bank_name || 'Cuenta seleccionada'
}

const closeDialog = () => {
  if (props.isSubmitting) return
  emit('update:isDialogVisible', false)
}

const onConfirm = () => {
  if (props.isSubmitting) return
  emit('confirm')
}
</script>

<template>
  <VDialog
    :model-value="isDialogVisible"
    max-width="580px"
    persistent
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="rounded-2xl overflow-hidden elevation-24 border">
      <!-- Header -->
      <div class="sale-note-dialog-header custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn header-close-btn"
          title="Cerrar ventana"
          :disabled="isSubmitting"
          @click="closeDialog"
        />

        <div class="d-flex flex-column align-center text-center px-4">
          <div class="custom-dialog-avatar header-avatar mb-3 shrink-0">
            <VIcon
              icon="ri-receipt-line"
              size="24"
              color="white"
            />
          </div>

          <div class="d-flex align-center justify-center gap-2 flex-wrap mb-1.5">
            <span class="eyebrow-tag">
              Comprobante Interno
            </span>
            <span class="note-type-pill">
              <VIcon
                icon="ri-file-list-3-line"
                size="12"
              />
              <span>NOTA DE VENTA</span>
            </span>
          </div>

          <h2 class="custom-dialog-title header-title mb-1">
            ¿Estás seguro de generar esta "NOTA DE VENTA"?
          </h2>
          <p class="custom-dialog-subtitle header-subtitle mb-0">
            Se registrará el comprobante interno y se actualizarán inventario y movimientos financieros.
          </p>
        </div>
      </div>

      <VCardText class="pa-6 d-flex flex-column gap-4">
        <!-- Datos del comprobante -->
        <div class="info-surface-card pa-4 rounded-xl border">
          <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b flex-wrap gap-2">
            <div class="d-flex align-center gap-2">
              <VIcon
                icon="ri-user-follow-line"
                size="18"
                color="primary"
              />
              <span class="text-subtitle-2 font-weight-bold">
                Resumen de la Nota de Venta
              </span>
            </div>
            <VChip
              size="x-small"
              :color="paymentStatusMeta.color"
              variant="tonal"
              class="font-weight-bold"
            >
              {{ paymentStatusMeta.label }}
            </VChip>
          </div>

          <VRow
            dense
            class="gy-3"
          >
            <VCol
              cols="12"
              :sm="client?.n_document ? 7 : 12"
            >
              <span class="text-caption font-weight-bold text-medium-emphasis text-uppercase d-block">
                Cliente
              </span>
              <span class="text-body-2 font-weight-bold text-high-emphasis">
                {{ clientDisplayName }}
              </span>
            </VCol>

            <VCol
              v-if="client?.n_document"
              cols="12"
              sm="5"
            >
              <span class="text-caption font-weight-bold text-medium-emphasis text-uppercase d-block">
                Cédula / RUC
              </span>
              <span class="text-body-2 font-mono font-weight-bold text-high-emphasis">
                {{ client.n_document }}
              </span>
            </VCol>

            <VCol
              v-if="sale?.document_number"
              cols="12"
              sm="6"
            >
              <span class="text-caption font-weight-bold text-medium-emphasis text-uppercase d-block">
                N° Documento
              </span>
              <span class="text-body-2 font-mono font-weight-bold text-primary">
                #{{ sale.document_number }}
              </span>
            </VCol>

            <VCol
              v-if="vehicleLabel"
              cols="12"
              sm="6"
            >
              <span class="text-caption font-weight-bold text-medium-emphasis text-uppercase d-block">
                Vehículo
              </span>
              <span class="text-body-2 font-weight-semibold text-high-emphasis">
                {{ vehicleLabel }}
              </span>
            </VCol>
          </VRow>
        </div>

        <!-- Totales y pagos -->
        <div class="info-surface-card pa-4 rounded-xl border">
          <div class="d-flex align-center justify-space-between mb-2">
            <span class="text-body-2 text-medium-emphasis font-weight-medium">
              Total de la Nota de Venta
            </span>
            <span class="text-h5 font-weight-black text-primary font-mono">
              {{ formatCurrency(total) }}
            </span>
          </div>

          <div
            v-if="advanceAmount > 0"
            class="d-flex align-center justify-space-between text-caption mb-1"
          >
            <span class="text-medium-emphasis">Anticipo OT aplicado</span>
            <span class="font-weight-bold text-success font-mono">-{{ formatCurrency(advanceAmount) }}</span>
          </div>

          <div
            v-if="advanceAmount > 0"
            class="d-flex align-center justify-space-between text-body-2 pt-2 border-t"
          >
            <span class="font-weight-semibold">Saldo a cancelar</span>
            <span class="font-weight-black font-mono text-high-emphasis">{{ formatCurrency(balanceToCollect) }}</span>
          </div>

          <div
            v-if="paymentDistributions && paymentDistributions.length > 0"
            class="mt-3 pt-3 border-t d-flex flex-column gap-1.5"
          >
            <span class="text-caption font-weight-bold text-medium-emphasis text-uppercase">
              Formas de pago
            </span>
            <div
              v-for="(dist, idx) in paymentDistributions"
              :key="idx"
              class="d-flex align-center justify-space-between text-caption"
            >
              <span class="text-high-emphasis font-weight-medium">
                {{ dist.payment_method || 'Efectivo' }} · {{ resolveAccountName(dist.account_id) }}
              </span>
              <span class="font-mono font-weight-bold text-high-emphasis">
                {{ formatCurrency(dist.amount) }}
              </span>
            </div>
          </div>
        </div>
      </VCardText>

      <VCardActions class="pa-4 px-6 border-t d-flex justify-end gap-2">
        <VBtn
          color="secondary"
          variant="outlined"
          :disabled="isSubmitting"
          @click="closeDialog"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-check-line"
          class="px-5 font-weight-semibold"
          :loading="isSubmitting"
          @click="onConfirm"
        >
          Confirmar y Generar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style scoped>
.sale-note-dialog-header {
  position: relative;
  padding: 28px 24px 22px;
}

.header-close-btn {
  position: absolute;
  top: 12px;
  right: 12px;
  color: rgba(255, 255, 255, 0.85) !important;
}

.header-avatar {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.eyebrow-tag {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.85);
}

.note-type-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.3);
}

.header-title {
  font-size: 1.15rem;
  font-weight: 800;
  color: #ffffff;
  line-height: 1.3;
}

.header-subtitle {
  font-size: 0.84rem;
  color: rgba(255, 255, 255, 0.85);
}

.info-surface-card {
  background: rgb(var(--v-theme-surface));
}
</style>
