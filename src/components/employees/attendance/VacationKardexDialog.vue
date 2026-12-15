<script setup>
import { ref, watch } from 'vue'
import { $api } from '@/utils/api'

const props = defineProps({
  isDialogVisible: { type: Boolean, default: false },
  employeeId: { type: Number, default: null },
  periodYear: { type: Number, default: () => new Date().getFullYear() },
})

const emit = defineEmits(['update:isDialogVisible', 'openMovement'])

const loading = ref(false)
const employee = ref(null)
const balance = ref(null)
const movements = ref([])

const movementTypeMeta = type => {
  const map = {
    asignacion_inicial: { label: 'Asignación Inicial', color: 'primary', icon: 'ri-gift-line' },
    debito_permiso: { label: 'Permiso por Horas', color: 'warning', icon: 'ri-time-line' },
    debito_dia_completo: { label: 'Día Completo', color: 'error', icon: 'ri-calendar-event-line' },
    credito_ajuste: { label: 'Crédito / Ajuste', color: 'success', icon: 'ri-add-circle-line' },
    reverso: { label: 'Reverso', color: 'info', icon: 'ri-arrow-go-back-line' },
  }
  return map[type] || { label: type, color: 'secondary', icon: 'ri-history-line' }
}

const loadKardex = async () => {
  if (!props.employeeId) return
  loading.value = true
  try {
    const res = await $api(`attendance-vacations/employees/${props.employeeId}/kardex`, {
      params: { period_year: props.periodYear },
    })
    employee.value = res.data?.employee || null
    balance.value = res.data?.balance || null
    movements.value = res.data?.movements || []
  } catch (err) {
    console.error('Error al cargar Kardex de vacaciones:', err)
  } finally {
    loading.value = false
  }
}

watch(() => [props.isDialogVisible, props.employeeId, props.periodYear], ([visible]) => {
  if (visible && props.employeeId) loadKardex()
})

const close = () => emit('update:isDialogVisible', false)
</script>

<template>
  <VDialog
    scrollable
    :model-value="isDialogVisible"
    max-width="860"
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-file-list-3-line" />
        </div>
        <h3 class="custom-dialog-title">
          Kardex de Vacaciones — {{ employee?.full_name || 'Empleado' }}
        </h3>
        <p class="custom-dialog-subtitle">
          {{ employee?.position || 'Personal' }} · CI: {{ employee?.identification || '—' }} · Período {{ periodYear }}
        </p>
      </div>

      <VCardText class="pa-5">
        <div v-if="loading" class="text-center py-8">
          <VProgressCircular indeterminate color="primary" />
        </div>

        <template v-else>
          <VAlert v-if="balance?.is_depleted" type="error" variant="tonal" density="compact" class="mb-4 rounded-lg">
            Este empleado ha agotado su bolsa de vacaciones del período {{ periodYear }} (<strong>0.00h disponibles</strong>).
          </VAlert>

          <VRow v-if="balance" dense class="mb-4">
            <VCol cols="12" sm="4">
              <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
                <VAvatar size="40" color="primary" variant="tonal" rounded="lg">
                  <VIcon icon="ri-calendar-2-line" size="20" />
                </VAvatar>
                <div>
                  <div class="text-caption text-medium-emphasis">Asignado (c/ ajustes)</div>
                  <div class="text-h6 font-weight-bold text-primary">
                    {{ balance.total_entitled_hours }}h
                    <span class="text-caption text-medium-emphasis font-weight-regular ms-1">
                      ({{ balance.assigned_breakdown?.label }})
                    </span>
                  </div>
                </div>
              </VCard>
            </VCol>
            <VCol cols="12" sm="4">
              <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
                <VAvatar size="40" color="warning" variant="tonal" rounded="lg">
                  <VIcon icon="ri-time-line" size="20" />
                </VAvatar>
                <div>
                  <div class="text-caption text-medium-emphasis">Consumido</div>
                  <div class="text-h6 font-weight-bold text-warning">
                    {{ balance.used_hours }}h
                    <span class="text-caption text-medium-emphasis font-weight-regular ms-1">
                      ({{ balance.used_breakdown?.label }})
                    </span>
                  </div>
                </div>
              </VCard>
            </VCol>
            <VCol cols="12" sm="4">
              <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
                <VAvatar
                  size="40"
                  :color="balance.is_depleted ? 'error' : balance.is_low_balance ? 'warning' : 'success'"
                  variant="tonal"
                  rounded="lg"
                >
                  <VIcon icon="ri-hourglass-line" size="20" />
                </VAvatar>
                <div>
                  <div class="text-caption text-medium-emphasis">Disponible</div>
                  <div
                    class="text-h6 font-weight-bold"
                    :class="balance.is_depleted ? 'text-error' : balance.is_low_balance ? 'text-warning' : 'text-success'"
                  >
                    {{ balance.available_hours }}h
                    <span class="text-caption text-medium-emphasis font-weight-regular ms-1">
                      ({{ balance.available_breakdown?.label }})
                    </span>
                  </div>
                </div>
              </VCard>
            </VCol>
          </VRow>

          <VTable hover density="comfortable" class="border rounded-xl overflow-hidden">
            <thead>
              <tr class="bg-grey-lighten-5">
                <th class="font-weight-bold text-uppercase">Fecha</th>
                <th class="font-weight-bold text-uppercase">Tipo</th>
                <th class="font-weight-bold text-uppercase">Motivo</th>
                <th class="text-end font-weight-bold text-uppercase">Horas</th>
                <th class="text-end font-weight-bold text-uppercase">Saldo Antes → Después</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="movements.length === 0">
                <td colspan="5" class="text-center text-medium-emphasis py-6">
                  No existen movimientos registrados en este período.
                </td>
              </tr>
              <tr v-for="mov in movements" :key="mov.id">
                <td class="text-no-wrap text-body-2 font-weight-medium">{{ mov.movement_date }}</td>
                <td>
                  <VChip
                    size="x-small"
                    :color="movementTypeMeta(mov.movement_type).color"
                    variant="tonal"
                    :prepend-icon="movementTypeMeta(mov.movement_type).icon"
                    class="font-weight-semibold"
                  >
                    {{ movementTypeMeta(mov.movement_type).label }}
                  </VChip>
                </td>
                <td>
                  <div class="text-body-2">{{ mov.reason }}</div>
                  <div v-if="mov.notes" class="text-caption text-medium-emphasis">{{ mov.notes }}</div>
                </td>
                <td class="text-end font-weight-bold text-no-wrap" :class="mov.hours < 0 ? 'text-error' : 'text-success'">
                  {{ mov.hours > 0 ? `+${mov.hours}h` : `${mov.hours}h` }}
                </td>
                <td class="text-end text-no-wrap text-body-2">
                  <span class="text-medium-emphasis">{{ mov.balance_before }}h</span>
                  <VIcon icon="ri-arrow-right-line" size="14" class="mx-1 text-medium-emphasis" />
                  <span class="font-weight-bold" :class="mov.balance_after <= 0 ? 'text-error' : ''">
                    {{ mov.balance_after }}h
                  </span>
                </td>
              </tr>
            </tbody>
          </VTable>
        </template>
      </VCardText>

      <VDivider />
      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium"
          height="40"
          @click="close"
        >
          Cerrar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-time-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="emit('openMovement', employeeId); close()"
        >
          Usar / Ajustar Horas
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
