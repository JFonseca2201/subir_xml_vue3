<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import FlatPickr from 'vue-flatpickr-component'

const props = defineProps({
  startDate: {
    type: String,
    default: null,
  },
  endDate: {
    type: String,
    default: null,
  },
  label: {
    type: String,
    default: 'Rango de fechas',
  },
  placeholder: {
    type: String,
    default: 'Seleccionar rango...',
  },
  density: {
    type: String,
    default: 'comfortable',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:startDate', 'update:endDate', 'change'])

const isOpen = ref(false)
const pickerRef = ref(null)
const draftStart = ref(null)
const draftEnd = ref(null)
const internalValue = ref('')

const pad2 = n => String(n).padStart(2, '0')

const toIsoDate = date => {
  if (!date) return null
  if (typeof date === 'string') {
    const clean = date.trim().split('T')[0].split(' ')[0]

    return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null
  }
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return null

  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

const formatDisplayDate = iso => {
  if (!iso) return ''
  const [y, m, d] = String(iso).split('-')
  if (!y || !m || !d) return iso

  return `${d}/${m}/${y}`
}

const getToday = () => {
  const now = new Date()

  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

const presets = [
  {
    key: 'today',
    label: 'Hoy',
    getRange: () => {
      const t = getToday()

      return [toIsoDate(t), toIsoDate(t)]
    },
  },
  {
    key: 'yesterday',
    label: 'Ayer',
    getRange: () => {
      const d = getToday()
      d.setDate(d.getDate() - 1)

      return [toIsoDate(d), toIsoDate(d)]
    },
  },
  {
    key: 'last7',
    label: 'Últimos 7 días',
    getRange: () => {
      const end = getToday()
      const start = getToday()
      start.setDate(start.getDate() - 6)

      return [toIsoDate(start), toIsoDate(end)]
    },
  },
  {
    key: 'thisMonth',
    label: 'Este mes',
    getRange: () => {
      const now = getToday()
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)

      return [toIsoDate(start), toIsoDate(end)]
    },
  },
  {
    key: 'lastMonth',
    label: 'Mes anterior',
    getRange: () => {
      const now = getToday()
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const end = new Date(now.getFullYear(), now.getMonth(), 0)

      return [toIsoDate(start), toIsoDate(end)]
    },
  },
]

const spanishLocale = {
  firstDayOfWeek: 1,
  weekdays: {
    shorthand: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
    longhand: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
  },
  months: {
    shorthand: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
    longhand: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  },
  rangeSeparator: ' a ',
}

const syncFlatpickr = (start, end) => {
  const dates = []
  if (start) dates.push(start)
  if (end) dates.push(end)

  if (dates.length === 2) {
    internalValue.value = `${dates[0]} a ${dates[1]}`
  } else if (dates.length === 1) {
    internalValue.value = dates[0]
  } else {
    internalValue.value = ''
  }

  nextTick(() => {
    const fp = pickerRef.value?.fp
    if (!fp) return
    if (dates.length > 0) {
      fp.setDate(dates, false, 'Y-m-d')
    } else {
      fp.clear(false)
    }
  })
}

const commitRange = (start, end) => {
  const s = toIsoDate(start)
  const e = toIsoDate(end || start)
  emit('update:startDate', s)
  emit('update:endDate', e)
  emit('change', { startDate: s, endDate: e })
}

const flatpickrConfig = computed(() => ({
  mode: 'range',
  inline: true,
  dateFormat: 'Y-m-d',
  locale: spanishLocale,
  monthSelectorType: 'static',
  prevArrow: '<i class="ri-arrow-left-s-line" style="font-size: 18px;"></i>',
  nextArrow: '<i class="ri-arrow-right-s-line" style="font-size: 18px;"></i>',
  onReady: (_selectedDates, _dateStr, instance) => {
    const dates = []
    if (draftStart.value) dates.push(draftStart.value)
    if (draftEnd.value) dates.push(draftEnd.value)
    if (dates.length > 0) {
      instance.setDate(dates, false, 'Y-m-d')
    }
  },
  onChange: selectedDates => {
    if (!selectedDates || selectedDates.length === 0) {
      draftStart.value = null
      draftEnd.value = null

      return
    }
    if (selectedDates.length === 1) {
      draftStart.value = toIsoDate(selectedDates[0])
      draftEnd.value = null

      return
    }
    const s = toIsoDate(selectedDates[0])
    const e = toIsoDate(selectedDates[1])
    draftStart.value = s
    draftEnd.value = e
    commitRange(s, e)
    isOpen.value = false
  },
}))

const hasValue = computed(() => Boolean(props.startDate || props.endDate))

const displayValue = computed(() => {
  const s = toIsoDate(props.startDate)
  const e = toIsoDate(props.endDate)
  if (!s && !e) return ''
  if (s && e && s === e) return formatDisplayDate(s)
  if (s && e) return `${formatDisplayDate(s)} — ${formatDisplayDate(e)}`
  if (s) return `Desde ${formatDisplayDate(s)}`

  return `Hasta ${formatDisplayDate(e)}`
})

const activePresetKey = computed(() => {
  const s = toIsoDate(draftStart.value)
  const e = toIsoDate(draftEnd.value)
  if (!s || !e) return null
  const found = presets.find(p => {
    const [ps, pe] = p.getRange()

    return ps === s && pe === e
  })

  return found ? found.key : null
})

const applyPreset = preset => {
  const [s, e] = preset.getRange()
  draftStart.value = s
  draftEnd.value = e
  syncFlatpickr(s, e)
  commitRange(s, e)
  isOpen.value = false
}

const applyDraft = () => {
  if (!draftStart.value && !draftEnd.value) {
    clearRange()

    return
  }
  const s = draftStart.value || draftEnd.value
  const e = draftEnd.value || draftStart.value
  commitRange(s, e)
  isOpen.value = false
}

const clearRange = event => {
  event?.stopPropagation?.()
  draftStart.value = null
  draftEnd.value = null
  syncFlatpickr(null, null)
  emit('update:startDate', null)
  emit('update:endDate', null)
  emit('change', { startDate: null, endDate: null })
  isOpen.value = false
  nextTick(() => {
    isOpen.value = false
  })
}

watch(isOpen, opened => {
  if (opened) {
    draftStart.value = toIsoDate(props.startDate)
    draftEnd.value = toIsoDate(props.endDate)
    syncFlatpickr(draftStart.value, draftEnd.value)
  }
})

watch(() => [props.startDate, props.endDate], ([s, e]) => {
  if (!isOpen.value) {
    draftStart.value = toIsoDate(s)
    draftEnd.value = toIsoDate(e)
  }
})
</script>

<template>
  <VMenu
    v-model="isOpen"
    :close-on-content-click="false"
    location="bottom end"
    offset="6"
    :disabled="disabled"
  >
    <template #activator="{ props: menuProps }">
      <VTextField
        v-bind="menuProps"
        :model-value="displayValue"
        :title="displayValue || placeholder"
        :label="label"
        :placeholder="placeholder"
        :density="density"
        :disabled="disabled"
        variant="outlined"
        color="primary"
        hide-details="auto"
        readonly
        prepend-inner-icon="ri-calendar-event-line"
        class="date-range-trigger-input"
      >
        <template #append-inner>
          <VIcon
            v-if="hasValue && !disabled"
            icon="ri-close-circle-fill"
            size="18"
            class="me-1 text-medium-emphasis cursor-pointer date-range-clear-icon"
            title="Limpiar rango de fechas"
            @mousedown.stop.prevent
            @click.stop.prevent="clearRange"
          />
          <VIcon
            :icon="isOpen ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'"
            size="18"
            class="text-medium-emphasis"
          />
        </template>
      </VTextField>
    </template>

    <VCard class="date-range-popover rounded-xl border elevation-8 overflow-hidden" width="336">
      <!-- Accesos rápidos -->
      <div class="px-3 pt-3 pb-2 border-b date-range-presets">
        <div class="text-caption font-weight-semibold text-medium-emphasis mb-1.5 d-flex align-center gap-1">
          <VIcon icon="ri-sparkling-line" size="13" color="primary" />
          <span>Accesos rápidos</span>
        </div>
        <div class="d-flex flex-wrap gap-1.5">
          <VChip
            v-for="preset in presets"
            :key="preset.key"
            size="small"
            :color="activePresetKey === preset.key ? 'primary' : 'default'"
            :variant="activePresetKey === preset.key ? 'flat' : 'tonal'"
            class="font-weight-medium cursor-pointer"
            @click="applyPreset(preset)"
          >
            {{ preset.label }}
          </VChip>
        </div>
      </div>

      <!-- Calendario inline en modo rango -->
      <div class="date-range-calendar-wrap px-2 pt-2 pb-1 d-flex justify-center">
        <FlatPickr
          ref="pickerRef"
          v-model="internalValue"
          :config="flatpickrConfig"
          class="d-none"
        />
      </div>

      <!-- Resumen de selección actual y acciones -->
      <VDivider />
      <div class="px-3 py-2.5 d-flex align-center justify-space-between gap-2 bg-surface">
        <div class="text-caption text-medium-emphasis" style="line-height: 1.25;">
          <template v-if="draftStart && draftEnd">
            <span class="font-weight-semibold text-high-emphasis">{{ formatDisplayDate(draftStart) }}</span>
            <span class="mx-1">→</span>
            <span class="font-weight-semibold text-high-emphasis">{{ formatDisplayDate(draftEnd) }}</span>
          </template>
          <template v-else-if="draftStart">
            <span class="font-weight-semibold text-primary">{{ formatDisplayDate(draftStart) }}</span>
            <span class="d-block" style="font-size: 0.7rem;">Elige fecha fin o aplica este día</span>
          </template>
          <template v-else>
            <span>Elige fecha inicio y fin</span>
          </template>
        </div>

        <div class="d-flex align-center gap-1.5 flex-shrink-0">
          <VBtn
            v-if="hasValue || draftStart"
            size="x-small"
            variant="text"
            color="error"
            class="text-none font-weight-semibold"
            @click="clearRange"
          >
            Limpiar
          </VBtn>
          <VBtn
            v-if="draftStart"
            size="x-small"
            variant="flat"
            color="primary"
            class="text-none font-weight-semibold px-3"
            @click="applyDraft"
          >
            Aplicar
          </VBtn>
        </div>
      </div>
    </VCard>
  </VMenu>
</template>

<style lang="scss">
@use "flatpickr/dist/flatpickr.css";

.date-range-trigger-input {
  cursor: pointer;

  .v-field__input,
  input {
    cursor: pointer !important;
  }
}

.date-range-popover {
  .date-range-presets {
    background-color: rgba(var(--v-theme-on-surface), 0.02);
  }

  .date-range-calendar-wrap {
    .flatpickr-calendar.inline {
      box-shadow: none !important;
      border: none !important;
      background: transparent !important;
      width: 308px !important;
      top: 0 !important;
    }

    .flatpickr-months {
      padding: 4px 4px 8px;
      align-items: center;

      .flatpickr-month {
        color: rgba(var(--v-theme-on-surface), var(--v-high-emphasis-opacity));
        fill: rgba(var(--v-theme-on-surface), var(--v-high-emphasis-opacity));
        height: 32px;
      }

      .flatpickr-current-month {
        font-size: 0.92rem;
        font-weight: 700;
        padding-top: 4px;
        color: rgba(var(--v-theme-on-surface), var(--v-high-emphasis-opacity));

        .cur-month {
          font-weight: 700;
        }

        input.cur-year {
          font-weight: 700;
          color: inherit;
        }
      }

      .flatpickr-prev-month,
      .flatpickr-next-month {
        position: static;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border-radius: 8px;
        color: rgba(var(--v-theme-on-surface), 0.72);
        transition: background-color 0.15s ease, color 0.15s ease;

        &:hover {
          background-color: rgba(var(--v-theme-primary), 0.1);
          color: rgb(var(--v-theme-primary));
        }
      }
    }

    .flatpickr-weekdays {
      height: 26px;

      span.flatpickr-weekday {
        font-size: 0.72rem;
        font-weight: 700;
        color: rgba(var(--v-theme-on-surface), 0.55);
        background: transparent;
      }
    }

    .dayContainer {
      min-width: 308px;
      max-width: 308px;
      width: 308px;
    }

    .flatpickr-days {
      width: 308px;
    }

    .flatpickr-day {
      height: 36px;
      line-height: 36px;
      max-width: 44px;
      border-radius: 8px;
      font-size: 0.82rem;
      font-weight: 500;
      color: rgba(var(--v-theme-on-surface), var(--v-high-emphasis-opacity));
      border-color: transparent;

      &:hover {
        background-color: rgba(var(--v-theme-primary), 0.1);
        border-color: transparent;
      }

      &.today {
        border: 1px solid rgba(var(--v-theme-primary), 0.55);
        color: rgb(var(--v-theme-primary));
        font-weight: 700;
      }

      &.flatpickr-disabled,
      &.prevMonthDay,
      &.nextMonthDay {
        color: rgba(var(--v-theme-on-surface), 0.3);
      }

      &.inRange {
        background-color: rgba(var(--v-theme-primary), 0.14) !important;
        border-color: transparent !important;
        box-shadow: -5px 0 0 rgba(var(--v-theme-primary), 0.14), 5px 0 0 rgba(var(--v-theme-primary), 0.14) !important;
        border-radius: 0 !important;
        color: rgb(var(--v-theme-primary)) !important;
        font-weight: 600;
      }

      &.selected,
      &.startRange,
      &.endRange {
        background-color: rgb(var(--v-theme-primary)) !important;
        border-color: rgb(var(--v-theme-primary)) !important;
        color: #fff !important;
        font-weight: 700;
        box-shadow: none !important;
      }

      &.startRange {
        border-radius: 8px 0 0 8px !important;
      }

      &.endRange {
        border-radius: 0 8px 8px 0 !important;
      }

      &.startRange.endRange {
        border-radius: 8px !important;
      }
    }
  }
}
</style>
