<script setup>
import { ref, computed, watch } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: { type: Boolean, default: false },
  employees: { type: Array, default: () => [] },
  schedules: { type: Array, default: () => [] },
  periodYear: { type: Number, default: () => new Date().getFullYear() },
  initialEmployeeId: { type: Number, default: null },
  initialDirection: { type: String, default: 'debit' },
})

const emit = defineEmits(['update:isDialogVisible', 'saved'])
const { showNotification } = useGlobalToast()

const saving = ref(false)
const formError = ref('')

const getTodayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const form = ref({
  employee_id: null,
  movement_date: getTodayStr(),
  direction: 'debit',
  hours: 2,
  reason: '',
  notes: '',
  link_to_attendance: true,
})

const formatDaysHours = (hours, dailyRef = 8) => {
  const safe = Math.max(0, Math.round(Number(hours || 0) * 100) / 100)
  const daily = dailyRef > 0 ? dailyRef : 8
  const days = Math.floor((safe + 0.0001) / daily)
  let rem = Math.round((safe - days * daily) * 100) / 100
  if (Math.abs(rem) < 0.01) rem = 0
  return `${days}d ${rem}h`
}

const employeeItems = computed(() =>
  (props.employees || []).map(row => ({
    id: row.employee.id,
    title: row.employee.full_name,
    subtitle: `${row.employee.position || 'Personal'} · Disponible: ${row.balance?.available_hours ?? 0}h (${row.balance?.available_breakdown?.label || '0d 0h'})`,
    available_hours: Number(row.balance?.available_hours ?? 0),
    daily_ref: Number(row.balance?.daily_hours_reference ?? 8),
    raw: row,
  })),
)

const selectedRow = computed(() =>
  (props.employees || []).find(r => r.employee.id === form.value.employee_id) || null,
)

const currentBalance = computed(() => Number(selectedRow.value?.balance?.available_hours ?? 0))
const dailyRef = computed(() => Number(selectedRow.value?.balance?.daily_hours_reference ?? 8))

const dayExpectedHours = computed(() => {
  if (!form.value.movement_date) return 8
  const parts = form.value.movement_date.split('-').map(Number)
  if (parts.length !== 3) return 8
  const jsDay = new Date(parts[0], parts[1] - 1, parts[2]).getDay()
  const isoDay = jsDay === 0 ? 7 : jsDay
  const sch = (props.schedules || []).find(s => Number(s.day_of_week) === isoDay)
  return sch && Number(sch.expected_hours) > 0 ? Number(sch.expected_hours) : 8
})

const deltaHours = computed(() => {
  const h = Number(form.value.hours || 0)
  if (Number.isNaN(h) || h <= 0) return 0
  return form.value.direction === 'debit' ? -h : h
})

const resultingBalance = computed(() => {
  return Math.round((currentBalance.value + deltaHours.value) * 100) / 100
})

const isInsufficient = computed(() => {
  return form.value.direction === 'debit' && Number(form.value.hours || 0) > currentBalance.value + 0.001
})

const quickPresets = computed(() => [
  { label: '2h (Permiso)', hours: 2 },
  { label: '3h (Permiso)', hours: 3 },
  { label: '4h (Media jornada)', hours: 4 },
  { label: `Día completo (${dayExpectedHours.value}h)`, hours: dayExpectedHours.value },
])

const applyPreset = hours => {
  form.value.hours = hours
  if (!form.value.reason || form.value.reason.startsWith('Permiso personal') || form.value.reason === 'Día completo de vacaciones') {
    form.value.reason = hours >= dayExpectedHours.value
      ? 'Día completo de vacaciones'
      : `Permiso personal con cargo a vacaciones (${hours}h)`
  }
}

const initForm = () => {
  formError.value = ''
  form.value = {
    employee_id: props.initialEmployeeId || (props.employees?.[0]?.employee?.id ?? null),
    movement_date: getTodayStr(),
    direction: props.initialDirection || 'debit',
    hours: 2,
    reason: '',
    notes: '',
    link_to_attendance: true,
  }
}

watch(() => props.isDialogVisible, visible => {
  if (visible) initForm()
})

const close = () => emit('update:isDialogVisible', false)

const submit = async () => {
  formError.value = ''
  if (!form.value.employee_id) {
    formError.value = 'Selecciona un empleado.'
    return
  }
  if (!form.value.hours || Number(form.value.hours) <= 0) {
    formError.value = 'Ingresa una cantidad de horas mayor a 0.'
    return
  }
  if (isInsufficient.value) {
    formError.value = `Saldo insuficiente. Disponible actual: ${currentBalance.value}h.`
    return
  }
  if (!form.value.reason || !form.value.reason.trim()) {
    formError.value = 'Ingresa el motivo del movimiento.'
    return
  }

  saving.value = true
  try {
    const res = await $api('attendance-vacations/vacations/movements', {
      method: 'POST',
      body: {
        employee_id: form.value.employee_id,
        movement_date: form.value.movement_date,
        period_year: props.periodYear,
        direction: form.value.direction,
        hours: Number(form.value.hours),
        reason: form.value.reason.trim(),
        notes: form.value.notes?.trim() || null,
        link_to_attendance: form.value.direction === 'debit' ? Boolean(form.value.link_to_attendance) : false,
      },
    })

    showNotification(res.message || 'Movimiento registrado correctamente', 'success')
    if (res.data?.balance_warning?.message) {
      showNotification(res.data.balance_warning.message, res.data.balance_warning.level === 'error' ? 'error' : 'warning')
    }
    emit('saved', res.data)
    close()
  } catch (err) {
    formError.value = err?.data?.message || 'No se pudo registrar el movimiento de vacaciones.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <VDialog
    scrollable
    :model-value="isDialogVisible"
    max-width="640"
    persistent
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <!-- Header Banner unificado con el sistema -->
      <div :class="form.direction === 'debit' ? 'custom-dialog-header-primary' : 'custom-dialog-header-success'">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon :icon="form.direction === 'debit' ? 'ri-time-line' : 'ri-add-circle-line'" />
        </div>
        <h3 class="custom-dialog-title">
          {{ form.direction === 'debit' ? 'Descontar Horas de Vacaciones' : 'Acreditar / Ajustar Bolsa' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Período {{ periodYear }} · Bolsa base 80h (10 días × 8h)
        </p>
      </div>

      <VCardText class="pa-5">
        <VAlert v-if="formError" type="error" variant="tonal" density="compact" class="mb-4 rounded-lg" closable @click:close="formError = ''">
          {{ formError }}
        </VAlert>

        <!-- Selector de tipo de operación -->
        <div class="mode-switcher d-flex gap-2 pa-1 rounded-xl mb-4">
          <VBtn
            :variant="form.direction === 'debit' ? 'elevated' : 'text'"
            :color="form.direction === 'debit' ? 'primary' : 'secondary'"
            class="flex-grow-1 rounded-lg font-weight-semibold"
            size="small"
            height="36"
            prepend-icon="ri-subtract-line"
            @click="form.direction = 'debit'"
          >
            Descontar (Permiso / Día)
          </VBtn>
          <VBtn
            :variant="form.direction === 'credit' ? 'elevated' : 'text'"
            :color="form.direction === 'credit' ? 'success' : 'secondary'"
            class="flex-grow-1 rounded-lg font-weight-semibold"
            size="small"
            height="36"
            prepend-icon="ri-add-line"
            @click="form.direction = 'credit'"
          >
            Acreditar / Ajuste (+)
          </VBtn>
        </div>

        <VRow dense class="mb-3">
          <VCol cols="12" md="7">
            <VAutocomplete
              v-model="form.employee_id"
              :items="employeeItems"
              item-title="title"
              item-value="id"
              label="Empleado"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-user-3-line"
              color="primary"
              hide-details="auto"
            >
              <template #item="{ props: itemProps, item }">
                <VListItem v-bind="itemProps" :subtitle="item.raw.subtitle" />
              </template>
            </VAutocomplete>
          </VCol>
          <VCol cols="12" md="5">
            <VTextField
              v-model="form.movement_date"
              type="date"
              label="Fecha"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-calendar-line"
              color="primary"
              hide-details="auto"
            />
          </VCol>
        </VRow>

        <!-- Accesos rápidos para débito -->
        <div v-if="form.direction === 'debit'" class="mb-4">
          <div class="text-caption font-weight-semibold text-medium-emphasis mb-2">
            Selección rápida de horas:
          </div>
          <div class="d-flex align-center gap-2 flex-wrap">
            <VChip
              v-for="preset in quickPresets"
              :key="preset.label"
              size="small"
              color="primary"
              :variant="Number(form.hours) === preset.hours ? 'elevated' : 'tonal'"
              class="cursor-pointer font-weight-semibold"
              @click="applyPreset(preset.hours)"
            >
              {{ preset.label }}
            </VChip>
          </div>
        </div>

        <VRow dense class="mb-4">
          <VCol cols="12" sm="3">
            <VTextField
              v-model.number="form.hours"
              type="number"
              step="0.5"
              min="0.5"
              label="Horas"
              suffix="h"
              variant="outlined"
              density="comfortable"
              color="primary"
              hide-details="auto"
              :error="isInsufficient"
            />
          </VCol>
          <VCol cols="12" sm="9">
            <VTextField
              v-model="form.reason"
              label="Motivo *"
              :placeholder="form.direction === 'debit' ? 'Ej: Permiso médico, trámite personal, día libre...' : 'Ej: Horas compensatorias, saldo arrastrado...'"
              variant="outlined"
              density="comfortable"
              color="primary"
              hide-details="auto"
            />
          </VCol>
        </VRow>

        <!-- Vista previa Antes -> Después -->
        <div class="balance-preview-box pa-4 rounded-xl mb-4">
          <div class="text-caption font-weight-bold text-uppercase text-primary mb-3 d-flex align-center gap-1.5">
            <VIcon icon="ri-scales-3-line" size="15" />
            <span>Vista Previa de Bolsa de Vacaciones</span>
          </div>
          <div class="d-flex align-center justify-space-between text-center gap-2">
            <div class="flex-grow-1">
              <div class="text-caption text-medium-emphasis">Saldo Actual</div>
              <div class="text-h6 font-weight-bold text-high-emphasis">{{ currentBalance }}h</div>
              <div class="text-caption text-medium-emphasis">{{ formatDaysHours(currentBalance, dailyRef) }}</div>
            </div>

            <VIcon icon="ri-arrow-right-s-line" size="20" class="text-disabled flex-shrink-0" />

            <div class="flex-grow-1">
              <div class="text-caption text-medium-emphasis mb-1">Movimiento</div>
              <VChip
                size="small"
                :color="form.direction === 'debit' ? 'primary' : 'success'"
                variant="tonal"
                class="font-weight-bold"
              >
                {{ form.direction === 'debit' ? '-' : '+' }}{{ Number(form.hours || 0) }}h
              </VChip>
            </div>

            <VIcon icon="ri-arrow-right-s-line" size="20" class="text-disabled flex-shrink-0" />

            <div class="flex-grow-1">
              <div class="text-caption text-medium-emphasis">Saldo Resultante</div>
              <div
                class="text-h6 font-weight-bold"
                :class="isInsufficient ? 'text-error' : resultingBalance <= 0 ? 'text-error' : resultingBalance <= 8 ? 'text-warning' : 'text-success'"
              >
                {{ resultingBalance }}h
              </div>
              <div class="text-caption text-medium-emphasis">
                {{ resultingBalance >= 0 ? formatDaysHours(resultingBalance, dailyRef) : 'Saldo insuficiente' }}
              </div>
            </div>
          </div>
        </div>

        <VAlert v-if="isInsufficient" type="error" variant="tonal" density="compact" class="mb-3 rounded-lg">
          No puedes descontar <strong>{{ form.hours }}h</strong> porque el empleado solo dispone de <strong>{{ currentBalance }}h</strong>.
        </VAlert>
        <VAlert v-else-if="form.direction === 'debit' && resultingBalance <= 0 && Number(form.hours) > 0" type="warning" variant="tonal" density="compact" class="mb-3 rounded-lg">
          Atención: este movimiento dejará la bolsa de vacaciones del empleado en <strong>0.00h disponibles</strong>.
        </VAlert>

        <VCheckbox
          v-if="form.direction === 'debit'"
          v-model="form.link_to_attendance"
          density="compact"
          color="primary"
          hide-details
          class="mb-4"
        >
          <template #label>
            <span class="text-body-2 text-high-emphasis">
              Cruzar automáticamente con la asistencia de esta fecha
              <span class="text-caption text-medium-emphasis">(cubre la jornada sin marcar falta injustificada)</span>
            </span>
          </template>
        </VCheckbox>

        <VTextarea
          v-model="form.notes"
          label="Observaciones adicionales (opcional)"
          rows="2"
          variant="outlined"
          density="compact"
          color="primary"
          hide-details="auto"
        />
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
          Cancelar
        </VBtn>
        <VBtn
          :color="form.direction === 'debit' ? 'primary' : 'success'"
          variant="elevated"
          :loading="saving"
          :disabled="isInsufficient"
          prepend-icon="ri-check-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          {{ form.direction === 'debit' ? 'Confirmar Descuento' : 'Registrar Crédito' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style scoped>
.mode-switcher {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-border-color), 0.14);
}

.balance-preview-box {
  background: rgba(115, 103, 240, 0.055);
  border: 1px solid rgba(115, 103, 240, 0.18);
}

.cursor-pointer {
  cursor: pointer;
}
</style>
