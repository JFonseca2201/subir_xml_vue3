<script setup>
import { getBrandNameById } from '@/data/vehicleBrands'

defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  client: {
    type: Object,
    default: null,
  },
  vehicles: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:modelValue', 'select', 'register-new'])

const close = () => {
  emit('update:modelValue', false)
}

const registerNew = () => {
  close()
  emit('register-new')
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="580"
    scrollable
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-car-line" />
        </div>
        <h3 class="custom-dialog-title">
          Vehículos Registrados del Cliente
        </h3>
        <p class="custom-dialog-subtitle">
          Selecciona el vehículo asociado a la venta
        </p>
      </div>

      <VCardText
        class="pa-5 bg-surface"
        style="max-height: 440px;"
      >
        <div
          v-if="client"
          class="mb-4 pa-3 rounded-lg border d-flex align-center justify-space-between gap-3"
          style="background-color: #f8fafc; border-color: #e2e8f0 !important;"
        >
          <div class="d-flex align-center gap-2 min-w-0">
            <VIcon
              icon="ri-user-line"
              size="17"
              color="primary"
              class="flex-shrink-0"
            />
            <div class="text-caption text-high-emphasis text-truncate">
              <span class="text-medium-emphasis">Cliente:</span>
              <strong class="ms-1">{{ client.full_name || client.name }}</strong>
            </div>
          </div>
          <VChip
            size="x-small"
            color="primary"
            variant="tonal"
            class="font-weight-semibold flex-shrink-0"
          >
            {{ vehicles.length }} {{ vehicles.length === 1 ? 'vehículo' : 'vehículos' }}
          </VChip>
        </div>

        <div class="d-flex flex-column gap-3">
          <div
            v-for="veh in vehicles"
            :key="veh.id"
            class="wo-vehicle-option-row d-flex align-center justify-space-between gap-3 pa-3 rounded-lg border bg-white cursor-pointer"
            @click="emit('select', veh)"
          >
            <div class="d-flex align-center gap-3 min-w-0 flex-grow-1">
              <VAvatar
                size="40"
                color="primary"
                variant="tonal"
                rounded="lg"
                class="flex-shrink-0"
              >
                <VIcon
                  icon="ri-car-fill"
                  size="20"
                />
              </VAvatar>
              <div class="d-flex flex-column min-w-0 flex-grow-1">
                <div class="d-flex align-center gap-2 flex-wrap">
                  <span class="font-mono font-weight-bold text-high-emphasis text-body-2">
                    {{ veh.formatted_plate || veh.license_plate }}
                  </span>
                  <VChip
                    size="x-small"
                    color="primary"
                    variant="tonal"
                    class="font-weight-semibold"
                  >
                    {{ getBrandNameById(veh.brand?.name || veh.brand || veh.brand_id) }}
                  </VChip>
                </div>
                <div
                  class="text-caption text-high-emphasis font-weight-medium text-truncate mt-0.5"
                  :title="veh.model || 'Sin modelo especificado'"
                >
                  {{ veh.model || 'Sin modelo especificado' }}
                </div>
                <div
                  v-if="veh.year || veh.color"
                  class="d-flex align-center gap-1.5 mt-0.5 text-caption text-medium-emphasis"
                  style="font-size: 11px;"
                >
                  <span v-if="veh.year">Año: {{ veh.year }}</span>
                  <span v-if="veh.year && veh.color">•</span>
                  <span v-if="veh.color">Color: {{ String(veh.color).toUpperCase() }}</span>
                </div>
              </div>
            </div>

            <VBtn
              size="small"
              variant="tonal"
              color="primary"
              append-icon="ri-check-line"
              class="rounded-lg font-weight-semibold text-none px-3 flex-shrink-0"
              @click.stop="emit('select', veh)"
            >
              Elegir
            </VBtn>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 bg-surface d-flex align-center justify-space-between flex-wrap gap-2">
        <VBtn
          variant="elevated"
          color="primary"
          prepend-icon="ri-add-line"
          class="rounded-lg font-weight-bold px-5"
          height="40"
          @click="registerNew"
        >
          Registrar Nuevo Vehículo
        </VBtn>
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg font-weight-medium px-5"
          height="40"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
