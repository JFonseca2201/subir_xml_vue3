<script setup>
import { getBrandNameById } from '@/data/vehicleBrands.js'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  reminder: {
    type: Object,
    default: null,
  },
  form: {
    type: Object,
    required: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="560"
    persistent
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard
      v-if="reminder"
      class="custom-dialog-card elevation-24 rounded-xl overflow-hidden"
    >
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="loading"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon
            icon="ri-mail-send-line"
            size="26"
          />
        </div>
        <h3 class="custom-dialog-title">
          Enviar Correo de Mantenimiento
        </h3>
        <p class="custom-dialog-subtitle">
          Confirmación y vista previa de notificación al cliente
        </p>
      </div>

      <VCardText class="pa-5">
        <div
          class="pa-3 rounded-lg mb-4 d-flex justify-space-between align-center"
          style="background-color: rgba(var(--v-theme-primary), 0.08); border: 1px dashed rgba(var(--v-theme-primary), 0.35);"
        >
          <div>
            <div class="font-weight-bold text-body-2 text-high-emphasis d-flex align-center gap-1">
              <VIcon
                icon="ri-car-line"
                size="18"
                color="primary"
              />
              {{ reminder.vehicle?.license_plate }} - {{ getBrandNameById(reminder.vehicle?.brand) || reminder.vehicle?.brand_name || reminder.vehicle?.brand }} {{ reminder.vehicle?.model }}
            </div>
            <div class="text-caption text-medium-emphasis mt-1">
              Cliente: <strong>{{ reminder.client?.full_name || 'Sin nombre' }}</strong>
            </div>
          </div>
          <div class="text-right">
            <VChip
              size="small"
              color="primary"
              variant="flat"
              class="font-weight-bold"
            >
              {{ Number(reminder.target_mileage).toLocaleString() }} KM
            </VChip>
            <div class="text-caption text-medium-emphasis mt-1">
              +{{ Number(reminder.interval_km || 10000).toLocaleString() }} KM cumplidos
            </div>
          </div>
        </div>

        <div class="d-flex flex-column gap-3">
          <div>
            <label class="text-caption font-weight-bold text-high-emphasis mb-1 d-block">
              Correo Electrónico Destinatario *
            </label>
            <VTextField
              v-model="props.form.email"
              placeholder="correo@ejemplo.com"
              type="email"
              density="comfortable"
              prepend-inner-icon="ri-mail-line"
              class="email-clean-input"
              hint="Puedes editar o ingresar el correo al que se enviará la notificación."
              persistent-hint
              :disabled="loading"
            />
          </div>

          <div>
            <label class="text-caption font-weight-bold text-high-emphasis mb-1 d-block">
              Asunto del Correo
            </label>
            <VTextField
              v-model="props.form.subject"
              density="comfortable"
              prepend-inner-icon="ri-mail-star-line"
              class="subject-clean-input"
            />
          </div>

          <div
            class="pa-3 rounded-lg"
            style="background-color: rgba(var(--v-theme-surface), 1); border: 1px solid rgba(var(--v-theme-on-surface), 0.1); font-size: 0.75rem;"
          >
            <div class="font-weight-bold text-caption text-primary mb-1 d-flex align-center gap-1">
              <VIcon
                icon="ri-file-text-line"
                size="14"
              />
              Mensaje que recibirá el cliente:
            </div>
            <p class="mb-1 text-medium-emphasis">
              ¡Hola, <strong>{{ reminder.client?.full_name || 'Estimado cliente' }}</strong>!
            </p>
            <p class="mb-1 text-medium-emphasis">
              De acuerdo a nuestro registro de control, tu vehículo <strong>{{ getBrandNameById(reminder.vehicle?.brand) || reminder.vehicle?.brand_name || reminder.vehicle?.brand }} {{ reminder.vehicle?.model }} (Placa: {{ reminder.vehicle?.license_plate }})</strong> ya ha cumplido el ciclo de los <strong>{{ Number(reminder.interval_km || 10000).toLocaleString() }} KM</strong> desde su último mantenimiento, alcanzando los <strong>{{ Number(reminder.target_mileage).toLocaleString() }} KM</strong>.
            </p>
            <p class="mb-0 text-medium-emphasis">
              Servicio preventivo: <strong>{{ reminder.title }}</strong>.
            </p>
          </div>

          <VAlert
            v-if="reminder.status === 'notified'"
            type="info"
            variant="tonal"
            density="compact"
            class="text-caption mb-0"
          >
            Este vehículo ya fue notificado previamente el {{ reminder.notified_at }}. Al enviar nuevamente, se registrará como un reenvío.
          </VAlert>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          :disabled="loading"
          @click="close"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-send-plane-fill"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="loading"
          @click="emit('confirm')"
        >
          {{ reminder.status === 'notified' ? 'Reenviar Correo' : 'Enviar Correo Ahora' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
