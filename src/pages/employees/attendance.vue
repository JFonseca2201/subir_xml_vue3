<script setup>
import { ref, computed, watch, onMounted, onActivated } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import NoveltyFormDialog from '@/components/employees/attendance/NoveltyFormDialog.vue'
import NoveltyVoucherDialog from '@/components/employees/attendance/NoveltyVoucherDialog.vue'
import ConvertOverdueMedicalDialog from '@/components/employees/attendance/ConvertOverdueMedicalDialog.vue'
import VacationKardexDialog from '@/components/employees/attendance/VacationKardexDialog.vue'
import WorkScheduleDialog from '@/components/employees/attendance/WorkScheduleDialog.vue'

definePage({
  meta: {
    permission: 'list_employee',
  },
})

const { showNotification } = useGlobalToast()

const currentYear = new Date().getFullYear()
const periodYear = ref(currentYear)
const yearOptions = computed(() => [currentYear - 1, currentYear, currentYear + 1])

const activeTab = ref('balances') // balances | novelties | kardex
const loadingSummary = ref(false)
const loadingNovelties = ref(false)
const loadingMovements = ref(false)

const summary = ref({
  period_year: currentYear,
  reference_date: '',
  kpis: {
    active_employees: 0,
    total_assigned_hours: 0,
    total_used_hours: 0,
    total_available_hours: 0,
    depleted_count: 0,
    low_balance_count: 0,
    novelties_period_count: 0,
    sick_leave_period_count: 0,
    sick_leave_period_hours: 0,
    vouchers_count: 0,
    pending_vouchers_count: 0,
  },
  alerts: {
    depleted_employees: [],
    low_balance_employees: [],
    pending_voucher_novelties: [],
  },
  employees: [],
  schedules: [],
})

const novelties = ref([])
const movements = ref([])

const employeeSearch = ref('')

const noveltyFilters = ref({
  employee_id: null,
  month: '',
  novelty_type: 'all',
  has_voucher: 'all',
  search: '',
})

const movementFilters = ref({
  employee_id: null,
  movement_type: 'all',
  search: '',
})

// Modales
const isNoveltyDialogVisible = ref(false)
const noveltyInitialEmployeeId = ref(null)
const noveltyInitialType = ref('permiso_vacaciones_horas')
const noveltyToEdit = ref(null)

const isConvertDialogVisible = ref(false)
const noveltyToConvert = ref(null)
const convertEmployeeAvailableHours = ref(0)

const isKardexDialogVisible = ref(false)
const kardexEmployeeId = ref(null)

const isScheduleDialogVisible = ref(false)

const isDeleteDialogVisible = ref(false)
const noveltyToDelete = ref(null)
const deletingNovelty = ref(false)

const isVoucherDialogVisible = ref(false)
const noveltyForVoucher = ref(null)

const totalInternalNotices = computed(() => {
  const pendingVouchers = summary.value.alerts?.pending_voucher_novelties?.length || 0
  const depleted = summary.value.alerts?.depleted_employees?.length || 0
  return pendingVouchers + depleted
})

const openVoucherDialog = nov => {
  noveltyForVoucher.value = nov
  isVoucherDialogVisible.value = true
}

const getEmployeeInitials = emp => {
  const f = (emp?.first_name || '').trim()
  const l = (emp?.last_name || '').trim()
  if (f && l) return (f[0] + l[0]).toUpperCase()
  const parts = (emp?.full_name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return 'EM'
}

const noveltyTypeMeta = type => {
  const map = {
    permiso_vacaciones_horas: { label: 'Permiso (Vacaciones)', color: 'primary', icon: 'ri-time-line' },
    vacaciones_dia_completo: { label: 'Vacaciones Día Completo', color: 'primary', icon: 'ri-sun-line' },
    enfermedad_comprobante: { label: 'Enfermedad', color: 'info', icon: 'ri-hospital-line' },
    calamidad_justificada: { label: 'Calamidad / Justificado', color: 'info', icon: 'ri-shield-check-line' },
    permiso_sin_goce: { label: 'Permiso sin Goce', color: 'secondary', icon: 'ri-user-unfollow-line' },
    falta_injustificada: { label: 'Falta Injustificada', color: 'error', icon: 'ri-close-circle-line' },
    credito_ajuste_vacaciones: { label: 'Crédito / Ajuste (+)', color: 'success', icon: 'ri-add-circle-line' },
  }
  return map[type] || { label: type, color: 'secondary', icon: 'ri-file-list-line' }
}

const movementTypeMeta = type => {
  const map = {
    asignacion_inicial: { label: 'Asignación Inicial', color: 'primary', icon: 'ri-gift-line' },
    debito_permiso: { label: 'Permiso Horas', color: 'warning', icon: 'ri-time-line' },
    debito_dia_completo: { label: 'Día Completo', color: 'error', icon: 'ri-calendar-event-line' },
    credito_ajuste: { label: 'Crédito / Ajuste', color: 'success', icon: 'ri-add-circle-line' },
    reverso: { label: 'Reverso', color: 'info', icon: 'ri-arrow-go-back-line' },
  }
  return map[type] || { label: type, color: 'secondary', icon: 'ri-history-line' }
}

const noveltyTypeFilterItems = [
  { title: 'Todos los tipos', value: 'all' },
  { title: 'Permiso / Vacaciones por horas', value: 'permiso_vacaciones_horas' },
  { title: 'Vacaciones día completo', value: 'vacaciones_dia_completo' },
  { title: 'Enfermedad con comprobante', value: 'enfermedad_comprobante' },
  { title: 'Calamidad / Justificado', value: 'calamidad_justificada' },
  { title: 'Permiso sin goce', value: 'permiso_sin_goce' },
  { title: 'Falta injustificada', value: 'falta_injustificada' },
  { title: 'Crédito / Ajuste (+)', value: 'credito_ajuste_vacaciones' },
]

const voucherFilterItems = [
  { title: 'Todos', value: 'all' },
  { title: 'Con comprobante', value: 'true' },
  { title: 'Sin comprobante', value: 'false' },
]

const movementTypeFilterItems = [
  { title: 'Todos los movimientos', value: 'all' },
  { title: 'Asignación inicial', value: 'asignacion_inicial' },
  { title: 'Permiso por horas', value: 'debito_permiso' },
  { title: 'Día completo', value: 'debito_dia_completo' },
  { title: 'Crédito / Ajuste', value: 'credito_ajuste' },
  { title: 'Reverso', value: 'reverso' },
]

const employeeFilterOptions = computed(() =>
  (summary.value.employees || []).map(row => ({
    title: row.employee.full_name,
    value: row.employee.id,
  })),
)

const filteredEmployees = computed(() => {
  const term = employeeSearch.value.trim().toLowerCase()
  if (!term) return summary.value.employees || []
  return (summary.value.employees || []).filter(row => {
    const e = row.employee
    return (
      (e.full_name || '').toLowerCase().includes(term)
      || (e.identification || '').toLowerCase().includes(term)
      || (e.position || '').toLowerCase().includes(term)
    )
  })
})

const scheduleSummaryText = computed(() => {
  const list = summary.value.schedules || []
  if (!list.length) return 'L-V: 08:00–17:00 (8h) · Sáb: 09:00–16:00 (6h) · Dom: Libre'
  const mon = list.find(s => Number(s.day_of_week) === 1)
  const sat = list.find(s => Number(s.day_of_week) === 6)
  const sun = list.find(s => Number(s.day_of_week) === 7)
  const monTxt = mon?.is_working_day ? `L-V: ${mon.start_time}–${mon.end_time} (${mon.expected_hours}h)` : 'L-V: Libre'
  const satTxt = sat?.is_working_day ? `Sáb: ${sat.start_time}–${sat.end_time} (${sat.expected_hours}h)` : 'Sáb: Libre'
  const sunTxt = sun?.is_working_day ? `Dom: ${sun.expected_hours}h` : 'Dom: Libre'
  return `${monTxt} · ${satTxt} · ${sunTxt}`
})

const currentRowsCount = computed(() => {
  if (activeTab.value === 'balances') return filteredEmployees.value.length
  if (activeTab.value === 'novelties') return novelties.value.length
  return movements.value.length
})

const currentRowsLabel = computed(() => {
  if (activeTab.value === 'balances') return 'empleados'
  if (activeTab.value === 'novelties') return 'novedades'
  return 'movimientos'
})

const fetchSummary = async () => {
  loadingSummary.value = true
  try {
    const res = await $api('attendance-vacations/summary', {
      params: { period_year: periodYear.value },
    })
    if (res.data) summary.value = res.data
  } catch (err) {
    console.error('Error al cargar resumen:', err)
    showNotification('Error al cargar el resumen de vacaciones y personal', 'error')
  } finally {
    loadingSummary.value = false
  }
}

const fetchNovelties = async () => {
  loadingNovelties.value = true
  try {
    const params = {
      period_year: periodYear.value,
      per_page: 50,
    }
    if (noveltyFilters.value.employee_id) params.employee_id = noveltyFilters.value.employee_id
    if (noveltyFilters.value.month) params.month = noveltyFilters.value.month
    if (noveltyFilters.value.novelty_type && noveltyFilters.value.novelty_type !== 'all') params.novelty_type = noveltyFilters.value.novelty_type
    if (noveltyFilters.value.has_voucher && noveltyFilters.value.has_voucher !== 'all') params.has_voucher = noveltyFilters.value.has_voucher
    if (noveltyFilters.value.search?.trim()) params.search = noveltyFilters.value.search.trim()

    const res = await $api('attendance-vacations/novelties', { params })
    novelties.value = res.novelties || []
  } catch (err) {
    console.error('Error al cargar novedades:', err)
  } finally {
    loadingNovelties.value = false
  }
}

const fetchMovements = async () => {
  loadingMovements.value = true
  try {
    const params = {
      period_year: periodYear.value,
      per_page: 50,
    }
    if (movementFilters.value.employee_id) params.employee_id = movementFilters.value.employee_id
    if (movementFilters.value.movement_type && movementFilters.value.movement_type !== 'all') params.movement_type = movementFilters.value.movement_type
    if (movementFilters.value.search?.trim()) params.search = movementFilters.value.search.trim()

    const res = await $api('attendance-vacations/movements', { params })
    movements.value = res.movements || []
  } catch (err) {
    console.error('Error al cargar Kardex de vacaciones:', err)
  } finally {
    loadingMovements.value = false
  }
}

const refreshAll = async () => {
  await Promise.all([fetchSummary(), fetchNovelties(), fetchMovements()])
}

const openNoveltyDialog = (employeeId = null, noveltyType = 'permiso_vacaciones_horas') => {
  noveltyToEdit.value = null
  noveltyInitialEmployeeId.value = employeeId
  noveltyInitialType.value = noveltyType
  isNoveltyDialogVisible.value = true
}

const openEditNovelty = nov => {
  noveltyToEdit.value = nov
  noveltyInitialEmployeeId.value = nov.employee_id
  noveltyInitialType.value = nov.novelty_type
  isNoveltyDialogVisible.value = true
}

const openConvertDialog = item => {
  const empId = item.employee_id || item.employee?.id
  const empRow = (summary.value.employees || []).find(r => r.employee.id === empId)
  convertEmployeeAvailableHours.value = item.employee_available_hours !== undefined
    ? Number(item.employee_available_hours)
    : Number(empRow?.balance?.available_hours ?? 0)
  noveltyToConvert.value = item
  isConvertDialogVisible.value = true
}

const openEmployeeKardex = employeeId => {
  kardexEmployeeId.value = employeeId
  isKardexDialogVisible.value = true
}

const viewVoucherFile = async novelty => {
  try {
    const blob = await $api(`attendance-vacations/novelties/${novelty.id}/voucher`, {
      responseType: 'blob',
    })
    const url = window.URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    setTimeout(() => window.URL.revokeObjectURL(url), 60000)
  } catch (err) {
    showNotification('No se pudo abrir el comprobante adjunto', 'error')
  }
}

const confirmDeleteNovelty = nov => {
  noveltyToDelete.value = nov
  isDeleteDialogVisible.value = true
}

const executeDeleteNovelty = async () => {
  if (!noveltyToDelete.value) return
  deletingNovelty.value = true
  try {
    const res = await $api(`attendance-vacations/novelties/${noveltyToDelete.value.id}`, {
      method: 'DELETE',
    })
    showNotification(res.message || 'Novedad eliminada', 'success')
    isDeleteDialogVisible.value = false
    noveltyToDelete.value = null
    await refreshAll()
  } catch (err) {
    showNotification(err?.data?.message || 'Error al eliminar la novedad', 'error')
  } finally {
    deletingNovelty.value = false
  }
}

const resetCurrentFilters = () => {
  if (activeTab.value === 'balances') {
    employeeSearch.value = ''
    periodYear.value = currentYear
  } else if (activeTab.value === 'novelties') {
    noveltyFilters.value = {
      employee_id: null,
      month: '',
      novelty_type: 'all',
      has_voucher: 'all',
      search: '',
    }
    fetchNovelties()
  } else {
    movementFilters.value = {
      employee_id: null,
      movement_type: 'all',
      search: '',
    }
    fetchMovements()
  }
}

watch(periodYear, () => {
  noveltyFilters.value.month = ''
  refreshAll()
})

let novDebounce = null
watch(
  () => [noveltyFilters.value.employee_id, noveltyFilters.value.month, noveltyFilters.value.novelty_type, noveltyFilters.value.has_voucher, noveltyFilters.value.search],
  () => {
    if (novDebounce) clearTimeout(novDebounce)
    novDebounce = setTimeout(() => fetchNovelties(), 250)
  },
)

let movDebounce = null
watch(
  () => [movementFilters.value.employee_id, movementFilters.value.movement_type, movementFilters.value.search],
  () => {
    if (movDebounce) clearTimeout(movDebounce)
    movDebounce = setTimeout(() => fetchMovements(), 250)
  },
)

let firstActivation = true
onMounted(() => {
  refreshAll()
})

onActivated(() => {
  if (firstActivation) {
    firstActivation = false
    return
  }
  refreshAll()
})
</script>

<template>
  <div class="pa-4 pa-sm-6 employees-management-page">
    <!-- Encabezado Principal y Acciones (idéntico a Gestión de Empleados) -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar size="42" color="primary" variant="tonal" rounded="lg" class="me-3">
            <VIcon icon="ri-calendar-check-line" size="26" />
          </VAvatar>
          Vacaciones y Novedades
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Bolsa de vacaciones por horas (10 días = 80h), permisos y novedades del personal
        </p>
      </div>

      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
        <VBtn variant="outlined" color="secondary" prepend-icon="ri-settings-4-line"
          @click="isScheduleDialogVisible = true">
          Jornada
        </VBtn>

        <VBtn color="info" variant="elevated" prepend-icon="ri-hospital-line" class="elevation-1 font-weight-bold"
          @click="openNoveltyDialog(null, 'enfermedad_comprobante')">
          Enfermedad / Cert.
        </VBtn>

        <VBtn color="primary" variant="elevated" prepend-icon="ri-add-line" class="elevation-2 font-weight-bold"
          @click="openNoveltyDialog(null, 'permiso_vacaciones_horas')">
          Registrar Novedad
        </VBtn>
      </div>
    </div>

    <!-- Barra de Métricas Rápidas (3 KPIs idénticos a Gestión de Empleados) -->
    <VRow class="mb-4 d-none d-sm-flex" dense>
      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-user-star-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Empleados Activos
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis text-truncate">
              {{ summary.kpis.active_employees }}
              <span class="text-caption text-disabled font-weight-regular ms-1">en nómina</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="success" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-hourglass-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Bolsa Disponible ({{ periodYear }})
            </div>
            <div class="text-h6 font-weight-bold text-success text-truncate">
              {{ summary.kpis.total_available_hours }}h
              <span class="text-caption text-disabled font-weight-regular ms-1">
                de {{ summary.kpis.total_assigned_hours }}h
              </span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" :color="summary.kpis.depleted_count > 0 ? 'error' : 'warning'" variant="tonal" rounded="lg"
            class="flex-shrink-0">
            <VIcon :icon="summary.kpis.depleted_count > 0 ? 'ri-alarm-warning-line' : 'ri-file-list-3-line'"
              size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Novedades ({{ periodYear }})
            </div>
            <div class="text-h6 font-weight-bold text-truncate"
              :class="summary.kpis.depleted_count > 0 ? 'text-error' : 'text-warning'">
              {{ summary.kpis.novelties_period_count }}
              <span class="text-caption text-disabled font-weight-regular ms-1">
                registradas · {{ summary.kpis.sick_leave_period_count }} médicas · {{ summary.kpis.depleted_count }}
                agotados
              </span>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Panel de Avisos Internos del Módulo (aislado de la campana de emails) -->
    <VCard v-if="totalInternalNotices > 0" class="rounded-xl border elevation-0 mb-5 bg-surface overflow-hidden">
      <div class="d-flex align-center justify-space-between flex-wrap gap-2 px-4 py-3 border-b bg-grey-lighten-5">
        <div class="d-flex align-center gap-2">
          <VIcon
            :icon="(summary.alerts?.depleted_employees?.length || 0) > 0 ? 'ri-error-warning-line' : 'ri-information-line'"
            size="18" :color="(summary.alerts?.depleted_employees?.length || 0) > 0 ? 'error' : 'warning'" />
          <span class="text-subtitle-2 font-weight-bold text-high-emphasis">
            Avisos internos del módulo
          </span>
          <VChip size="x-small" :color="(summary.alerts?.depleted_employees?.length || 0) > 0 ? 'error' : 'warning'"
            variant="tonal" class="font-weight-bold">
            {{ totalInternalNotices }} {{ totalInternalNotices === 1 ? 'pendiente' : 'pendientes' }}
          </VChip>
        </div>
        <span class="text-caption text-medium-emphasis">
          Período {{ periodYear }}
        </span>
      </div>

      <div class="divide-y-notices">
        <!-- Comprobantes pendientes de adjunto -->
        <div v-for="item in (summary.alerts?.pending_voucher_novelties || [])" :key="'notice-voucher-' + item.id"
          class="d-flex align-center justify-space-between flex-wrap gap-3 px-4 py-3 notice-row">
          <div class="d-flex align-center gap-3 min-w-0 flex-grow-1">
            <VAvatar size="34" :color="item.is_voucher_overdue ? 'error' : 'warning'" variant="tonal" rounded="lg" class="flex-shrink-0">
              <VIcon :icon="item.is_voucher_overdue ? 'ri-alarm-warning-line' : 'ri-file-upload-line'" size="18" />
            </VAvatar>
            <div class="min-w-0">
              <div class="d-flex align-center gap-2 flex-wrap">
                <span class="font-weight-bold text-body-2 text-high-emphasis text-uppercase">
                  {{ item.employee_name }}
                </span>
                <VChip size="x-small" color="info" variant="tonal" class="font-weight-semibold">
                  {{ noveltyTypeMeta(item.novelty_type).label }}
                </VChip>
                <span class="text-caption text-medium-emphasis">{{ item.novelty_date }} ({{ item.hours }}h)</span>
                <VChip v-if="item.voucher_deadline_label" size="x-small"
                  :color="item.is_voucher_overdue ? 'error' : item.voucher_days_remaining === 0 ? 'warning' : 'info'"
                  variant="tonal" class="font-weight-bold">
                  {{ item.voucher_deadline_label }}
                </VChip>
              </div>
              <div class="text-caption text-medium-emphasis mt-0.5">
                <span :class="item.is_voucher_overdue ? 'text-error font-weight-semibold' : 'text-warning font-weight-semibold'">
                  {{ item.is_voucher_overdue ? 'Plazo de 2 días laborables vencido sin certificado adjunto'
                    : (item.has_voucher ? 'Comprobante sin archivo PDF/imagen adjunto' : 'Comprobante pendiente de entrega') }}
                </span>
                <span v-if="item.voucher_due_date"> · Límite: <strong>{{ item.voucher_due_date }}</strong></span>
                <span> · {{ item.reason }}</span>
                <span v-if="item.voucher_reference"> (Ref: {{ item.voucher_reference }})</span>
              </div>
            </div>
          </div>

          <div class="d-flex align-center gap-2 flex-shrink-0">
            <VBtn v-if="item.can_convert_overdue" size="small" color="error" variant="tonal" prepend-icon="ri-exchange-line"
              class="font-weight-semibold" @click="openConvertDialog(item)">
              Convertir / Descontar
            </VBtn>
            <VBtn size="small" color="primary" variant="tonal" prepend-icon="ri-attachment-2"
              class="font-weight-semibold" @click="openVoucherDialog(item)">
              Adjuntar / Editar
            </VBtn>
          </div>
        </div>

        <!-- Empleados con saldo de vacaciones en 0h -->
        <div v-for="emp in (summary.alerts?.depleted_employees || [])" :key="'notice-depleted-' + emp.employee_id"
          class="d-flex align-center justify-space-between flex-wrap gap-3 px-4 py-3 notice-row">
          <div class="d-flex align-center gap-3 min-w-0 flex-grow-1">
            <VAvatar size="34" color="error" variant="tonal" rounded="lg" class="flex-shrink-0">
              <VIcon icon="ri-hourglass-2-fill" size="18" />
            </VAvatar>
            <div class="min-w-0">
              <div class="d-flex align-center gap-2 flex-wrap">
                <span class="font-weight-bold text-body-2 text-high-emphasis text-uppercase">
                  {{ emp.full_name }}
                </span>
                <VChip size="x-small" color="error" variant="tonal" class="font-weight-bold">
                  Saldo 0h
                </VChip>
              </div>
              <div class="text-caption text-medium-emphasis mt-0.5">
                {{ emp.position || 'Personal' }} · Bolsa de vacaciones agotada tras descuentos del período {{ periodYear
                }}.
              </div>
            </div>
          </div>

          <VBtn size="small" color="error" variant="tonal" prepend-icon="ri-file-list-3-line"
            class="flex-shrink-0 font-weight-semibold" @click="openEmployeeKardex(emp.employee_id)">
            Ver Kardex
          </VBtn>
        </div>
      </div>
    </VCard>

    <!-- Tarjeta de Filtros y Navegación de Vistas (misma estructura de Gestión de Empleados) -->
    <VCard class="rounded-xl border elevation-0 mb-5 bg-surface">
      <div class="attendance-tabs-header d-flex align-center justify-space-between flex-wrap gap-2 px-4 pt-1 border-b">
        <VTabs v-model="activeTab" color="primary" density="comfortable" hide-slider class="attendance-clean-tabs">
          <VTab value="balances" prepend-icon="ri-briefcase-4-line" class="attendance-clean-tab font-weight-semibold">
            Bolsa de Vacaciones
            <VChip size="x-small" variant="tonal" color="primary" class="ms-2 font-weight-bold">
              {{ summary.employees.length }}
            </VChip>
          </VTab>
          <VTab value="novelties" prepend-icon="ri-file-list-3-line" class="attendance-clean-tab font-weight-semibold">
            Novedades y Permisos
            <VChip size="x-small" variant="tonal" color="primary" class="ms-2 font-weight-bold">
              {{ novelties.length }}
            </VChip>
          </VTab>
          <VTab value="kardex" prepend-icon="ri-history-line" class="attendance-clean-tab font-weight-semibold">
            Kardex de Vacaciones
            <VChip size="x-small" variant="tonal" color="primary" class="ms-2 font-weight-bold">
              {{ movements.length }}
            </VChip>
          </VTab>
        </VTabs>

        <div class="d-flex align-center gap-1 pb-1">
          <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line" class="font-weight-semibold"
            @click="resetCurrentFilters">
            Limpiar Filtros
          </VBtn>
          <VBtn icon="ri-refresh-line" variant="text" color="primary" size="small"
            :loading="loadingSummary || loadingNovelties || loadingMovements" @click="refreshAll" />
        </div>
      </div>

      <VCardText class="pa-4">
        <!-- Filtros Tab 1: Bolsa de Vacaciones -->
        <VRow v-if="activeTab === 'balances'" dense class="gap-y-3">
          <VCol cols="12" md="9">
            <VTextField v-model="employeeSearch" label="Buscar empleado"
              placeholder="Identificación, nombre, apellido o cargo..." prepend-inner-icon="ri-search-2-line"
              variant="outlined" density="comfortable" hide-details="auto" clearable color="primary"
              :loading="loadingSummary" />
          </VCol>
          <VCol cols="12" md="3">
            <VSelect v-model="periodYear" :items="yearOptions" label="Período de Vacaciones"
              prepend-inner-icon="ri-calendar-line" variant="outlined" density="comfortable" hide-details="auto"
              color="primary" />
          </VCol>
        </VRow>

        <!-- Filtros Tab 2: Novedades y Permisos -->
        <VRow v-else-if="activeTab === 'novelties'" dense class="gap-y-3">
          <VCol cols="12" md="3">
            <VAutocomplete v-model="noveltyFilters.employee_id" :items="employeeFilterOptions" label="Empleado"
              prepend-inner-icon="ri-user-3-line" variant="outlined" density="comfortable" hide-details="auto" clearable
              color="primary" />
          </VCol>
          <VCol cols="12" sm="6" md="3">
            <VSelect v-model="noveltyFilters.novelty_type" :items="noveltyTypeFilterItems" item-title="title"
              item-value="value" label="Tipo de novedad" prepend-inner-icon="ri-filter-3-line" variant="outlined"
              density="comfortable" hide-details="auto" color="primary" />
          </VCol>
          <VCol cols="6" sm="3" md="2">
            <VTextField v-model="noveltyFilters.month" type="month" label="Mes" variant="outlined" density="comfortable"
              hide-details="auto" clearable color="primary" />
          </VCol>
          <VCol cols="6" sm="3" md="2">
            <VSelect v-model="noveltyFilters.has_voucher" :items="voucherFilterItems" item-title="title"
              item-value="value" label="Comprobante" variant="outlined" density="comfortable" hide-details="auto"
              color="primary" />
          </VCol>
          <VCol cols="12" md="2">
            <VSelect v-model="periodYear" :items="yearOptions" label="Período" variant="outlined" density="comfortable"
              hide-details="auto" color="primary" />
          </VCol>
        </VRow>

        <!-- Filtros Tab 3: Kardex de Vacaciones -->
        <VRow v-else dense class="gap-y-3">
          <VCol cols="12" md="4">
            <VTextField v-model="movementFilters.search" label="Buscar en Kardex"
              placeholder="Motivo, observación o empleado..." prepend-inner-icon="ri-search-2-line" variant="outlined"
              density="comfortable" hide-details="auto" clearable color="primary" />
          </VCol>
          <VCol cols="12" sm="4" md="3">
            <VAutocomplete v-model="movementFilters.employee_id" :items="employeeFilterOptions" label="Empleado"
              prepend-inner-icon="ri-user-3-line" variant="outlined" density="comfortable" hide-details="auto" clearable
              color="primary" />
          </VCol>
          <VCol cols="12" sm="4" md="3">
            <VSelect v-model="movementFilters.movement_type" :items="movementTypeFilterItems" item-title="title"
              item-value="value" label="Tipo de movimiento" variant="outlined" density="comfortable" hide-details="auto"
              color="primary" />
          </VCol>
          <VCol cols="12" sm="4" md="2">
            <VSelect v-model="periodYear" :items="yearOptions" label="Período" variant="outlined" density="comfortable"
              hide-details="auto" color="primary" />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- TARJETA INDEPENDIENTE DE TABLA FULL-BLEED (idéntica a Gestión de Empleados) -->
    <VCard class="rounded-xl border overflow-hidden elevation-0 bg-surface">
      <!-- TABLA 1: BOLSA DE VACACIONES -->
      <template v-if="activeTab === 'balances'">
        <div v-if="loadingSummary && summary.employees.length === 0" class="text-center py-10">
          <VProgressCircular indeterminate color="primary" />
        </div>

        <VTable v-else hover class="employees-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 150px;">
                Identificación
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 240px;">
                Empleado
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 115px;">
                Asignado
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 115px;">
                Consumido
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 120px;">
                Disponible
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 140px;">
                Estado Bolsa
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 145px;">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filteredEmployees.length === 0">
              <td colspan="7" class="text-center text-medium-emphasis py-8">
                No se encontraron empleados activos.
              </td>
            </tr>

            <tr v-for="row in filteredEmployees" :key="row.employee.id" class="employee-table-row">
              <td class="py-3">
                <span class="font-weight-bold text-high-emphasis font-mono">
                  {{ row.employee.identification || 'Sin cédula' }}
                </span>
              </td>

              <td class="py-3">
                <div class="d-flex align-center gap-3">
                  <div class="position-relative d-inline-flex align-center justify-center flex-shrink-0">
                    <VAvatar size="38" color="primary" variant="tonal" rounded="circle"
                      class="font-weight-bold elevation-0">
                      <span class="text-caption font-weight-bold">{{ getEmployeeInitials(row.employee) }}</span>
                    </VAvatar>
                    <VTooltip location="top">
                      <template #activator="{ props: tipProps }">
                        <span v-if="!row.balance?.is_depleted && !row.balance?.is_low_balance" v-bind="tipProps"
                          class="position-absolute"
                          style="bottom: 0; right: 0; width: 11px; height: 11px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface));" />
                        <span v-else-if="row.balance?.is_low_balance && !row.balance?.is_depleted" v-bind="tipProps"
                          class="position-absolute"
                          style="bottom: 0; right: 0; width: 11px; height: 11px; border-radius: 50%; background-color: #f59e0b; border: 2px solid rgb(var(--v-theme-surface));" />
                        <span v-else v-bind="tipProps"
                          class="position-absolute d-inline-flex align-center justify-center"
                          style="bottom: -1px; right: -1px; width: 15px; height: 15px; border-radius: 50%; background-color: #ef4444; color: #fff; border: 2px solid rgb(var(--v-theme-surface));">
                          <VIcon icon="ri-close-line" size="10" />
                        </span>
                      </template>
                      <span>{{ row.balance?.is_depleted ? 'Vacaciones agotadas (0h)' : row.balance?.is_low_balance ? 'Saldo bajo' : 'Activo · Con saldo disponible' }}</span>
                    </VTooltip>
                  </div>
                  <div class="min-w-0">
                    <div class="font-weight-bold text-high-emphasis text-uppercase text-body-1">
                      {{ row.employee.full_name }}
                    </div>
                    <div class="text-caption text-medium-emphasis text-uppercase">
                      {{ row.employee.position || 'Sin cargo' }}
                      <span v-if="(row.novelty_stats?.total_novelties ?? 0) > 0"
                        class="ms-1 text-primary font-weight-semibold">
                        · {{ row.novelty_stats.total_novelties }} nov.
                      </span>
                    </div>
                  </div>
                </div>
              </td>

              <td class="text-right py-3 text-no-wrap">
                <div class="font-weight-semibold text-body-1 text-high-emphasis">
                  {{ row.balance?.total_entitled_hours ?? 80 }}h
                </div>
                <div class="text-caption text-medium-emphasis">
                  {{ row.balance?.assigned_breakdown?.label || '10d 0h' }}
                </div>
              </td>

              <td class="text-right py-3 text-no-wrap">
                <div class="font-weight-semibold text-body-1 text-warning">
                  {{ row.balance?.used_hours ?? 0 }}h
                </div>
                <div class="text-caption text-medium-emphasis">
                  {{ row.balance?.used_breakdown?.label || '0d 0h' }}
                </div>
              </td>

              <td class="text-right py-3 text-no-wrap">
                <div class="font-weight-bold text-body-1"
                  :class="row.balance?.is_depleted ? 'text-error' : row.balance?.is_low_balance ? 'text-warning' : 'text-success'">
                  {{ row.balance?.available_hours ?? 80 }}h
                </div>
                <div class="text-caption text-medium-emphasis">
                  {{ row.balance?.available_breakdown?.label || '10d 0h' }}
                </div>
              </td>

              <td class="text-center py-3" style="white-space: nowrap;">
                <div class="status-pill-clean"
                  :class="row.balance?.is_depleted ? 'status-canceled' : row.balance?.is_low_balance ? 'status-partial' : 'status-paid'">
                  <span class="status-dot" />
                  <span>
                    {{ row.balance?.is_depleted ? 'Agotado (0h)' : row.balance?.is_low_balance ? 'Saldo Bajo' :
                      `${row.balance?.consumed_percentage ?? 0}% usado` }}
                  </span>
                </div>
              </td>

              <td class="text-center py-3 text-no-wrap">
                <div class="d-flex justify-center align-center gap-1">
                  <VBtn size="small" color="primary" variant="tonal" icon="ri-time-line"
                    title="Registrar permiso / vacaciones"
                    @click="openNoveltyDialog(row.employee.id, 'permiso_vacaciones_horas')" />
                  <VBtn size="small" color="info" variant="tonal" icon="ri-hospital-line"
                    title="Registrar enfermedad con comprobante"
                    @click="openNoveltyDialog(row.employee.id, 'enfermedad_comprobante')" />
                  <VBtn size="small" color="warning" variant="tonal" icon="ri-file-list-3-line"
                    title="Ver Kardex de vacaciones" @click="openEmployeeKardex(row.employee.id)" />
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </template>

      <!-- TABLA 2: NOVEDADES Y PERMISOS -->
      <template v-else-if="activeTab === 'novelties'">
        <div v-if="loadingNovelties" class="text-center py-10">
          <VProgressCircular indeterminate color="primary" />
        </div>

        <VTable v-else hover class="employees-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 115px;">Fecha</th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 210px;">Empleado</th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 190px;">Tipo de Novedad</th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 130px;">Tiempo / Rango</th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 130px;">Bolsa 80h</th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 165px;">Comprobante</th>
              <th class="text-left font-weight-bold text-uppercase py-3">Motivo</th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 135px;">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="novelties.length === 0">
              <td colspan="8" class="text-center text-medium-emphasis py-8">
                No hay novedades registradas para los filtros seleccionados.
              </td>
            </tr>

            <tr v-for="nov in novelties" :key="nov.id" class="employee-table-row">
              <td class="py-3 text-no-wrap font-weight-semibold text-body-2">{{ nov.novelty_date }}</td>
              <td class="py-3">
                <div class="font-weight-bold text-body-2 text-high-emphasis text-uppercase">{{ nov.employee?.full_name
                }}</div>
                <div class="text-caption text-medium-emphasis text-uppercase">{{ nov.employee?.position }}</div>
              </td>
              <td class="py-3">
                <VChip size="small" :color="noveltyTypeMeta(nov.novelty_type).color" variant="tonal"
                  :prepend-icon="noveltyTypeMeta(nov.novelty_type).icon" class="font-weight-semibold">
                  {{ noveltyTypeMeta(nov.novelty_type).label }}
                </VChip>
                <div v-if="nov.original_novelty_type === 'enfermedad_comprobante'" class="text-caption text-medium-emphasis mt-1">
                  Convertida desde enfermedad
                </div>
              </td>
              <td class="py-3 text-no-wrap">
                <div class="font-weight-bold text-body-2 text-high-emphasis">{{ nov.hours }}h</div>
                <div v-if="nov.start_time && nov.end_time" class="text-caption text-medium-emphasis">
                  {{ nov.start_time }} – {{ nov.end_time }}
                </div>
                <div v-else-if="nov.entry_mode === 'full_day'" class="text-caption text-medium-emphasis">
                  Día completo
                </div>
              </td>
              <td class="text-center py-3 text-no-wrap">
                <VChip v-if="nov.deducts_vacation" size="small" color="error" variant="tonal" class="font-weight-bold">
                  -{{ nov.hours }}h
                </VChip>
                <VChip v-else-if="nov.credits_vacation" size="small" color="success" variant="tonal"
                  class="font-weight-bold">
                  +{{ nov.hours }}h
                </VChip>
                <div v-else class="status-pill-clean status-paid">
                  <span class="status-dot" />
                  <span>No descuenta</span>
                </div>
              </td>
              <td class="py-3">
                <div class="d-flex align-center gap-1.5 flex-wrap">
                  <template v-if="nov.has_voucher && nov.has_voucher_file">
                    <VChip size="small" color="info" variant="tonal" prepend-icon="ri-file-shield-2-line"
                      class="font-weight-semibold">
                      {{ nov.voucher_reference || 'Adjunto' }}
                    </VChip>
                    <VBtn icon="ri-eye-line" size="x-small" variant="tonal" color="primary"
                      title="Ver comprobante adjunto" @click="viewVoucherFile(nov)" />
                    <VBtn icon="ri-pencil-line" size="x-small" variant="tonal" color="secondary"
                      title="Editar o reemplazar comprobante" @click="openVoucherDialog(nov)" />
                  </template>
                  <template
                    v-else-if="nov.novelty_type === 'enfermedad_comprobante' || nov.novelty_type === 'calamidad_justificada'">
                    <div>
                      <div class="d-flex align-center gap-1.5 flex-wrap">
                        <VChip size="small" :color="nov.is_voucher_overdue ? 'error' : 'warning'" variant="tonal"
                          :prepend-icon="nov.is_voucher_overdue ? 'ri-alarm-warning-line' : 'ri-file-upload-line'"
                          class="font-weight-semibold">
                          {{ nov.voucher_deadline_label || 'Pendiente adjunto' }}
                        </VChip>
                        <VBtn icon="ri-attachment-2" size="x-small" variant="tonal" color="primary"
                          title="Adjuntar comprobante (PDF / imagen)" @click="openVoucherDialog(nov)" />
                      </div>
                      <div v-if="nov.voucher_due_date" class="text-caption text-medium-emphasis mt-1">
                        Límite: {{ nov.voucher_due_date }}
                      </div>
                    </div>
                  </template>
                  <template v-else-if="nov.has_voucher">
                    <VChip size="small" color="info" variant="tonal" prepend-icon="ri-file-shield-2-line"
                      class="font-weight-semibold">
                      {{ nov.voucher_reference || 'Con respaldo' }}
                    </VChip>
                    <VBtn icon="ri-attachment-2" size="x-small" variant="tonal" color="primary" title="Adjuntar archivo"
                      @click="openVoucherDialog(nov)" />
                  </template>
                  <span v-else class="text-caption text-medium-emphasis">—</span>
                </div>
              </td>
              <td class="py-3">
                <div class="text-body-2 text-high-emphasis">{{ nov.reason }}</div>
                <div v-if="nov.notes" class="text-caption text-medium-emphasis text-truncate" style="max-width: 220px;"
                  :title="nov.notes">
                  {{ nov.notes }}
                </div>
              </td>
              <td class="text-center py-3 text-no-wrap">
                <div class="d-flex justify-center align-center gap-1">
                  <VBtn v-if="nov.can_convert_overdue" icon="ri-exchange-line" size="small" variant="tonal" color="error"
                    title="Plazo vencido: convertir a vacaciones o falta" @click="openConvertDialog(nov)" />
                  <VBtn icon="ri-pencil-line" size="small" variant="tonal" color="warning"
                    title="Editar novedad y recalcular horas" @click="openEditNovelty(nov)" />
                  <VBtn icon="ri-delete-bin-line" size="small" variant="tonal" color="error" title="Eliminar novedad"
                    @click="confirmDeleteNovelty(nov)" />
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </template>

      <!-- TABLA 3: KARDEX DE VACACIONES -->
      <template v-else>
        <div v-if="loadingMovements" class="text-center py-10">
          <VProgressCircular indeterminate color="primary" />
        </div>

        <VTable v-else hover class="employees-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 115px;">Fecha</th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 190px;">Empleado</th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 175px;">Tipo</th>
              <th class="text-left font-weight-bold text-uppercase py-3">Motivo / Detalle</th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 100px;">Horas</th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 190px;">Saldo Antes → Después
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 120px;">Origen</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="movements.length === 0">
              <td colspan="7" class="text-center text-medium-emphasis py-8">
                No existen movimientos en el Kardex de vacaciones para estos filtros.
              </td>
            </tr>

            <tr v-for="mov in movements" :key="mov.id" class="employee-table-row">
              <td class="py-3 text-no-wrap text-body-2 font-weight-semibold">{{ mov.movement_date }}</td>
              <td class="py-3">
                <div class="font-weight-bold text-body-2 text-high-emphasis text-uppercase">{{ mov.employee?.full_name
                }}</div>
                <div class="text-caption text-medium-emphasis text-uppercase">{{ mov.employee?.position }}</div>
              </td>
              <td class="py-3">
                <VChip size="small" :color="movementTypeMeta(mov.movement_type).color" variant="tonal"
                  :prepend-icon="movementTypeMeta(mov.movement_type).icon" class="font-weight-semibold">
                  {{ movementTypeMeta(mov.movement_type).label }}
                </VChip>
              </td>
              <td class="py-3">
                <div class="text-body-2 text-high-emphasis">{{ mov.reason }}</div>
                <div v-if="mov.notes" class="text-caption text-medium-emphasis">{{ mov.notes }}</div>
              </td>
              <td class="py-3 text-right font-weight-bold text-no-wrap"
                :class="mov.hours < 0 ? 'text-error' : 'text-success'">
                {{ mov.hours > 0 ? `+${mov.hours}h` : `${mov.hours}h` }}
              </td>
              <td class="py-3 text-right text-no-wrap text-body-2">
                <span class="text-medium-emphasis">{{ mov.balance_before }}h</span>
                <VIcon icon="ri-arrow-right-line" size="14" class="mx-1 text-medium-emphasis" />
                <span class="font-weight-bold" :class="mov.balance_after <= 0 ? 'text-error' : 'text-high-emphasis'">
                  {{ mov.balance_after }}h
                </span>
              </td>
              <td class="py-3 text-center text-no-wrap">
                <VChip v-if="mov.novelty_id" size="x-small" color="primary" variant="tonal"
                  prepend-icon="ri-file-list-3-line">
                  Novedad #{{ mov.novelty_id }}
                </VChip>
                <VChip v-else-if="mov.attendance_id" size="x-small" color="info" variant="tonal" prepend-icon="ri-link">
                  Asistencia
                </VChip>
                <span v-else class="text-caption text-medium-emphasis">Sistema</span>
              </td>
            </tr>
          </tbody>
        </VTable>
      </template>
    </VCard>

    <!-- Pie de Resumen y Referencia de Jornada (mismo estilo que paginación en Gestión de Empleados) -->
    <VCard class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
      <div
        class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100 text-center text-sm-start">
        <div class="text-body-2 text-medium-emphasis">
          Mostrando <strong class="text-high-emphasis">{{ currentRowsCount }}</strong> {{ currentRowsLabel }} · Período
          <strong class="text-high-emphasis">{{ periodYear }}</strong>
        </div>
        <div class="d-flex align-center gap-2 flex-wrap justify-center">
          <VChip size="small" variant="tonal" color="primary" prepend-icon="ri-time-line"
            class="font-weight-medium cursor-pointer" @click="isScheduleDialogVisible = true">
            {{ scheduleSummaryText }}
          </VChip>
        </div>
      </div>
    </VCard>

    <!-- Modales del módulo -->
    <NoveltyFormDialog v-model:is-dialog-visible="isNoveltyDialogVisible" :employees="summary.employees"
      :schedules="summary.schedules" :period-year="periodYear" :initial-employee-id="noveltyInitialEmployeeId"
      :initial-novelty-type="noveltyInitialType" :novelty-to-edit="noveltyToEdit" @saved="refreshAll" />

    <ConvertOverdueMedicalDialog v-model:is-dialog-visible="isConvertDialogVisible" :novelty="noveltyToConvert"
      :employee-available-hours="convertEmployeeAvailableHours" @saved="refreshAll" />

    <VacationKardexDialog v-model:is-dialog-visible="isKardexDialogVisible" :employee-id="kardexEmployeeId"
      :period-year="periodYear" @open-movement="empId => openNoveltyDialog(empId, 'permiso_vacaciones_horas')" />

    <WorkScheduleDialog v-model:is-dialog-visible="isScheduleDialogVisible" :schedules="summary.schedules"
      @saved="refreshAll" />

    <NoveltyVoucherDialog v-model:is-dialog-visible="isVoucherDialogVisible" :novelty="noveltyForVoucher"
      @saved="refreshAll" />

    <!-- Confirmación de eliminación -->
    <VDialog v-model="isDeleteDialogVisible" max-width="460">
      <VCard class="custom-dialog-card elevation-24">
        <div class="custom-dialog-header-danger">
          <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
            @click="isDeleteDialogVisible = false" />
          <div class="custom-dialog-avatar">
            <VIcon icon="ri-delete-bin-line" />
          </div>
          <h3 class="custom-dialog-title">Eliminar Novedad</h3>
          <p class="custom-dialog-subtitle">
            Confirmación de eliminación del registro
          </p>
        </div>

        <VCardText class="pa-5 text-body-2">
          ¿Seguro que deseas eliminar la novedad de
          <strong>{{ noveltyToDelete?.employee?.full_name }}</strong>
          del <strong>{{ noveltyToDelete?.novelty_date }}</strong> ({{ noveltyToDelete?.reason }})?
          <VAlert v-if="noveltyToDelete?.deducts_vacation && Number(noveltyToDelete?.hours || 0) > 0" type="info"
            variant="tonal" density="compact" class="mt-3 rounded-lg">
            Se revertirán automáticamente <strong>+{{ noveltyToDelete.hours }}h</strong> a su bolsa de vacaciones.
          </VAlert>
        </VCardText>

        <VDivider />
        <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
          <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line"
            class="rounded-lg px-5 font-weight-medium" height="40" @click="isDeleteDialogVisible = false">
            Cancelar
          </VBtn>
          <VBtn color="error" variant="elevated" :loading="deletingNovelty" prepend-icon="ri-delete-bin-line"
            class="rounded-lg px-6 font-weight-bold" height="40" @click="executeDeleteNovelty">
            Eliminar
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>
</template>

<style scoped>
.min-w-0 {
  min-width: 0;
}

.cursor-pointer {
  cursor: pointer;
}

.attendance-clean-tabs :deep(.v-slide-group),
.attendance-clean-tabs :deep(.v-tabs-bar),
.attendance-clean-tabs {
  border-bottom: none !important;
  box-shadow: none !important;
}

.attendance-clean-tabs :deep(.v-tab__slider) {
  display: none !important;
}

.attendance-clean-tabs :deep(.v-tab) {
  border-radius: 0 !important;
  border-bottom: 2px solid transparent !important;
  box-shadow: none !important;
  text-transform: none !important;
  margin-bottom: -1px;
}

.attendance-clean-tabs :deep(.v-tab.v-tab--selected) {
  border-bottom: 2px solid rgb(var(--v-theme-primary)) !important;
  box-shadow: none !important;
}

.notice-row+.notice-row {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity, 0.12));
}
</style>
