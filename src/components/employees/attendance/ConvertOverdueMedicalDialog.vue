<script setup>
import { ref, computed, watch } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: { type: Boolean, default: false },
  novelty: { type: Object, default: null },
  employeeAvailableHours: { type: Number, default: 0 },
})

const emit = defineEmits(['update:isDialogVisible', 'saved'])
const { showNotification } = useGlobalToast()

const saving = ref(false)
const formError = ref('')
const targetMode = ref('vacation') // vacation | unpaid | absence
const notes = ref('')

const requiredHours = computed(() => Number(props.novelty?.hours ?? 0))
const currentBalance = computed(() => Number(props.employeeAvailableHours ?? 0))
const hasEnoughVacationBalance = computed(() => currentBalance.value + 0.001 >= requiredHours.value)
const resultingBalance = computed(() => Math.round((currentBalance.value - requiredHours.value) * 100) / 100)

const formatDaysHours = hours => {
  const safe = Math.max(0, Math.round(Number(hours || 0) * 100) / 100)
  const days = Math.floor((safe + 0.0001) / 8)
  let rem = Math.round((safe - days * 8) * 100) / 100
  if (Math.abs(rem) < 0.01) rem = 0
  return `${days}d ${rem}h`
}

watch(() => [props.isDialogVisible, props.novelty, props.employeeAvailableHours], ([visible]) => {
  if (!visible) return
  formError.value = ''
  notes.value = ''
  targetMode.value = hasEnoughVacationBalance.value ? 'vacation' : 'unpaid'
})

const close = () => emit('update:isDialogVisible', false)

const submit = async () => {
  if (!props.novelty?.id) return
  formError.value = ''

  if (targetMode.value === 'vacation' && !hasEnoughVacationBalance.value) {
    formError.value = 'El empleado no tiene saldo suficiente en vacaciones; elige Permiso sin goce o Falta injustificada.'
    return
  }

  saving.value = true
  try {
    const res = await $api(`attendance-vacations/novelties/${props.novelty.id}/convert-overdue`, {
      method: 'POST',
      body: {
        target_mode: targetMode.value,
        notes: notes.value?.trim() || null,
      },
    })

    showNotification(res.message || 'Novedad reclasificada correctamente', 'success')
    if (res.data?.balance_warning?.message) {
      showNotification(res.data.balance_warning.message, res.data.balance_warning.level === 'error' ? 'error' : 'warning')
    }
    emit('saved', res.data)
    close()
  } catch (err) {
    formError.value = err?.data?.message || 'No se pudo convertir la novedad médica.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <VDialog
    scrollable
    :model-value="isDialogVisible"
    max-width="580"
    persistent
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card elevation-24">
      <div class="custom-dialog-header-warning">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-exchange-line" />
        </div>
        <h3 class="custom-dialog-title">
          Plazo de Certificado Vencido
        </h3>
        <p class="custom-dialog-subtitle">
          Reclasificar novedad médica sin certificado adjunto tras vencer los 2 días laborables
        </p>
      </div>

      <VCardText class="pa-5">
        <VAlert v-if="formError" type="error" variant="tonal" density="compact" class="mb-4 rounded-lg" closable @click:close="formError = ''">
          {{ formError }}
        </VAlert>

        <!-- Datos de la novedad -->
        <div v-if="novelty" class="pa-3.5 rounded-xl border mb-4 bg-surface">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-1">
            <span class="font-weight-bold text-body-1 text-high-emphasis text-uppercase">
              {{ novelty.employee_name || novelty.employee?.full_name || 'Empleado' }}
            </span>
            <VChip size="x-small" color="error" variant="tonal" class="font-weight-bold">
              {{ novelty.voucher_deadline_label || 'Plazo vencido' }}
            </VChip>
          </div>
          <div class="text-body-2 text-medium-emphasis">
            Fecha novedad: <strong>{{ novelty.novelty_date }}</strong> · Duración: <strong>{{ requiredHours }}h</strong>
            <span v-if="novelty.voucher_due_date"> · Límite entrega: <strong>{{ novelty.voucher_due_date }}</strong></span>
          </div>
          <div class="text-caption text-medium-emphasis mt-1">
            Motivo: {{ novelty.reason }}
          </div>
        </div>

        <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2">
          Acción a aplicar sobre esta novedad
        </div>

        <VRadioGroup v-model="targetMode" hide-details class="mb-4">
          <VRadio value="vacation" color="primary" :disabled="!hasEnoughVacationBalance" class="mb-2">
            <template #label>
              <div>
                <div class="font-weight-semibold text-body-2 text-high-emphasis">
                  Convertir a descuento de vacaciones (-{{ requiredHours }}h)
                </div>
                <div v-if="hasEnoughVacationBalance" class="text-caption text-medium-emphasis">
                  Saldo actual: {{ currentBalance }}h ({{ formatDaysHours(currentBalance) }})
                  → Saldo resultante: <strong>{{ resultingBalance }}h ({{ formatDaysHours(resultingBalance) }})</strong>
                </div>
                <div v-else class="text-caption text-error font-weight-medium">
                  Saldo insuficiente en vacaciones (disponible: {{ currentBalance }}h; requerido: {{ requiredHours }}h).
                </div>
              </div>
            </template>
          </VRadio>

          <VRadio value="unpaid" color="secondary" class="mb-2">
            <template #label>
              <div>
                <div class="font-weight-semibold text-body-2 text-high-emphasis">
                  Marcar como Permiso sin goce de sueldo
                </div>
                <div class="text-caption text-medium-emphasis">
                  No descuenta horas de la bolsa de 80h de vacaciones.
                </div>
              </div>
            </template>
          </VRadio>

          <VRadio value="absence" color="error">
            <template #label>
              <div>
                <div class="font-weight-semibold text-body-2 text-high-emphasis">
                  Marcar como Falta injustificada
                </div>
                <div class="text-caption text-medium-emphasis">
                  No descuenta horas de vacaciones y queda registrada como falta.
                </div>
              </div>
            </template>
          </VRadio>
        </VRadioGroup>

        <VAlert
          v-if="targetMode === 'vacation' && hasEnoughVacationBalance && resultingBalance <= 0"
          type="warning"
          variant="tonal"
          density="compact"
          class="mb-4 rounded-lg"
        >
          Atención: esta conversión dejará el saldo de vacaciones del empleado en <strong>0.00h disponibles</strong>.
        </VAlert>

        <VTextarea
          v-model="notes"
          label="Observación administrativa (opcional)"
          placeholder="Ej: No presentó certificado IESS dentro del plazo de 2 días laborables..."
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
          :color="targetMode === 'vacation' ? 'primary' : targetMode === 'absence' ? 'error' : 'secondary'"
          variant="elevated"
          :loading="saving"
          prepend-icon="ri-check-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          Confirmar Reclasificación
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
