<script setup>
import { ref, watch } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: { type: Boolean, default: false },
  schedules: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:isDialogVisible', 'saved'])
const { showNotification } = useGlobalToast()

const saving = ref(false)
const rows = ref([])

const parseTimeToMinutes = t => {
  if (!t || !t.includes(':')) return null
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

const recalculateRowHours = row => {
  if (!row.is_working_day) {
    row.expected_hours = 0
    row.lunch_minutes = 0
    return
  }
  const s = parseTimeToMinutes(row.start_time)
  const e = parseTimeToMinutes(row.end_time)
  if (s !== null && e !== null && e > s) {
    const netMin = Math.max(0, e - s - Number(row.lunch_minutes || 0))
    row.expected_hours = Math.round((netMin / 60) * 100) / 100
  }
}

watch(() => props.isDialogVisible, visible => {
  if (visible) {
    rows.value = (props.schedules || []).map(item => ({
      day_of_week: Number(item.day_of_week),
      day_name: item.day_name,
      is_working_day: Boolean(item.is_working_day),
      start_time: item.start_time || (item.day_of_week === 6 ? '09:00' : '08:00'),
      end_time: item.end_time || (item.day_of_week === 6 ? '16:00' : '17:00'),
      lunch_minutes: Number(item.lunch_minutes ?? 60),
      expected_hours: Number(item.expected_hours ?? 8),
      late_tolerance_minutes: Number(item.late_tolerance_minutes ?? 10),
    }))
  }
})

const close = () => emit('update:isDialogVisible', false)

const submit = async () => {
  saving.value = true
  try {
    const payload = rows.value.map(r => ({
      day_of_week: r.day_of_week,
      is_working_day: Boolean(r.is_working_day),
      expected_hours: r.is_working_day ? Number(r.expected_hours || 0) : 0,
      start_time: r.is_working_day ? (r.start_time || null) : null,
      end_time: r.is_working_day ? (r.end_time || null) : null,
      lunch_minutes: r.is_working_day ? Number(r.lunch_minutes || 0) : 0,
      late_tolerance_minutes: r.is_working_day ? Number(r.late_tolerance_minutes || 0) : 0,
    }))

    const res = await $api('attendance-vacations/schedules', {
      method: 'PUT',
      body: { schedules: payload },
    })

    showNotification(res.message || 'Jornada semanal actualizada', 'success')
    emit('saved', res.schedules)
    close()
  } catch (err) {
    showNotification(err?.data?.message || 'Error al guardar la configuración de horarios', 'error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <VDialog
    scrollable
    :model-value="isDialogVisible"
    max-width="920"
    persistent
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
          <VIcon icon="ri-calendar-todo-line" />
        </div>
        <h3 class="custom-dialog-title">
          Configuración de Jornada Semanal
        </h3>
        <p class="custom-dialog-subtitle">
          Define horarios, almuerzo, horas esperadas y tolerancia de atraso por día
        </p>
      </div>

      <VCardText class="pa-5">
        <VTable density="compact" class="border rounded-xl overflow-hidden">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="font-weight-bold text-uppercase py-3">Día</th>
              <th class="text-center font-weight-bold text-uppercase py-3">Laborable</th>
              <th class="font-weight-bold text-uppercase py-3">Entrada</th>
              <th class="font-weight-bold text-uppercase py-3">Salida</th>
              <th class="font-weight-bold text-uppercase py-3" style="width: 118px;">Almuerzo (m)</th>
              <th class="font-weight-bold text-uppercase py-3" style="width: 112px;">Horas Esp.</th>
              <th class="font-weight-bold text-uppercase py-3" style="width: 115px;">Toler. (m)</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.day_of_week">
              <td class="font-weight-bold text-body-2 text-high-emphasis py-2">{{ row.day_name }}</td>
              <td class="text-center py-2">
                <VSwitch
                  v-model="row.is_working_day"
                  color="primary"
                  density="compact"
                  hide-details
                  inline
                  @update:model-value="recalculateRowHours(row)"
                />
              </td>
              <td class="py-2">
                <VTextField
                  v-model="row.start_time"
                  type="time"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details
                  :disabled="!row.is_working_day"
                  @update:model-value="recalculateRowHours(row)"
                />
              </td>
              <td class="py-2">
                <VTextField
                  v-model="row.end_time"
                  type="time"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details
                  :disabled="!row.is_working_day"
                  @update:model-value="recalculateRowHours(row)"
                />
              </td>
              <td class="py-2">
                <VTextField
                  v-model.number="row.lunch_minutes"
                  type="number"
                  min="0"
                  max="240"
                  step="15"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details
                  :disabled="!row.is_working_day"
                  @update:model-value="recalculateRowHours(row)"
                />
              </td>
              <td class="py-2">
                <VTextField
                  v-model.number="row.expected_hours"
                  type="number"
                  min="0"
                  max="24"
                  step="0.5"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details
                  :disabled="!row.is_working_day"
                />
              </td>
              <td class="py-2">
                <VTextField
                  v-model.number="row.late_tolerance_minutes"
                  type="number"
                  min="0"
                  max="120"
                  step="5"
                  variant="outlined"
                  density="compact"
                  color="primary"
                  hide-details
                  :disabled="!row.is_working_day"
                />
              </td>
            </tr>
          </tbody>
        </VTable>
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
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          Guardar Horarios
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
