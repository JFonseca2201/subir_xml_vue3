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
  initialNoveltyType: { type: String, default: 'permiso_vacaciones_horas' },
  noveltyToEdit: { type: Object, default: null },
})

const emit = defineEmits(['update:isDialogVisible', 'saved'])
const { showNotification } = useGlobalToast()

const isEditMode = computed(() => Boolean(props.noveltyToEdit?.id))

const saving = ref(false)
const formError = ref('')
const voucherFiles = ref(null)
const loadingDailyAvailability = ref(false)
const dailyAvailability = ref(null)

const getTodayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const form = ref({
  employee_id: null,
  novelty_date: getTodayStr(),
  novelty_type: 'permiso_vacaciones_horas',
  entry_mode: 'time_range', // time_range | hours | full_day
  start_time: '08:00',
  end_time: '10:00',
  hours: 2,
  deduct_lunch: false,
  has_voucher: false,
  voucher_reference: '',
  reason: '',
  notes: '',
})

const noveltyTypes = [
  {
    value: 'permiso_vacaciones_horas',
    title: 'Permiso / Vacaciones por horas',
    badge: 'Descuenta de 80h',
    badgeColor: 'primary',
    icon: 'ri-time-line',
    deducts: true,
    credits: false,
  },
  {
    value: 'vacaciones_dia_completo',
    title: 'Vacaciones día completo',
    badge: 'Descuenta jornada',
    badgeColor: 'primary',
    icon: 'ri-sun-line',
    deducts: true,
    credits: false,
  },
  {
    value: 'enfermedad_comprobante',
    title: 'Enfermedad / Certificado médico',
    badge: 'NO descuenta 80h',
    badgeColor: 'info',
    icon: 'ri-hospital-line',
    deducts: false,
    credits: false,
  },
  {
    value: 'calamidad_justificada',
    title: 'Calamidad / Permiso justificado',
    badge: 'NO descuenta 80h',
    badgeColor: 'info',
    icon: 'ri-shield-check-line',
    deducts: false,
    credits: false,
  },
  {
    value: 'permiso_sin_goce',
    title: 'Permiso sin goce de sueldo',
    badge: 'NO descuenta 80h',
    badgeColor: 'secondary',
    icon: 'ri-user-unfollow-line',
    deducts: false,
    credits: false,
  },
  {
    value: 'falta_injustificada',
    title: 'Falta injustificada',
    badge: 'NO descuenta 80h',
    badgeColor: 'error',
    icon: 'ri-close-circle-line',
    deducts: false,
    credits: false,
  },
  {
    value: 'credito_ajuste_vacaciones',
    title: 'Crédito / Ajuste a bolsa (+)',
    badge: 'Suma horas (+)',
    badgeColor: 'success',
    icon: 'ri-add-circle-line',
    deducts: false,
    credits: true,
  },
]

const selectedTypeMeta = computed(() =>
  noveltyTypes.find(t => t.value === form.value.novelty_type) || noveltyTypes[0],
)

const headerClass = computed(() => {
  if (selectedTypeMeta.value.credits) return 'custom-dialog-header-success'
  if (form.value.novelty_type === 'enfermedad_comprobante' || form.value.novelty_type === 'calamidad_justificada') return 'custom-dialog-header-info'
  if (form.value.novelty_type === 'falta_injustificada') return 'custom-dialog-header-danger'
  if (form.value.novelty_type === 'permiso_sin_goce') return 'custom-dialog-header-secondary'
  return 'custom-dialog-header-primary'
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
  })),
)

const selectedRow = computed(() =>
  (props.employees || []).find(r => r.employee.id === form.value.employee_id) || null,
)

const currentBalance = computed(() => Number(selectedRow.value?.balance?.available_hours ?? 0))
const dailyRef = computed(() => Number(selectedRow.value?.balance?.daily_hours_reference ?? 8))

// Al editar una novedad que ya había descontado o acreditado horas en este período,
// calculamos el saldo base efectivo antes de aplicar el nuevo valor.
const effectiveBaseBalance = computed(() => {
  const base = currentBalance.value
  const editNov = props.noveltyToEdit
  if (!editNov || editNov.employee_id !== form.value.employee_id) return base
  const editYear = Number(editNov.period_year || props.periodYear)
  const formYear = form.value.novelty_date ? Number(form.value.novelty_date.slice(0, 4)) : props.periodYear
  if (editYear !== formYear) return base
  if (editNov.deducts_vacation) {
    return Math.round((base + Number(editNov.hours || 0)) * 100) / 100
  }
  if (editNov.credits_vacation) {
    return Math.max(0, Math.round((base - Number(editNov.hours || 0)) * 100) / 100)
  }
  return base
})

const scheduleForDate = computed(() => {
  if (!form.value.novelty_date) return null
  const parts = form.value.novelty_date.split('-').map(Number)
  if (parts.length !== 3) return null
  const jsDay = new Date(parts[0], parts[1] - 1, parts[2]).getDay()
  const isoDay = jsDay === 0 ? 7 : jsDay
  return (props.schedules || []).find(s => Number(s.day_of_week) === isoDay) || null
})

const dayExpectedHours = computed(() => {
  if (dailyAvailability.value) {
    return dailyAvailability.value.is_working_day ? Number(dailyAvailability.value.expected_hours || 0) : 0
  }
  const sch = scheduleForDate.value
  return sch && sch.is_working_day ? Number(sch.expected_hours || 0) : 0
})

const isWorkingDaySelected = computed(() => {
  if (dailyAvailability.value) return Boolean(dailyAvailability.value.is_working_day) && Number(dailyAvailability.value.expected_hours || 0) > 0
  const sch = scheduleForDate.value
  return sch ? (Boolean(sch.is_working_day) && Number(sch.expected_hours || 0) > 0) : true
})

const registeredDailyHours = computed(() => Number(dailyAvailability.value?.registered_hours ?? 0))

const remainingDailyHours = computed(() => {
  if (!isWorkingDaySelected.value) return 0
  if (dailyAvailability.value) return Math.max(0, Number(dailyAvailability.value.remaining_hours ?? 0))
  return dayExpectedHours.value
})

const canRegisterFullDay = computed(() => {
  if (!isWorkingDaySelected.value) return false
  if (dailyAvailability.value) return Boolean(dailyAvailability.value.can_register_full_day)
  return true
})

const isFullDaySelected = computed(() =>
  form.value.novelty_type === 'vacaciones_dia_completo' || form.value.entry_mode === 'full_day',
)

const dailyCapErrorMessage = computed(() => {
  if (selectedTypeMeta.value.credits) return ''
  const dateLabel = form.value.novelty_date || 'esta fecha'
  const dayName = dailyAvailability.value?.day_name || scheduleForDate.value?.day_name || 'Este día'

  if (!isWorkingDaySelected.value) {
    return `${dayName} (${dateLabel}) es un día no laborable (0h esperadas); no se pueden registrar novedades ni permisos en esa fecha.`
  }
  if (isFullDaySelected.value && !canRegisterFullDay.value) {
    return remainingDailyHours.value > 0
      ? `No se puede registrar día completo el ${dateLabel}: el empleado ya tiene ${registeredDailyHours.value}h registradas ese día (máximo adicional: ${remainingDailyHours.value}h).`
      : `El empleado ya completó las ${dayExpectedHours.value}h permitidas el ${dateLabel}.`
  }
  if (calculatedHours.value > remainingDailyHours.value + 0.001) {
    if (registeredDailyHours.value <= 0) {
      return `La jornada máxima de ${dayName} (${dateLabel}) es de ${dayExpectedHours.value}h; no puedes registrar ${calculatedHours.value}h.`
    }
    if (remainingDailyHours.value <= 0) {
      return `El empleado ya completó la jornada máxima de ${dayExpectedHours.value}h el ${dateLabel}; no puede registrar más horas ese día.`
    }
    return `El empleado ya tiene ${registeredDailyHours.value}h registradas el ${dateLabel}; solo puede registrar hasta ${remainingDailyHours.value}h adicionales en esa fecha.`
  }
  return ''
})

const exceedsDailyCap = computed(() => Boolean(dailyCapErrorMessage.value))

const fetchDailyAvailability = async () => {
  if (!props.isDialogVisible || !form.value.employee_id || !form.value.novelty_date) {
    dailyAvailability.value = null
    return
  }
  loadingDailyAvailability.value = true
  try {
    const params = {
      employee_id: form.value.employee_id,
      date: form.value.novelty_date,
    }
    if (props.noveltyToEdit?.id) {
      params.exclude_novelty_id = props.noveltyToEdit.id
    }
    const res = await $api('attendance-vacations/daily-availability', { params })
    dailyAvailability.value = res.data || null

    // Si eligió día completo pero ya tiene horas ese día, bajar a modo horas con el remanente permitido
    if (dailyAvailability.value && !dailyAvailability.value.can_register_full_day) {
      if (form.value.entry_mode === 'full_day' && form.value.novelty_type !== 'vacaciones_dia_completo') {
        form.value.entry_mode = 'hours'
        form.value.hours = Math.min(Number(form.value.hours || 2), Number(dailyAvailability.value.remaining_hours || 0))
      }
    } else if (dailyAvailability.value && form.value.entry_mode === 'full_day' && !isEditMode.value) {
      form.value.hours = Number(dailyAvailability.value.expected_hours || 0)
    }
  } catch (err) {
    dailyAvailability.value = null
  } finally {
    loadingDailyAvailability.value = false
  }
}

const parseTimeToMinutes = t => {
  if (!t || !t.includes(':')) return null
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

const rawRangeMinutes = computed(() => {
  const s = parseTimeToMinutes(form.value.start_time)
  const e = parseTimeToMinutes(form.value.end_time)
  if (s === null || e === null || e <= s) return 0
  return e - s
})

const calculatedHours = computed(() => {
  if (form.value.novelty_type === 'vacaciones_dia_completo' || form.value.entry_mode === 'full_day') {
    const manual = Number(form.value.hours || 0)
    return manual > 0 ? Math.round(manual * 100) / 100 : dayExpectedHours.value
  }
  if (form.value.entry_mode === 'time_range') {
    if (rawRangeMinutes.value <= 0) return 0
    const lunch = (form.value.deduct_lunch && rawRangeMinutes.value > 300)
      ? Number(scheduleForDate.value?.lunch_minutes || 60)
      : 0
    return Math.round((Math.max(0, rawRangeMinutes.value - lunch) / 60) * 100) / 100
  }
  return Math.max(0, Math.round(Number(form.value.hours || 0) * 100) / 100)
})

const affectsVacation = computed(() => selectedTypeMeta.value.deducts || selectedTypeMeta.value.credits)

const resultingBalance = computed(() => {
  if (selectedTypeMeta.value.deducts) {
    return Math.round((effectiveBaseBalance.value - calculatedHours.value) * 100) / 100
  }
  if (selectedTypeMeta.value.credits) {
    return Math.round((effectiveBaseBalance.value + calculatedHours.value) * 100) / 100
  }
  return effectiveBaseBalance.value
})

const isInsufficient = computed(() => {
  return selectedTypeMeta.value.deducts && calculatedHours.value > effectiveBaseBalance.value + 0.001
})

const showVoucherSection = computed(() => {
  return ['enfermedad_comprobante', 'calamidad_justificada', 'permiso_sin_goce'].includes(form.value.novelty_type)
})

const quickHourPresets = computed(() => [
  { label: '1h', hours: 1, disabled: !selectedTypeMeta.value.credits && 1 > remainingDailyHours.value + 0.001 },
  { label: '2h', hours: 2, disabled: !selectedTypeMeta.value.credits && 2 > remainingDailyHours.value + 0.001 },
  { label: '3h', hours: 3, disabled: !selectedTypeMeta.value.credits && 3 > remainingDailyHours.value + 0.001 },
  { label: '4h (Media)', hours: 4, disabled: !selectedTypeMeta.value.credits && 4 > remainingDailyHours.value + 0.001 },
  { label: `Día (${dayExpectedHours.value}h)`, hours: dayExpectedHours.value, disabled: !selectedTypeMeta.value.credits && (!canRegisterFullDay.value || dayExpectedHours.value <= 0) },
])

const applyQuickHours = hrs => {
  form.value.entry_mode = 'hours'
  form.value.hours = hrs
}

const initForm = () => {
  formError.value = ''
  voucherFiles.value = null

  if (props.noveltyToEdit?.id) {
    const n = props.noveltyToEdit
    form.value = {
      employee_id: n.employee_id,
      novelty_date: n.novelty_date || getTodayStr(),
      novelty_type: n.novelty_type || 'permiso_vacaciones_horas',
      entry_mode: n.entry_mode || (n.start_time && n.end_time ? 'time_range' : 'hours'),
      start_time: n.start_time || '08:00',
      end_time: n.end_time || '10:00',
      hours: Number(n.hours ?? 2),
      deduct_lunch: false,
      has_voucher: Boolean(n.has_voucher),
      voucher_reference: n.voucher_reference || '',
      reason: n.reason || '',
      notes: n.notes || '',
    }
    return
  }

  const initialType = props.initialNoveltyType || 'permiso_vacaciones_horas'
  const isFullDay = initialType === 'vacaciones_dia_completo'
  const isCredit = initialType === 'credito_ajuste_vacaciones'
  const isMedical = initialType === 'enfermedad_comprobante'

  form.value = {
    employee_id: props.initialEmployeeId || (props.employees?.[0]?.employee?.id ?? null),
    novelty_date: getTodayStr(),
    novelty_type: initialType,
    entry_mode: isFullDay ? 'full_day' : isCredit ? 'hours' : 'time_range',
    start_time: '08:00',
    end_time: '10:00',
    hours: isFullDay ? dayExpectedHours.value : isCredit ? 4 : 2,
    deduct_lunch: false,
    has_voucher: isMedical,
    voucher_reference: '',
    reason: '',
    notes: '',
  }
}

watch(() => props.isDialogVisible, visible => {
  if (visible) {
    initForm()
    fetchDailyAvailability()
  }
})

watch(() => [form.value.employee_id, form.value.novelty_date], () => {
  if (!props.isDialogVisible) return
  fetchDailyAvailability()
})

watch(() => form.value.novelty_type, newType => {
  if (newType === 'vacaciones_dia_completo') {
    form.value.entry_mode = 'full_day'
    form.value.hours = dayExpectedHours.value
    form.value.has_voucher = false
    if (!form.value.reason) form.value.reason = 'Vacaciones día completo'
  } else if (newType === 'credito_ajuste_vacaciones') {
    form.value.entry_mode = 'hours'
    form.value.hours = form.value.hours > 0 ? form.value.hours : 4
    form.value.has_voucher = false
  } else if (newType === 'enfermedad_comprobante') {
    form.value.has_voucher = true
    if (form.value.entry_mode === 'full_day') {
      form.value.hours = dayExpectedHours.value
    }
  } else if (newType === 'permiso_vacaciones_horas') {
    if (form.value.entry_mode === 'full_day') {
      form.value.entry_mode = 'time_range'
      form.value.start_time = '08:00'
      form.value.end_time = '10:00'
    }
  }
})

watch(() => form.value.novelty_date, () => {
  if (!props.isDialogVisible) return
  if (form.value.novelty_type === 'vacaciones_dia_completo' || form.value.entry_mode === 'full_day') {
    form.value.hours = dayExpectedHours.value
  }
})

watch(voucherFiles, files => {
  const file = Array.isArray(files) ? files[0] : files
  if (file) form.value.has_voucher = true
})

const close = () => emit('update:isDialogVisible', false)

const submit = async () => {
  formError.value = ''
  if (!form.value.employee_id) {
    formError.value = 'Selecciona un empleado.'
    return
  }
  if (!form.value.novelty_date) {
    formError.value = 'Selecciona la fecha de la novedad.'
    return
  }
  if (calculatedHours.value <= 0) {
    formError.value = form.value.entry_mode === 'time_range'
      ? 'La hora de regreso debe ser mayor a la hora de salida.'
      : 'Ingresa una cantidad de horas mayor a 0.'
    return
  }
  if (exceedsDailyCap.value) {
    formError.value = dailyCapErrorMessage.value
    return
  }
  if (isInsufficient.value) {
    formError.value = `Saldo insuficiente. Disponible actual: ${currentBalance.value}h; solicitado: ${calculatedHours.value}h.`
    return
  }
  if (!form.value.reason || !form.value.reason.trim()) {
    formError.value = 'Ingresa el motivo o descripción de la novedad.'
    return
  }

  saving.value = true
  try {
    const file = Array.isArray(voucherFiles.value) ? voucherFiles.value[0] : voucherFiles.value
    const fd = new FormData()
    fd.append('employee_id', String(form.value.employee_id))
    fd.append('novelty_date', form.value.novelty_date)
    fd.append('period_year', String(props.periodYear))
    fd.append('novelty_type', form.value.novelty_type)
    fd.append('entry_mode', form.value.entry_mode)
    if (form.value.entry_mode === 'time_range') {
      fd.append('start_time', form.value.start_time)
      fd.append('end_time', form.value.end_time)
      fd.append('deduct_lunch', form.value.deduct_lunch ? '1' : '0')
    }
    fd.append('hours', String(calculatedHours.value))
    fd.append('has_voucher', form.value.has_voucher ? '1' : '0')
    if (form.value.voucher_reference?.trim()) {
      fd.append('voucher_reference', form.value.voucher_reference.trim())
    }
    if (file) {
      fd.append('voucher_file', file)
    }
    fd.append('reason', form.value.reason.trim())
    if (form.value.notes?.trim()) {
      fd.append('notes', form.value.notes.trim())
    } else if (isEditMode.value) {
      fd.append('notes', '')
    }

    let res
    if (isEditMode.value) {
      fd.append('_method', 'PUT')
      res = await $api(`attendance-vacations/novelties/${props.noveltyToEdit.id}`, {
        method: 'POST',
        body: fd,
      })
    } else {
      res = await $api('attendance-vacations/novelties', {
        method: 'POST',
        body: fd,
      })
    }

    showNotification(res.message || (isEditMode.value ? 'Novedad actualizada correctamente' : 'Novedad registrada correctamente'), 'success')
    if (res.data?.balance_warning?.message) {
      showNotification(res.data.balance_warning.message, res.data.balance_warning.level === 'error' ? 'error' : 'warning')
    }
    emit('saved', res.data)
    close()
  } catch (err) {
    formError.value = err?.data?.message || 'No se pudo registrar la novedad.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <VDialog
    scrollable
    :model-value="isDialogVisible"
    max-width="700"
    persistent
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <div :class="headerClass">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon :icon="selectedTypeMeta.icon" />
        </div>
        <h3 class="custom-dialog-title">
          {{ isEditMode ? `Editar: ${selectedTypeMeta.title}` : selectedTypeMeta.title }}
        </h3>
        <p class="custom-dialog-subtitle">
          Período {{ periodYear }} · {{ selectedTypeMeta.badge }} · Bolsa base 80h (10 días × 8h)
        </p>
      </div>

      <VCardText class="pa-5">
        <VAlert v-if="formError" type="error" variant="tonal" density="compact" class="mb-4 rounded-lg" closable @click:close="formError = ''">
          {{ formError }}
        </VAlert>

        <!-- Empleado y Fecha -->
        <VRow dense class="mb-3">
          <VCol cols="12" md="7">
            <VAutocomplete
              v-model="form.employee_id"
              :items="employeeItems"
              item-title="title"
              item-value="id"
              label="Empleado *"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-user-3-line"
              color="primary"
              :disabled="isEditMode"
              hide-details="auto"
            >
              <template #item="{ props: itemProps, item }">
                <VListItem v-bind="itemProps" :subtitle="item.raw.subtitle" />
              </template>
            </VAutocomplete>
          </VCol>

          <VCol cols="12" md="5">
            <VTextField
              v-model="form.novelty_date"
              type="date"
              label="Fecha *"
              variant="outlined"
              density="comfortable"
              prepend-inner-icon="ri-calendar-line"
              color="primary"
              hide-details="auto"
            />
          </VCol>
        </VRow>

        <!-- Tipo de Novedad -->
        <VSelect
          v-model="form.novelty_type"
          :items="noveltyTypes"
          item-title="title"
          item-value="value"
          label="Tipo de novedad *"
          variant="outlined"
          density="comfortable"
          color="primary"
          class="mb-4"
          hide-details="auto"
        >
          <template #selection="{ item }">
            <div class="d-flex align-center gap-2">
              <VIcon :icon="item.raw.icon" size="18" :color="item.raw.badgeColor" />
              <span class="font-weight-semibold">{{ item.raw.title }}</span>
              <VChip size="x-small" :color="item.raw.badgeColor" variant="tonal" class="font-weight-bold ms-1">
                {{ item.raw.badge }}
              </VChip>
            </div>
          </template>
          <template #item="{ props: itemProps, item }">
            <VListItem v-bind="itemProps" :prepend-icon="item.raw.icon">
              <template #append>
                <VChip size="x-small" :color="item.raw.badgeColor" variant="tonal" class="font-weight-semibold">
                  {{ item.raw.badge }}
                </VChip>
              </template>
            </VListItem>
          </template>
        </VSelect>

        <!-- Selector de modo de cálculo de horas -->
        <div class="pa-3.5 rounded-xl border mb-4 bg-surface">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-3">
            <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">
              Duración / Cálculo de Horas
            </div>
            <div v-if="scheduleForDate" class="text-caption text-medium-emphasis">
              {{ scheduleForDate.day_name }}:
              <strong class="text-high-emphasis">
                {{ scheduleForDate.is_working_day ? `${scheduleForDate.start_time}–${scheduleForDate.end_time} (${scheduleForDate.expected_hours}h)` : 'No laborable (0h)' }}
              </strong>
            </div>
          </div>

          <!-- Aviso de horas ya registradas en la fecha -->
          <div
            v-if="!selectedTypeMeta.credits && dailyAvailability && isWorkingDaySelected && registeredDailyHours > 0"
            class="d-flex align-center justify-space-between flex-wrap gap-2 px-3 py-2 rounded-lg mb-3 text-caption"
            style="background: rgba(255, 159, 67, 0.1); border: 1px solid rgba(255, 159, 67, 0.3);"
          >
            <div class="d-flex align-center gap-1.5">
              <VIcon icon="ri-information-line" size="15" color="warning" />
              <span>
                Ya tiene <strong>{{ registeredDailyHours }}h</strong> registradas el <strong>{{ form.novelty_date }}</strong>.
              </span>
            </div>
            <VChip size="x-small" :color="remainingDailyHours > 0 ? 'warning' : 'error'" variant="tonal" class="font-weight-bold">
              Máx. adicional hoy: {{ remainingDailyHours }}h
            </VChip>
          </div>

          <!-- Switcher Rango horario vs Horas directas vs Día completo -->
          <div
            v-if="form.novelty_type !== 'vacaciones_dia_completo' && form.novelty_type !== 'credito_ajuste_vacaciones'"
            class="mode-switcher d-flex gap-1.5 pa-1 rounded-xl mb-3"
          >
            <VBtn
              :variant="form.entry_mode === 'time_range' ? 'elevated' : 'text'"
              :color="form.entry_mode === 'time_range' ? 'primary' : 'secondary'"
              class="flex-grow-1 rounded-lg font-weight-semibold"
              size="small"
              height="34"
              prepend-icon="ri-time-line"
              :disabled="!isWorkingDaySelected || remainingDailyHours <= 0"
              @click="form.entry_mode = 'time_range'"
            >
              Rango Horario
            </VBtn>
            <VBtn
              :variant="form.entry_mode === 'hours' ? 'elevated' : 'text'"
              :color="form.entry_mode === 'hours' ? 'primary' : 'secondary'"
              class="flex-grow-1 rounded-lg font-weight-semibold"
              size="small"
              height="34"
              prepend-icon="ri-hourglass-line"
              :disabled="!isWorkingDaySelected || remainingDailyHours <= 0"
              @click="form.entry_mode = 'hours'"
            >
              Horas Directas
            </VBtn>
            <VBtn
              :variant="form.entry_mode === 'full_day' ? 'elevated' : 'text'"
              :color="form.entry_mode === 'full_day' ? 'primary' : 'secondary'"
              class="flex-grow-1 rounded-lg font-weight-semibold"
              size="small"
              height="34"
              prepend-icon="ri-calendar-event-line"
              :disabled="!canRegisterFullDay"
              @click="form.entry_mode = 'full_day'; form.hours = dayExpectedHours"
            >
              Día Completo ({{ dayExpectedHours }}h)
            </VBtn>
          </div>

          <!-- Modo Rango Horario (ej: 08:00 a 10:00 => 2.00h) -->
          <template v-if="form.entry_mode === 'time_range'">
            <VRow dense align="center">
              <VCol cols="5" sm="4">
                <VTextField
                  v-model="form.start_time"
                  type="time"
                  label="Hora salida"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details="auto"
                />
              </VCol>
              <VCol cols="5" sm="4">
                <VTextField
                  v-model="form.end_time"
                  type="time"
                  label="Hora regreso"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details="auto"
                />
              </VCol>
              <VCol cols="12" sm="4" class="text-sm-end">
                <div class="pa-2 rounded-lg text-center" style="background: rgba(115, 103, 240, 0.08);">
                  <div class="text-caption text-medium-emphasis">Total calculado</div>
                  <div class="text-subtitle-1 font-weight-bold text-primary">
                    {{ calculatedHours }}h
                  </div>
                </div>
              </VCol>
            </VRow>

            <VCheckbox
              v-if="rawRangeMinutes > 300"
              v-model="form.deduct_lunch"
              density="compact"
              color="primary"
              hide-details
              class="mt-2"
              :label="`Descontar almuerzo (${scheduleForDate?.lunch_minutes || 60} min) de este rango`"
            />
          </template>

          <!-- Modo Horas Directas -->
          <template v-else-if="form.entry_mode === 'hours'">
            <div class="d-flex align-center gap-1.5 flex-wrap mb-3">
              <VChip
                v-for="p in quickHourPresets"
                :key="p.label"
                size="small"
                color="primary"
                :disabled="p.disabled"
                :variant="Number(form.hours) === p.hours ? 'elevated' : 'tonal'"
                class="cursor-pointer font-weight-semibold"
                @click="!p.disabled && applyQuickHours(p.hours)"
              >
                {{ p.label }}
              </VChip>
            </div>
            <VTextField
              v-model.number="form.hours"
              type="number"
              step="0.5"
              min="0.5"
              :max="selectedTypeMeta.credits ? 400 : remainingDailyHours"
              label="Cantidad de horas"
              suffix="h"
              variant="outlined"
              density="compact"
              color="primary"
              hide-details="auto"
              style="max-width: 220px;"
              :error="isInsufficient || exceedsDailyCap"
            />
          </template>

          <!-- Modo Día Completo -->
          <template v-else>
            <VRow dense align="center">
              <VCol cols="12" sm="5">
                <VTextField
                  v-model.number="form.hours"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="24"
                  label="Horas de la jornada"
                  suffix="h"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details="auto"
                  :error="isInsufficient"
                />
              </VCol>
              <VCol cols="12" sm="7" class="text-caption text-medium-emphasis">
                Precargado automáticamente según la jornada de <strong>{{ scheduleForDate?.day_name || 'este día' }}</strong>
                ({{ dayExpectedHours }}h). Puedes ajustarlo si aplica.
              </VCol>
            </VRow>
          </template>
        </div>

        <!-- Motivo -->
        <VTextField
          v-model="form.reason"
          label="Motivo / Descripción *"
          :placeholder="form.novelty_type === 'enfermedad_comprobante' ? 'Ej: Reposo médico por gripe, cita médica IESS...' : 'Ej: Trámite personal, permiso 08:00–10:00, día de vacaciones...'"
          variant="outlined"
          density="comfortable"
          color="primary"
          class="mb-4"
          hide-details="auto"
        />

        <!-- Sección de Comprobante / Certificado -->
        <div
          v-if="showVoucherSection"
          class="voucher-box pa-3.5 rounded-xl mb-4"
        >
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-2">
            <div class="text-caption font-weight-bold text-uppercase text-info d-flex align-center gap-1.5">
              <VIcon icon="ri-file-shield-2-line" size="16" />
              <span>Comprobante / Certificado de Respaldo</span>
            </div>
            <VSwitch
              v-model="form.has_voucher"
              color="info"
              density="compact"
              hide-details
              label="Presentó comprobante"
            />
          </div>

          <div v-if="isEditMode && noveltyToEdit?.has_voucher_file && noveltyToEdit?.voucher_original_name" class="text-caption text-success mb-2 d-flex align-center gap-1">
            <VIcon icon="ri-check-line" size="14" />
            <span>Archivo actual adjunto: {{ noveltyToEdit.voucher_original_name }}</span>
          </div>
          <div v-if="form.novelty_type === 'enfermedad_comprobante' && !voucherFiles && !(isEditMode && noveltyToEdit?.has_voucher_file)" class="text-caption text-medium-emphasis mb-2">
            Si no adjuntas el certificado médico ahora, se asignará un plazo automático de <strong>2 días laborables</strong> para entregarlo.
          </div>

          <VRow dense class="mt-1">
            <VCol cols="12" sm="6">
              <VTextField
                v-model="form.voucher_reference"
                label="N° Certificado / Referencia"
                placeholder="Ej: Certificado IESS #004521"
                variant="outlined"
                density="compact"
                color="info"
                hide-details="auto"
              />
            </VCol>
            <VCol cols="12" sm="6">
              <VFileInput
                v-model="voucherFiles"
                label="Adjuntar archivo (PDF / Imagen)"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                prepend-icon=""
                prepend-inner-icon="ri-attachment-2"
                variant="outlined"
                density="compact"
                color="info"
                clearable
                show-size
                hide-details="auto"
              />
            </VCol>
          </VRow>
        </div>

        <!-- Vista Previa de Impacto en Bolsa de 80h -->
        <div v-if="affectsVacation" class="balance-preview-box pa-4 rounded-xl mb-4">
          <div class="text-caption font-weight-bold text-uppercase text-primary mb-3 d-flex align-center gap-1.5">
            <VIcon icon="ri-scales-3-line" size="15" />
            <span>Impacto en Bolsa de Vacaciones ({{ periodYear }})</span>
          </div>
          <div class="d-flex align-center justify-space-between text-center gap-2">
            <div class="flex-grow-1">
              <div class="text-caption text-medium-emphasis">{{ isEditMode ? 'Saldo Base' : 'Saldo Actual' }}</div>
              <div class="text-h6 font-weight-bold text-high-emphasis">{{ effectiveBaseBalance }}h</div>
              <div class="text-caption text-medium-emphasis">{{ formatDaysHours(effectiveBaseBalance, dailyRef) }}</div>
            </div>

            <VIcon icon="ri-arrow-right-s-line" size="20" class="text-disabled flex-shrink-0" />

            <div class="flex-grow-1">
              <div class="text-caption text-medium-emphasis mb-1">Movimiento</div>
              <VChip
                size="small"
                :color="selectedTypeMeta.credits ? 'success' : 'primary'"
                variant="tonal"
                class="font-weight-bold"
              >
                {{ selectedTypeMeta.credits ? '+' : '-' }}{{ calculatedHours }}h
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

        <VAlert v-else type="info" variant="tonal" density="compact" class="mb-4 rounded-lg" icon="ri-information-line">
          Esta novedad <strong>NO descuenta horas</strong> de la bolsa de vacaciones (saldo actual intacto: <strong>{{ currentBalance }}h / {{ formatDaysHours(currentBalance, dailyRef) }}</strong>).
        </VAlert>

        <VAlert v-if="exceedsDailyCap" type="error" variant="tonal" density="compact" class="mb-3 rounded-lg">
          {{ dailyCapErrorMessage }}
        </VAlert>
        <VAlert v-if="isInsufficient" type="error" variant="tonal" density="compact" class="mb-3 rounded-lg">
          Saldo insuficiente: el empleado solo dispone de <strong>{{ effectiveBaseBalance }}h</strong>.
        </VAlert>
        <VAlert v-else-if="selectedTypeMeta.deducts && resultingBalance <= 0 && calculatedHours > 0" type="warning" variant="tonal" density="compact" class="mb-3 rounded-lg">
          Atención: este registro dejará la bolsa de vacaciones del empleado en <strong>0.00h disponibles</strong>.
        </VAlert>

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
          :color="selectedTypeMeta.credits ? 'success' : 'primary'"
          variant="elevated"
          :loading="saving"
          :disabled="isInsufficient || exceedsDailyCap || loadingDailyAvailability"
          prepend-icon="ri-check-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          {{ isEditMode ? 'Guardar Cambios' : selectedTypeMeta.credits ? 'Acreditar Horas' : 'Guardar Novedad' }}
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

.voucher-box {
  background: rgba(0, 207, 232, 0.055);
  border: 1px solid rgba(0, 207, 232, 0.24);
}

.cursor-pointer {
  cursor: pointer;
}
</style>
