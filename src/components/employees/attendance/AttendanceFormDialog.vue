<script setup>
import { ref, computed, watch } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: { type: Boolean, default: false },
  employees: { type: Array, default: () => [] },
  schedules: { type: Array, default: () => [] },
  initialEmployeeId: { type: Number, default: null },
  initialDate: { type: String, default: '' },
  attendanceToEdit: { type: Object, default: null },
})

const emit = defineEmits(['update:isDialogVisible', 'saved'])
const { showNotification } = useGlobalToast()

const saving = ref(false)
const formError = ref('')
const dailyAvailability = ref(null)

const getTodayStr = () => {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const form = ref({
  employee_id: null,
  attendance_date: getTodayStr(),
  check_in: '08:00',
  lunch_out: '',
  lunch_in: '',
  check_out: '17:00',
  expected_hours: 8,
  vacation_hours_used: 0,
  status: '',
  vacation_reason: '',
  notes: '',
})

const statusItems = [
  { title: 'Automático (según horas y cruce)', value: '' },
  { title: 'Presente', value: 'presente' },
  { title: 'Vacaciones parciales', value: 'vacaciones_parciales' },
  { title: 'Vacaciones completas', value: 'vacaciones_completas' },
  { title: 'Falta', value: 'falta' },
  { title: 'Justificado', value: 'justificado' },
]

const employeeItems = computed(() =>
  (props.employees || []).map(row => ({
    id: row.employee.id,
    title: row.employee.full_name,
    subtitle: `${row.employee.position || 'Personal'} · CI: ${row.employee.identification || '—'}`,
    available_hours: Number(row.balance?.available_hours ?? 0),
    available_label: row.balance?.available_breakdown?.label || '0d 0h',
    raw: row,
  })),
)

const selectedEmployeeRow = computed(() =>
  (props.employees || []).find(r => r.employee.id === form.value.employee_id) || null,
)

const previousVacationHours = computed(() => {
  if (!props.attendanceToEdit) return 0
  if (props.attendanceToEdit.employee_id !== form.value.employee_id) return 0
  if (props.attendanceToEdit.attendance_date !== form.value.attendance_date) return 0
  return Number(props.attendanceToEdit.vacation_hours_used || 0)
})

const effectiveAvailableHours = computed(() => {
  const base = Number(selectedEmployeeRow.value?.balance?.available_hours ?? 0)
  return Math.round((base + previousVacationHours.value) * 100) / 100
})

const scheduleForSelectedDate = computed(() => {
  if (!form.value.attendance_date) return null
  const parts = form.value.attendance_date.split('-').map(Number)
  if (parts.length !== 3) return null
  const jsDay = new Date(parts[0], parts[1] - 1, parts[2]).getDay()
  const isoDay = jsDay === 0 ? 7 : jsDay
  return (props.schedules || []).find(s => Number(s.day_of_week) === isoDay) || null
})

const parseTimeToMinutes = t => {
  if (!t || !t.includes(':')) return null
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

const previewWorkedHours = computed(() => {
  if (form.value.status === 'falta' || form.value.status === 'vacaciones_completas') return 0
  const inMin = parseTimeToMinutes(form.value.check_in)
  const outMin = parseTimeToMinutes(form.value.check_out)
  if (inMin === null || outMin === null || outMin <= inMin) return 0
  const total = outMin - inMin
  const lo = parseTimeToMinutes(form.value.lunch_out)
  const li = parseTimeToMinutes(form.value.lunch_in)
  let lunchDeduct = 0
  if (lo !== null && li !== null && li > lo) {
    lunchDeduct = li - lo
  } else if (total > 300 && scheduleForSelectedDate.value?.lunch_minutes) {
    lunchDeduct = Number(scheduleForSelectedDate.value.lunch_minutes || 0)
  }
  return Math.round((Math.max(0, total - lunchDeduct) / 60) * 100) / 100
})

const previewLateMinutes = computed(() => {
  if (form.value.status === 'falta' || form.value.status === 'justificado' || form.value.status === 'vacaciones_completas') return 0
  const sch = scheduleForSelectedDate.value
  if (!sch || !sch.is_working_day || !sch.start_time) return 0
  const inMin = parseTimeToMinutes(form.value.check_in)
  const expectedMin = parseTimeToMinutes(sch.start_time)
  if (inMin === null || expectedMin === null) return 0
  const tol = Number(sch.late_tolerance_minutes || 0)
  if (inMin <= expectedMin + tol) return 0
  const vac = Number(form.value.vacation_hours_used || 0)
  const exp = Number(form.value.expected_hours || 0)
  if (vac > 0 && previewWorkedHours.value + vac + 0.01 >= exp) return 0
  return inMin - expectedMin
})

const previewCoveredHours = computed(() => {
  return Math.round((previewWorkedHours.value + Number(form.value.vacation_hours_used || 0)) * 100) / 100
})

const isShiftCovered = computed(() => {
  const exp = Number(form.value.expected_hours || 0)
  if (exp <= 0 || form.value.status === 'justificado') return true
  return previewCoveredHours.value + 0.01 >= exp
})

const balanceAfterPreview = computed(() => {
  return Math.round((effectiveAvailableHours.value - Number(form.value.vacation_hours_used || 0)) * 100) / 100
})

const exceedsBalance = computed(() => {
  return Number(form.value.vacation_hours_used || 0) > effectiveAvailableHours.value + 0.001
})

const remainingDailyVacHours = computed(() => {
  if (!dailyAvailability.value) return Number(form.value.expected_hours || 0)
  if (!dailyAvailability.value.is_working_day) return 0
  return Math.max(0, Number(dailyAvailability.value.remaining_hours ?? 0))
})

const registeredDailyHours = computed(() => Number(dailyAvailability.value?.registered_hours ?? 0))
const canRegisterFullDay = computed(() => dailyAvailability.value ? Boolean(dailyAvailability.value.can_register_full_day) : true)

const dailyCapErrorMessage = computed(() => {
  const vac = Number(form.value.vacation_hours_used || 0)
  if (vac <= 0) return ''
  if (dailyAvailability.value && !dailyAvailability.value.is_working_day) {
    return `${dailyAvailability.value.day_name} (${form.value.attendance_date}) es un día no laborable (0h); no se pueden descontar vacaciones en esa fecha.`
  }
  if (form.value.status === 'vacaciones_completas' && !canRegisterFullDay.value) {
    return `No se puede registrar día completo: ya existen ${registeredDailyHours.value}h registradas el ${form.value.attendance_date} (máximo adicional: ${remainingDailyVacHours.value}h).`
  }
  if (vac > remainingDailyVacHours.value + 0.001) {
    return registeredDailyHours.value > 0
      ? `El empleado ya tiene ${registeredDailyHours.value}h registradas el ${form.value.attendance_date}; solo puede aplicar hasta ${remainingDailyVacHours.value}h adicionales.`
      : `La jornada máxima del día es ${dailyAvailability.value?.expected_hours ?? form.value.expected_hours}h; no puedes aplicar ${vac}h.`
  }
  return ''
})

const exceedsDailyCap = computed(() => Boolean(dailyCapErrorMessage.value))

const fetchDailyAvailability = async () => {
  if (!props.isDialogVisible || !form.value.employee_id || !form.value.attendance_date) {
    dailyAvailability.value = null
    return
  }
  try {
    const params = {
      employee_id: form.value.employee_id,
      date: form.value.attendance_date,
    }
    if (props.attendanceToEdit?.id) {
      params.exclude_attendance_id = props.attendanceToEdit.id
    }
    const res = await $api('attendance-vacations/daily-availability', { params })
    dailyAvailability.value = res.data || null
  } catch {
    dailyAvailability.value = null
  }
}

const applyScheduleDefaults = (onlyExpected = false) => {
  const sch = scheduleForSelectedDate.value
  if (!sch) return
  form.value.expected_hours = Number(sch.expected_hours ?? 8)
  if (!onlyExpected) {
    if (sch.is_working_day) {
      form.value.check_in = sch.start_time || '08:00'
      form.value.check_out = sch.end_time || '17:00'
    } else {
      form.value.check_in = ''
      form.value.check_out = ''
    }
  }
}

const applyQuickVacationHours = hours => {
  const exp = Number(form.value.expected_hours || 8)
  const val = hours === 'full' ? (exp > 0 ? exp : 8) : Number(hours)
  form.value.vacation_hours_used = val
  if (hours === 'full') {
    form.value.check_in = ''
    form.value.lunch_out = ''
    form.value.lunch_in = ''
    form.value.check_out = ''
    form.value.status = 'vacaciones_completas'
  } else if (val > 0) {
    if (!form.value.check_in && scheduleForSelectedDate.value?.start_time) {
      form.value.check_in = scheduleForSelectedDate.value.start_time
      form.value.check_out = scheduleForSelectedDate.value.end_time || ''
    }
    form.value.status = ''
  } else {
    form.value.status = ''
  }
}

const initForm = () => {
  formError.value = ''
  if (props.attendanceToEdit) {
    const a = props.attendanceToEdit
    form.value = {
      employee_id: a.employee_id,
      attendance_date: a.attendance_date || getTodayStr(),
      check_in: a.check_in || '',
      lunch_out: a.lunch_out || '',
      lunch_in: a.lunch_in || '',
      check_out: a.check_out || '',
      expected_hours: Number(a.expected_hours ?? 8),
      vacation_hours_used: Number(a.vacation_hours_used ?? 0),
      status: a.status || '',
      vacation_reason: '',
      notes: a.notes || '',
    }
    return
  }

  form.value = {
    employee_id: props.initialEmployeeId || (props.employees?.[0]?.employee?.id ?? null),
    attendance_date: props.initialDate || getTodayStr(),
    check_in: '08:00',
    lunch_out: '',
    lunch_in: '',
    check_out: '17:00',
    expected_hours: 8,
    vacation_hours_used: 0,
    status: '',
    vacation_reason: '',
    notes: '',
  }
  applyScheduleDefaults(false)
}

watch(() => props.isDialogVisible, visible => {
  if (visible) {
    initForm()
    fetchDailyAvailability()
  }
})

watch(() => [form.value.employee_id, form.value.attendance_date], () => {
  if (!props.isDialogVisible) return
  fetchDailyAvailability()
})

watch(() => form.value.attendance_date, (newVal, oldVal) => {
  if (!props.isDialogVisible || !newVal || newVal === oldVal) return
  if (props.attendanceToEdit && newVal === props.attendanceToEdit.attendance_date) return
  applyScheduleDefaults(false)
})

watch(() => form.value.status, newStatus => {
  if (newStatus === 'falta' || newStatus === 'justificado') {
    form.value.check_in = ''
    form.value.lunch_out = ''
    form.value.lunch_in = ''
    form.value.check_out = ''
    form.value.vacation_hours_used = 0
  } else if (newStatus === 'vacaciones_completas') {
    const exp = Number(form.value.expected_hours || 8)
    form.value.check_in = ''
    form.value.lunch_out = ''
    form.value.lunch_in = ''
    form.value.check_out = ''
    form.value.vacation_hours_used = exp > 0 ? exp : 8
  }
})

const close = () => {
  emit('update:isDialogVisible', false)
}

const submit = async () => {
  formError.value = ''
  if (!form.value.employee_id) {
    formError.value = 'Selecciona un empleado.'
    return
  }
  if (!form.value.attendance_date) {
    formError.value = 'Selecciona la fecha de asistencia.'
    return
  }
  if (exceedsDailyCap.value) {
    formError.value = dailyCapErrorMessage.value
    return
  }
  if (exceedsBalance.value) {
    formError.value = `Las horas de vacaciones (${form.value.vacation_hours_used}h) superan el saldo disponible (${effectiveAvailableHours.value}h).`
    return
  }

  saving.value = true
  try {
    const payload = {
      employee_id: form.value.employee_id,
      attendance_date: form.value.attendance_date,
      check_in: form.value.check_in || null,
      lunch_out: form.value.lunch_out || null,
      lunch_in: form.value.lunch_in || null,
      check_out: form.value.check_out || null,
      expected_hours: Number(form.value.expected_hours || 0),
      vacation_hours_used: Number(form.value.vacation_hours_used || 0),
      status: form.value.status || null,
      vacation_reason: form.value.vacation_reason || null,
      notes: form.value.notes || null,
    }

    const res = await $api('attendance-vacations/attendances', {
      method: 'POST',
      body: payload,
    })

    showNotification(res.message || 'Asistencia guardada correctamente', 'success')
    if (res.data?.balance_warning?.message) {
      showNotification(res.data.balance_warning.message, res.data.balance_warning.level === 'error' ? 'error' : 'warning')
    }

    emit('saved', res.data)
    close()
  } catch (err) {
    formError.value = err?.data?.message || 'No se pudo guardar el registro de asistencia.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <VDialog
    scrollable
    :model-value="isDialogVisible"
    max-width="720"
    persistent
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <!-- Header Banner Primary (estilo unificado del sistema) -->
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-calendar-check-line" />
        </div>
        <h3 class="custom-dialog-title">
          {{ attendanceToEdit ? 'Editar Asistencia Diaria' : 'Registrar Asistencia Diaria' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Control de horario, atrasos y cruce automático con horas de vacaciones
        </p>
      </div>

      <VCardText class="pa-5">
        <VAlert v-if="formError" type="error" variant="tonal" density="compact" class="mb-4 rounded-lg" closable @click:close="formError = ''">
          {{ formError }}
        </VAlert>

        <VRow dense>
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
              :disabled="Boolean(attendanceToEdit)"
              hide-details="auto"
            >
              <template #item="{ props: itemProps, item }">
                <VListItem v-bind="itemProps" :subtitle="item.raw.subtitle">
                  <template #append>
                    <VChip
                      size="x-small"
                      :color="item.raw.available_hours <= 0 ? 'error' : item.raw.available_hours <= 8 ? 'warning' : 'success'"
                      variant="tonal"
                      class="font-weight-bold"
                    >
                      {{ item.raw.available_hours }}h
                    </VChip>
                  </template>
                </VListItem>
              </template>
            </VAutocomplete>
          </VCol>

          <VCol cols="12" md="5">
            <VTextField
              v-model="form.attendance_date"
              type="date"
              label="Fecha"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-calendar-line"
              color="primary"
              :disabled="Boolean(attendanceToEdit)"
              hide-details="auto"
            />
          </VCol>
        </VRow>

        <!-- Referencia de jornada del día -->
        <div
          v-if="scheduleForSelectedDate"
          class="attendance-info-strip d-flex align-center justify-space-between flex-wrap gap-2 mt-3 mb-4 px-3.5 py-2.5 rounded-xl text-caption"
        >
          <div class="d-flex align-center gap-2">
            <VIcon icon="ri-time-line" size="16" color="primary" />
            <span class="font-weight-bold text-high-emphasis">{{ scheduleForSelectedDate.day_name }}:</span>
            <span v-if="scheduleForSelectedDate.is_working_day" class="text-medium-emphasis">
              {{ scheduleForSelectedDate.start_time }} – {{ scheduleForSelectedDate.end_time }}
              (Almuerzo {{ scheduleForSelectedDate.lunch_minutes }} min · Jornada {{ scheduleForSelectedDate.expected_hours }}h)
            </span>
            <span v-else class="text-medium-emphasis">Día no laborable (0h esperadas)</span>
          </div>
          <div v-if="selectedEmployeeRow" class="d-flex align-center gap-1.5">
            <span class="text-medium-emphasis">Disponible:</span>
            <VChip
              size="x-small"
              :color="effectiveAvailableHours <= 0 ? 'error' : effectiveAvailableHours <= 8 ? 'warning' : 'success'"
              variant="tonal"
              class="font-weight-bold"
            >
              {{ effectiveAvailableHours }}h ({{ selectedEmployeeRow.balance?.available_breakdown?.label }})
            </VChip>
          </div>
        </div>

        <!-- Horarios de marcación -->
        <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2">
          Marcación de Jornada
        </div>
        <VRow dense class="mb-4">
          <VCol cols="6" sm="3">
            <VTextField
              v-model="form.check_in"
              type="time"
              label="Entrada"
              variant="outlined"
              density="compact"
              color="primary"
              hide-details="auto"
            />
          </VCol>
          <VCol cols="6" sm="3">
            <VTextField
              v-model="form.lunch_out"
              type="time"
              label="Sal. Almuerzo"
              variant="outlined"
              density="compact"
              color="primary"
              hide-details="auto"
            />
          </VCol>
          <VCol cols="6" sm="3">
            <VTextField
              v-model="form.lunch_in"
              type="time"
              label="Reg. Almuerzo"
              variant="outlined"
              density="compact"
              color="primary"
              hide-details="auto"
            />
          </VCol>
          <VCol cols="6" sm="3">
            <VTextField
              v-model="form.check_out"
              type="time"
              label="Salida"
              variant="outlined"
              density="compact"
              color="primary"
              hide-details="auto"
            />
          </VCol>
        </VRow>

        <!-- Cruce con vacaciones -->
        <div class="pa-3.5 rounded-xl border mb-4 bg-surface">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-3">
            <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">
              Cruce con Bolsa de Vacaciones
            </div>
            <div class="d-flex align-center gap-1.5 flex-wrap">
              <VChip
                size="x-small"
                :variant="Number(form.vacation_hours_used) === 0 ? 'elevated' : 'tonal'"
                color="primary"
                class="cursor-pointer font-weight-semibold"
                @click="applyQuickVacationHours(0)"
              >
                0h
              </VChip>
              <VChip
                size="x-small"
                :variant="Number(form.vacation_hours_used) === 2 ? 'elevated' : 'tonal'"
                color="primary"
                class="cursor-pointer font-weight-semibold"
                @click="applyQuickVacationHours(2)"
              >
                2h
              </VChip>
              <VChip
                size="x-small"
                :variant="Number(form.vacation_hours_used) === 3 ? 'elevated' : 'tonal'"
                color="primary"
                class="cursor-pointer font-weight-semibold"
                @click="applyQuickVacationHours(3)"
              >
                3h
              </VChip>
              <VChip
                size="x-small"
                :variant="Number(form.vacation_hours_used) === 4 ? 'elevated' : 'tonal'"
                color="primary"
                class="cursor-pointer font-weight-semibold"
                @click="applyQuickVacationHours(4)"
              >
                4h
              </VChip>
              <VChip
                size="x-small"
                :variant="form.status === 'vacaciones_completas' ? 'elevated' : 'tonal'"
                color="info"
                :disabled="!canRegisterFullDay"
                class="cursor-pointer font-weight-semibold"
                @click="canRegisterFullDay && applyQuickVacationHours('full')"
              >
                Día completo ({{ form.expected_hours || 8 }}h)
              </VChip>
            </div>
          </div>

          <div
            v-if="registeredDailyHours > 0"
            class="text-caption text-warning font-weight-medium mb-2"
          >
            Ya tiene {{ registeredDailyHours }}h registradas el {{ form.attendance_date }} (máximo adicional permitido hoy: {{ remainingDailyVacHours }}h).
          </div>

          <VRow dense>
            <VCol cols="6" sm="4">
              <VTextField
                v-model.number="form.vacation_hours_used"
                type="number"
                step="0.5"
                min="0"
                :max="effectiveAvailableHours"
                label="Horas vacaciones"
                suffix="h"
                variant="outlined"
                density="compact"
                color="primary"
                hide-details="auto"
                :error="exceedsBalance"
              />
            </VCol>
            <VCol cols="6" sm="3">
              <VTextField
                v-model.number="form.expected_hours"
                type="number"
                step="0.5"
                min="0"
                max="24"
                label="Jornada esp."
                suffix="h"
                variant="outlined"
                density="compact"
                color="primary"
                hide-details="auto"
              />
            </VCol>
            <VCol cols="12" sm="5">
              <VSelect
                v-model="form.status"
                :items="statusItems"
                item-title="title"
                item-value="value"
                label="Estado"
                variant="outlined"
                density="compact"
                color="primary"
                hide-details="auto"
              />
            </VCol>
          </VRow>

          <VTextField
            v-if="Number(form.vacation_hours_used) > 0"
            v-model="form.vacation_reason"
            label="Motivo del permiso / vacaciones"
            placeholder="Ej: Permiso médico, trámite personal, día de vacaciones..."
            variant="outlined"
            density="compact"
            color="primary"
            class="mt-3"
            hide-details="auto"
          />

          <VAlert
            v-if="exceedsDailyCap"
            type="error"
            variant="tonal"
            density="compact"
            class="mt-3 rounded-lg"
          >
            {{ dailyCapErrorMessage }}
          </VAlert>
          <VAlert
            v-if="exceedsBalance"
            type="error"
            variant="tonal"
            density="compact"
            class="mt-3 rounded-lg"
          >
            Saldo insuficiente: el empleado tiene <strong>{{ effectiveAvailableHours }}h</strong> disponibles.
          </VAlert>
          <VAlert
            v-else-if="Number(form.vacation_hours_used) > 0 && balanceAfterPreview <= 0"
            type="warning"
            variant="tonal"
            density="compact"
            class="mt-3 rounded-lg"
          >
            Con este registro el saldo del empleado quedará en <strong>0.00h disponibles</strong>.
          </VAlert>
        </div>

        <!-- Resumen en vivo -->
        <VRow dense class="mb-4">
          <VCol cols="4">
            <div class="attendance-preview-tile pa-2.5 rounded-xl text-center">
              <div class="text-caption text-medium-emphasis">Trabajadas</div>
              <div class="text-subtitle-1 font-weight-bold text-primary">{{ previewWorkedHours }}h</div>
            </div>
          </VCol>
          <VCol cols="4">
            <div class="attendance-preview-tile pa-2.5 rounded-xl text-center">
              <div class="text-caption text-medium-emphasis">Cobertura Jornada</div>
              <div class="text-subtitle-1 font-weight-bold" :class="isShiftCovered ? 'text-success' : 'text-warning'">
                {{ previewCoveredHours }}h / {{ form.expected_hours }}h
              </div>
            </div>
          </VCol>
          <VCol cols="4">
            <div class="attendance-preview-tile pa-2.5 rounded-xl text-center">
              <div class="text-caption text-medium-emphasis">Atraso</div>
              <div class="text-subtitle-1 font-weight-bold" :class="previewLateMinutes > 0 ? 'text-error' : 'text-medium-emphasis'">
                {{ previewLateMinutes }} min
              </div>
            </div>
          </VCol>
        </VRow>

        <VTextarea
          v-model="form.notes"
          label="Observaciones (opcional)"
          rows="2"
          variant="outlined"
          density="compact"
          color="primary"
          hide-details="auto"
          placeholder="Notas adicionales sobre la jornada..."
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
          color="primary"
          variant="elevated"
          :loading="saving"
          :disabled="exceedsBalance || exceedsDailyCap"
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          {{ attendanceToEdit ? 'Actualizar Asistencia' : 'Guardar Asistencia' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style scoped>
.attendance-info-strip {
  background: rgba(115, 103, 240, 0.06);
  border: 1px solid rgba(115, 103, 240, 0.16);
}

.attendance-preview-tile {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-border-color), 0.14);
}

.cursor-pointer {
  cursor: pointer;
}
</style>
