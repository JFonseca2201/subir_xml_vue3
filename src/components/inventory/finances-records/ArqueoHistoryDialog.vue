<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  search: {
    type: String,
    default: '',
  },
  loading: {
    type: Boolean,
    default: false,
  },
  items: {
    type: Array,
    default: () => [],
  },
  latestOverallCount: {
    type: Object,
    default: null,
  },
  activeDate: {
    type: String,
    default: '',
  },
  total: {
    type: Number,
    default: 0,
  },
  page: {
    type: Number,
    default: 1,
  },
  lastPage: {
    type: Number,
    default: 1,
  },
  extractYMD: {
    type: Function,
    required: true,
  },
  formatDateDMY: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:search',
  'update:page',
  'search',
  'view-detail',
  'select-date',
])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="1200"
    :fullscreen="$vuetify.display.smAndDown"
    scrollable
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card rounded-xl overflow-hidden">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon
            icon="ri-history-line"
            size="24"
          />
        </div>
        <h3 class="custom-dialog-title">
          Historial y Búsqueda de Cuadres de Caja
        </h3>
        <p class="custom-dialog-subtitle">
          Consulta los arqueos guardados, fechas, observaciones y billetes registrados
        </p>
      </div>

      <VDivider />

      <div class="pa-4 bg-slate-50 border-b">
        <div class="d-flex align-center gap-3 flex-wrap">
          <VTextField
            :model-value="search"
            placeholder="Buscar por fecha (ej: 2026-09-22), responsable u observación..."
            density="compact"
            variant="outlined"
            prepend-inner-icon="ri-search-line"
            clearable
            hide-details
            class="flex-grow-1 bg-white"
            @update:model-value="val => emit('update:search', val)"
            @keyup.enter="emit('search', 1)"
            @click:clear="emit('update:search', ''); emit('search', 1)"
          />
          <VBtn
            color="primary"
            variant="flat"
            class="text-none font-weight-bold px-5"
            prepend-icon="ri-search-line"
            :loading="loading"
            @click="emit('search', 1)"
          >
            Buscar
          </VBtn>
        </div>
      </div>

      <VCardText
        class="pa-0"
        style="max-height: 520px;"
      >
        <div
          v-if="!loading && (!items || items.length === 0)"
          class="pa-8 text-center"
        >
          <VIcon
            size="48"
            color="medium-emphasis"
            class="mb-2"
          >
            ri-folder-history-line
          </VIcon>
          <p class="text-body-1 font-weight-medium text-slate-700 mb-1">
            No se encontraron cuadres registrados
          </p>
          <p class="text-caption text-medium-emphasis mb-0">
            Prueba con otros términos de búsqueda o registra el primer arqueo del día.
          </p>
        </div>

        <div v-else>
          <div class="d-md-none d-flex flex-column gap-3 pa-3">
            <template v-if="loading">
              <div
                v-for="n in 4"
                :key="'mob-hist-skel-' + n"
                class="pa-3 rounded-xl border bg-surface"
              >
                <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
                  <div class="shimmer-line w-40" />
                  <div class="shimmer-chip w-25" />
                </div>
                <div class="shimmer-line w-60 mb-2" />
                <div class="d-flex align-center justify-space-between pt-2 border-t">
                  <div class="shimmer-line w-30" />
                  <div class="d-flex gap-1">
                    <div class="shimmer-button w-25" />
                  </div>
                </div>
              </div>
            </template>
            <template v-else>
              <div
                v-for="item in items"
                :key="`history-mob-${item.id}`"
                class="pa-3 rounded-xl border bg-surface"
                :class="{ 'border-primary': extractYMD(item.count_date) === activeDate }"
              >
                <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
                  <div class="d-flex align-center gap-1.5 font-weight-black text-body-2 font-mono">
                    <VIcon
                      icon="ri-calendar-line"
                      size="16"
                      color="primary"
                    />
                    <span>{{ formatDateDMY(item.count_date) }}</span>
                    <VChip
                      v-if="latestOverallCount && extractYMD(latestOverallCount.count_date) === extractYMD(item.count_date)"
                      size="x-small"
                      color="primary"
                      variant="tonal"
                      class="font-weight-bold ms-1"
                    >
                      ★ Último
                    </VChip>
                  </div>
                  <VChip
                    v-if="item.is_sealed"
                    color="error"
                    variant="tonal"
                    size="x-small"
                    class="font-weight-bold"
                  >
                    <VIcon
                      start
                      icon="ri-lock-line"
                      size="11"
                    />
                    Sellado
                  </VChip>
                  <VChip
                    v-else
                    color="success"
                    variant="tonal"
                    size="x-small"
                    class="font-weight-bold"
                  >
                    <VIcon
                      start
                      icon="ri-check-line"
                      size="11"
                    />
                    Registrado
                  </VChip>
                </div>

                <div class="d-flex align-center justify-space-between text-caption text-medium-emphasis mb-2">
                  <span>Resp: <strong>{{ item.user?.name || 'Sistema' }}</strong></span>
                  <span
                    v-if="item.notes"
                    class="text-truncate"
                    style="max-width: 160px;"
                  >{{ item.notes }}</span>
                </div>

                <div class="d-flex align-center justify-space-between pt-2 border-t flex-wrap gap-2">
                  <div>
                    <span
                      class="text-caption text-medium-emphasis d-block"
                      style="font-size: 0.68rem;"
                    >TOTAL GENERAL</span>
                    <span class="text-subtitle-1 font-weight-black text-slate-900 font-mono">
                      {{ formatCurrency(item.grand_total) }}
                    </span>
                  </div>
                  <div class="d-flex align-center gap-1.5 ms-auto">
                    <VBtn
                      variant="tonal"
                      color="primary"
                      size="small"
                      prepend-icon="ri-eye-line"
                      @click="emit('view-detail', item)"
                    >
                      Desglose
                    </VBtn>
                    <VBtn
                      v-if="extractYMD(item.count_date) !== activeDate"
                      variant="elevated"
                      color="primary"
                      size="small"
                      prepend-icon="ri-arrow-right-line"
                      @click="emit('select-date', item.count_date)"
                    >
                      Cargar
                    </VBtn>
                    <VChip
                      v-else
                      color="primary"
                      variant="flat"
                      size="small"
                      class="font-weight-bold"
                    >
                      Activo
                    </VChip>
                  </div>
                </div>
              </div>
            </template>
          </div>

          <VTable
            hover
            class="d-none d-md-block text-no-wrap"
          >
            <thead>
              <tr class="bg-slate-50 text-caption font-weight-bold text-slate-700">
                <th
                  class="py-3 px-4 text-left"
                  style="min-width: 170px;"
                >
                  FECHA DE CORTE
                </th>
                <th class="py-3 px-4 text-left">
                  RESPONSABLE
                </th>
                <th
                  class="py-3 px-4 text-left"
                  style="min-width: 220px;"
                >
                  TOTAL EFECTIVO
                </th>
                <th class="py-3 px-right text-right">
                  TOTALES
                </th>
                <th
                  class="py-3 px-4 text-left"
                  style="min-width: 220px;"
                >
                  OBSERVACIONES
                </th>
                <th class="py-3 px-4 text-center">
                  ESTADO
                </th>
                <th class="py-3 px-4 text-center">
                  ACCIÓN
                </th>
              </tr>
            </thead>
            <tbody>
              <template v-if="loading">
                <tr
                  v-for="n in 5"
                  :key="'hist-skel-' + n"
                  class="skeleton-row align-middle"
                >
                  <td class="py-3 px-4">
                    <div class="shimmer-line w-60" />
                  </td>
                  <td class="py-3 px-4">
                    <div class="d-flex align-center gap-2">
                      <div
                        class="shimmer-avatar"
                        style="width: 26px; height: 26px;"
                      />
                      <div class="shimmer-line w-40" />
                    </div>
                  </td>
                  <td class="py-3 px-4">
                    <div class="d-flex align-center gap-3">
                      <div class="shimmer-line w-40" />
                      <div class="shimmer-button w-25" />
                    </div>
                  </td>
                  <td class="py-3 px-4 text-right">
                    <div class="shimmer-line w-50 ms-auto mb-1" />
                    <div class="shimmer-line w-40 ms-auto" />
                  </td>
                  <td class="py-3 px-4">
                    <div class="shimmer-line w-75" />
                  </td>
                  <td class="py-3 px-4 text-center">
                    <div class="shimmer-chip w-40 mx-auto" />
                  </td>
                  <td class="py-3 px-4 text-center">
                    <div class="shimmer-button w-40 mx-auto" />
                  </td>
                </tr>
              </template>
              <template v-else>
                <tr
                  v-for="item in items"
                  :key="`history-row-${item.id}`"
                  :class="{ 'bg-primary-tonal': extractYMD(item.count_date) === activeDate }"
                >
                  <td class="py-3 px-4">
                    <div class="d-flex align-center gap-2">
                      <VIcon
                        :icon="extractYMD(item.count_date) === activeDate ? 'ri-calendar-check-fill' : 'ri-calendar-line'"
                        :color="extractYMD(item.count_date) === activeDate ? 'primary' : 'secondary'"
                        size="20"
                      />
                      <div>
                        <div class="font-weight-black text-slate-900 font-mono text-body-1">
                          {{ formatDateDMY(item.count_date) }}
                        </div>
                        <div
                          v-if="latestOverallCount && extractYMD(latestOverallCount.count_date) === extractYMD(item.count_date)"
                          class="mt-0.5"
                        >
                          <VChip
                            size="x-small"
                            color="primary"
                            variant="tonal"
                            class="font-weight-bold"
                          >
                            ★ Último cuadre
                          </VChip>
                        </div>
                      </div>
                    </div>
                  </td>

                  <td class="py-3 px-4">
                    <div class="d-flex align-center gap-2">
                      <VAvatar
                        size="26"
                        color="primary"
                        variant="tonal"
                        class="text-caption font-weight-bold"
                      >
                        {{ (item.user?.name || 'U').charAt(0).toUpperCase() }}
                      </VAvatar>
                      <span class="text-body-2 text-slate-800 font-weight-medium">
                        {{ item.user?.name || 'Sistema' }}
                      </span>
                    </div>
                  </td>

                  <td class="py-3 px-4">
                    <div class="d-flex align-center gap-3">
                      <span class="font-mono font-weight-black text-subtitle-1 text-success">
                        {{ formatCurrency(item.cash_total) }}
                      </span>
                      <VBtn
                        variant="tonal"
                        color="primary"
                        density="compact"
                        size="small"
                        class="text-none font-weight-bold px-3 rounded-lg"
                        prepend-icon="ri-eye-line"
                        @click="emit('view-detail', item)"
                      >
                        Ver desglose
                      </VBtn>
                    </div>
                  </td>

                  <td class="py-3 px-4 text-right">
                    <div class="font-mono font-weight-black text-subtitle-1 text-slate-900">
                      {{ formatCurrency(item.grand_total) }}
                    </div>
                    <div class="text-caption text-slate-500 font-mono">
                      Bancos: {{ formatCurrency((parseFloat(item.pichincha_total) || 0) + (parseFloat(item.guayaquil_total) || 0)) }}
                    </div>
                  </td>

                  <td class="py-3 px-4">
                    <div
                      style="max-width: 240px; min-width: 160px;"
                      class="text-wrap"
                    >
                      <div
                        v-if="item.observations"
                        class="d-flex align-start gap-1"
                      >
                        <VIcon
                          icon="ri-message-3-line"
                          size="14"
                          color="primary"
                          class="mt-0.5 flex-shrink-0"
                        />
                        <span class="text-caption text-slate-800 font-weight-medium">
                          {{ item.observations }}
                        </span>
                      </div>
                      <span
                        v-else
                        class="text-caption text-medium-emphasis italic"
                      >
                        Sin observaciones
                      </span>
                    </div>
                  </td>

                  <td class="py-3 px-4 text-center">
                    <VChip
                      v-if="item.is_sealed"
                      color="error"
                      variant="tonal"
                      size="small"
                      class="font-weight-bold"
                    >
                      <VIcon
                        start
                        icon="ri-lock-line"
                        size="12"
                      />
                      Sellado
                    </VChip>
                    <VChip
                      v-else
                      color="success"
                      variant="tonal"
                      size="small"
                      class="font-weight-bold"
                    >
                      <VIcon
                        start
                        icon="ri-check-line"
                        size="12"
                      />
                      Registrado
                    </VChip>
                  </td>

                  <td class="py-3 px-4 text-center">
                    <VBtn
                      v-if="extractYMD(item.count_date) !== activeDate"
                      color="primary"
                      variant="tonal"
                      size="small"
                      class="text-none font-weight-bold"
                      prepend-icon="ri-arrow-right-line"
                      @click="emit('select-date', item.count_date)"
                    >
                      Cargar
                    </VBtn>
                    <VChip
                      v-else
                      color="primary"
                      variant="flat"
                      size="small"
                      class="font-weight-bold"
                    >
                      Activo
                    </VChip>
                  </td>
                </tr>
              </template>
            </tbody>
          </VTable>
        </div>
      </VCardText>

      <VDivider />

      <div class="pa-4 bg-white d-flex justify-space-between align-center flex-wrap gap-3 border-t">
        <span class="text-caption text-medium-emphasis">
          Total de registros: <strong class="text-high-emphasis">{{ total }}</strong>
        </span>
        <VPagination
          v-if="lastPage > 1"
          :model-value="page"
          :length="lastPage"
          :disabled="loading"
          rounded="circle"
          :total-visible="$vuetify.display.xs ? 4 : 7"
          density="comfortable"
          color="primary"
          class="my-0"
          @update:model-value="val => { emit('update:page', val); emit('search', val) }"
        />
      </div>
    </VCard>
  </VDialog>
</template>
