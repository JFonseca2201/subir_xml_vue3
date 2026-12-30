<script setup>
import { getBrandNameById } from '@/data/vehicleBrands.js'

defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  reminder: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue', 'whatsapp', 'email', 'update-status'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="520"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard
      v-if="reminder"
      class="rounded-xl overflow-hidden"
    >
      <div class="custom-dialog-header-primary pa-4 d-flex justify-space-between align-center text-white">
        <div class="d-flex align-center gap-3">
          <VAvatar
            color="white"
            variant="tonal"
            size="40"
          >
            <VIcon
              :icon="reminder.category_icon"
              size="22"
              color="white"
            />
          </VAvatar>
          <div>
            <h3 class="text-subtitle-1 font-weight-bold text-white mb-0">
              Recordatorio Preventivo
            </h3>
            <p
              class="text-caption text-white opacity-80 mb-0 text-truncate"
              style="max-width: 320px;"
            >
              {{ reminder.title }}
            </p>
          </div>
        </div>
        <VBtn
          icon="ri-close-line"
          variant="text"
          color="white"
          size="small"
          @click="close"
        />
      </div>

      <VCardText class="pa-4 pt-4">
        <VRow>
          <VCol
            cols="12"
            class="mb-2"
          >
            <div
              class="pa-3 rounded-lg d-flex justify-space-between align-center"
              style="background-color: rgba(var(--v-theme-primary), 0.08); border: 1px dashed rgba(var(--v-theme-primary), 0.3);"
            >
              <div>
                <span class="text-caption text-medium-emphasis">Fecha Estimada</span>
                <div class="font-weight-bold text-primary text-body-1">
                  {{ reminder.scheduled_date }}
                </div>
              </div>
              <div class="text-right">
                <span class="text-caption text-medium-emphasis">Kilometraje Objetivo</span>
                <div class="font-weight-bold text-h6 text-success">
                  {{ Number(reminder.target_mileage).toLocaleString() }} KM
                </div>
              </div>
            </div>
          </VCol>

          <VCol cols="6">
            <span class="text-caption text-medium-emphasis">Vehículo / Placa</span>
            <div class="font-weight-bold text-body-2">
              {{ reminder.vehicle?.license_plate }}
            </div>
            <div class="text-caption text-medium-emphasis">
              {{ getBrandNameById(reminder.vehicle?.brand) }} {{ reminder.vehicle?.model }} ({{ reminder.vehicle?.usage_type ? String(reminder.vehicle.usage_type).toUpperCase() : 'PARTICULAR' }})
            </div>
          </VCol>

          <VCol cols="6">
            <span class="text-caption text-medium-emphasis">Cliente</span>
            <div class="font-weight-bold text-body-2 text-truncate">
              {{ reminder.client?.full_name }}
            </div>
            <div class="text-caption text-medium-emphasis">
              Telf: {{ reminder.client?.phone || 'Sin teléfono' }}
            </div>
          </VCol>

          <VCol cols="6">
            <span class="text-caption text-medium-emphasis">Último Servicio Realizado</span>
            <div class="font-weight-medium text-body-2">
              {{ Number(reminder.last_service_mileage).toLocaleString() }} KM
            </div>
            <div class="text-caption text-medium-emphasis">
              {{ reminder.last_service_date }}
            </div>
          </VCol>

          <VCol cols="6">
            <span class="text-caption text-medium-emphasis">Tasa de Uso Estimada</span>
            <div class="font-weight-bold text-info text-body-2">
              {{ reminder.avg_daily_km }} KM / día
            </div>
            <div class="text-caption text-medium-emphasis">
              Intervalo: +{{ Number(reminder.interval_km || 10000).toLocaleString() }} KM
            </div>
          </VCol>

          <VCol
            v-if="reminder.description"
            cols="12"
          >
            <span class="text-caption text-medium-emphasis">Descripción / Notas</span>
            <div class="text-body-2 pa-2 rounded bg-light">
              {{ reminder.description }}
            </div>
          </VCol>

          <VCol
            v-if="reminder.notified_at"
            cols="12"
          >
            <VAlert
              type="info"
              variant="tonal"
              density="compact"
              class="text-caption mb-0"
            >
              Notificado el {{ reminder.notified_at }} vía {{ reminder.notification_channel || 'WhatsApp' }}
            </VAlert>
          </VCol>
        </VRow>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex flex-wrap justify-space-between align-center gap-2 bg-surface">
        <div class="d-flex gap-2">
          <VBtn
            color="success"
            variant="elevated"
            prepend-icon="ri-whatsapp-line"
            class="rounded-lg font-weight-bold"
            @click="emit('whatsapp', reminder)"
          >
            WhatsApp
          </VBtn>
          <VBtn
            color="primary"
            variant="elevated"
            prepend-icon="ri-mail-send-line"
            class="rounded-lg font-weight-bold"
            @click="emit('email', reminder)"
          >
            Correo
          </VBtn>
        </div>

        <div class="d-flex gap-2">
          <VBtn
            v-if="reminder.status !== 'scheduled'"
            color="info"
            variant="tonal"
            prepend-icon="ri-calendar-check-line"
            class="rounded-lg font-weight-semibold"
            @click="emit('update-status', reminder, 'scheduled')"
          >
            Agendar
          </VBtn>
          <VBtn
            v-if="reminder.status !== 'completed'"
            color="success"
            variant="tonal"
            prepend-icon="ri-check-double-line"
            class="rounded-lg font-weight-semibold"
            @click="emit('update-status', reminder, 'completed')"
          >
            Completado
          </VBtn>
        </div>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
