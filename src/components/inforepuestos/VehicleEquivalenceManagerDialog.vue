<script setup>
import { ref, watch, computed } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
})

const emit = defineEmits(['update:isDialogVisible', 'updated'])

const { showNotification } = useGlobalToast()

// Table state
const equivalences = ref([])
const loading = ref(false)
const page = ref(1)
const perPage = ref(12)
const totalPages = ref(1)
const totalItems = ref(0)
const totalAllRecords = ref(0)

// Filters
const search = ref('')
const categoryFilter = ref('ALL')
const fitTypeFilter = ref('ALL')
const availableCategories = ref([])
const availableFitTypes = ref([])

// Import / Template state
const fileInputRef = ref(null)
const isImporting = ref(false)
const isDownloadingTemplate = ref(false)
const importSummary = ref(null)

// Create / Edit sub-dialog
const isFormOpen = ref(false)
const isSaving = ref(false)
const editingRecord = ref(null)

const defaultForm = () => ({
  category: '',
  source_model: '',
  compatible_model: '',
  position: 'Delantero y Posterior',
  reference_codes: '',
  fit_type: 'Calce Directo',
  technical_detail: '',
  source_certainty: 'Confirmado Luxury Evys',
  is_bidirectional: true,
})

const form = ref(defaultForm())

// Delete confirmation sub-dialog
const isDeleteOpen = ref(false)
const isDeleting = ref(false)
const recordToDelete = ref(null)

const positionSuggestions = [
  'Delantero y Posterior',
  'Delantero',
  'Posterior',
  'Posterior (Ojo-Ojo)',
  'Base de Amortiguador Delantera',
  'Bases Delanteras / Plataforma',
]

const fitTypeSuggestions = [
  'Calce Directo',
  'Calce Directo (Verificar Año)',
  'Adaptación Menor (Bocín)',
  'Adaptación Menor (Base / Corredera)',
  'Adaptación Menor (Plato)',
  'Plataforma Gemela (Verificar)',
  'Referencia Taller (Verificar Muestra)',
]

const categoryFilterOptions = computed(() => [
  { title: 'Todas las Categorías', value: 'ALL' },
  ...availableCategories.value.map(c => ({ title: c, value: c })),
])

const fitTypeFilterOptions = computed(() => [
  { title: 'Todos los Tipos de Calce', value: 'ALL' },
  { title: 'Calce Directo', value: 'Calce Directo' },
  { title: 'Adaptación', value: 'Adaptación' },
  { title: 'Plataforma Gemela', value: 'Plataforma Gemela' },
  { title: 'Referencia Taller', value: 'Referencia Taller' },
])

const getFitTypeColor = fitType => {
  const f = (fitType || '').toLowerCase()
  if (f.includes('directo')) return 'success'
  if (f.includes('adaptación') || f.includes('adaptacion')) return 'warning'
  if (f.includes('plataforma')) return 'info'

  return 'secondary'
}

const loadEquivalences = async () => {
  loading.value = true
  try {
    const params = {
      page: page.value,
      per_page: perPage.value,
    }
    if (search.value && search.value.trim()) {
      params.search = search.value.trim()
    }
    if (categoryFilter.value && categoryFilter.value !== 'ALL') {
      params.category = categoryFilter.value
    }
    if (fitTypeFilter.value && fitTypeFilter.value !== 'ALL') {
      params.fit_type = fitTypeFilter.value
    }

    const resp = await $api('vehicle-equivalences', { params })
    if (resp) {
      equivalences.value = resp.data || []
      totalItems.value = resp.total || 0
      totalPages.value = resp.last_page || 1

      if (resp.meta_filters) {
        availableCategories.value = resp.meta_filters.categories || []
        availableFitTypes.value = resp.meta_filters.fit_types || []
        totalAllRecords.value = resp.meta_filters.total_records ?? resp.total ?? 0
      }
    }
  } catch (err) {
    console.error('Error al cargar diccionario de equivalencias:', err)
    showNotification('Error al cargar el diccionario de equivalencias', 'error')
  } finally {
    loading.value = false
  }
}

let searchTimer = null
watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    loadEquivalences()
  }, 300)
})

watch([categoryFilter, fitTypeFilter], () => {
  page.value = 1
  loadEquivalences()
})

watch(
  () => props.isDialogVisible,
  visible => {
    if (visible) {
      importSummary.value = null
      loadEquivalences()
    }
  },
)

const closeDialog = () => {
  emit('update:isDialogVisible', false)
}

const resetFilters = () => {
  search.value = ''
  categoryFilter.value = 'ALL'
  fitTypeFilter.value = 'ALL'
  page.value = 1
  loadEquivalences()
}

// Download Excel Template
const downloadTemplate = async () => {
  isDownloadingTemplate.value = true
  try {
    const blob = await $api('vehicle-equivalences/template', {
      method: 'GET',
      responseType: 'blob',
    })

    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', 'Formato_Diccionario_Equivalencias.xlsx')
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)

    showNotification('Plantilla Excel descargada correctamente', 'success')
  } catch (err) {
    console.error('Error al descargar plantilla Excel:', err)
    showNotification('No se pudo descargar el formato de Excel', 'error')
  } finally {
    isDownloadingTemplate.value = false
  }
}

// Import Excel (.xlsx)
const triggerImportFile = () => {
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
    fileInputRef.value.click()
  }
}

const handleImportFileChange = async event => {
  const file = event.target?.files?.[0]
  if (!file) return

  const validExt = /\.(xlsx|xls)$/i.test(file.name)
  if (!validExt) {
    showNotification('Seleccione un archivo Excel válido (.xlsx o .xls)', 'error')
    return
  }

  isImporting.value = true
  importSummary.value = null
  try {
    const formData = new FormData()
    formData.append('file', file)

    const resp = await $api('vehicle-equivalences/import', {
      method: 'POST',
      body: formData,
    })

    if (resp && resp.success) {
      importSummary.value = {
        fileName: file.name,
        ...(resp.summary || {}),
      }
      showNotification(resp.message || 'Excel importado con éxito', 'success')
      page.value = 1
      await loadEquivalences()
      emit('updated')
    }
  } catch (err) {
    console.error('Error al importar Excel de equivalencias:', err)
    const msg = err?.data?.message || err?.response?._data?.message || 'Error al importar el archivo Excel'
    showNotification(msg, 'error')
  } finally {
    isImporting.value = false
    if (event.target) {
      event.target.value = ''
    }
  }
}

// Create / Edit Form handlers
const openCreateForm = () => {
  editingRecord.value = null
  form.value = defaultForm()
  isFormOpen.value = true
}

const openEditForm = record => {
  editingRecord.value = record
  form.value = {
    category: record.category || '',
    source_model: record.source_model || '',
    compatible_model: record.compatible_model || '',
    position: record.position || '',
    reference_codes: record.reference_codes || '',
    fit_type: record.fit_type || 'Calce Directo',
    technical_detail: record.technical_detail || '',
    source_certainty: record.source_certainty || '',
    is_bidirectional: record.is_bidirectional !== false,
  }
  isFormOpen.value = true
}

const saveEquivalence = async () => {
  if (!form.value.source_model?.trim() || !form.value.compatible_model?.trim()) {
    showNotification('Complete el Vehículo Origen y el Vehículo Compatible', 'error')
    return
  }

  isSaving.value = true
  try {
    const isEdit = !!editingRecord.value
    const url = isEdit ? `vehicle-equivalences/${editingRecord.value.id}` : 'vehicle-equivalences'
    const method = isEdit ? 'PUT' : 'POST'

    const resp = await $api(url, {
      method,
      body: form.value,
    })

    if (resp && resp.success) {
      showNotification(resp.message || 'Equivalencia guardada correctamente', 'success')
      isFormOpen.value = false
      await loadEquivalences()
      emit('updated')
    }
  } catch (err) {
    console.error('Error al guardar equivalencia:', err)
    const msg = err?.data?.message || err?.response?._data?.message || 'Error al guardar la equivalencia'
    showNotification(msg, 'error')
  } finally {
    isSaving.value = false
  }
}

// Delete handlers
const openDeleteConfirm = record => {
  recordToDelete.value = record
  isDeleteOpen.value = true
}

const confirmDelete = async () => {
  if (!recordToDelete.value) return

  isDeleting.value = true
  try {
    const resp = await $api(`vehicle-equivalences/${recordToDelete.value.id}`, {
      method: 'DELETE',
    })
    if (resp && resp.success) {
      showNotification(resp.message || 'Equivalencia eliminada correctamente', 'success')
      isDeleteOpen.value = false
      recordToDelete.value = null
      await loadEquivalences()
      emit('updated')
    }
  } catch (err) {
    console.error('Error al eliminar equivalencia:', err)
    showNotification('No se pudo eliminar la equivalencia', 'error')
  } finally {
    isDeleting.value = false
  }
}
</script>

<template>
  <VDialog
    :model-value="props.isDialogVisible"
    max-width="1180"
    scrollable
    @update:model-value="closeDialog"
  >
    <VCard class="custom-dialog-card overflow-hidden">
      <!-- Cabecera -->
      <div class="custom-dialog-header-primary pa-5">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="closeDialog"
        />
        <div class="d-flex align-center justify-center flex-wrap gap-3 mb-1">
          <div class="custom-dialog-avatar mb-0">
            <VIcon icon="ri-book-open-line" />
          </div>
          <div class="text-center text-sm-start">
            <div class="d-flex align-center justify-center justify-sm-start gap-2 flex-wrap">
              <h3 class="custom-dialog-title mb-0">
                Diccionario de Equivalencias y Adaptaciones
              </h3>
              <VChip
                size="small"
                color="white"
                variant="tonal"
                class="font-weight-bold"
              >
                {{ totalAllRecords }} registros
              </VChip>
            </div>
            <p class="custom-dialog-subtitle mb-0 mt-1">
              Consulta, edita o importa desde Excel las compatibilidades bidireccionales entre vehículos.
            </p>
          </div>
        </div>
      </div>

      <VCardText class="pa-4 pa-sm-5" style="max-height: 75vh;">
        <!-- Barra de acciones rápidas (Excel + Nuevo) -->
        <div class="d-flex align-center justify-space-between flex-wrap gap-3 mb-4">
          <div class="d-flex align-center gap-2 flex-wrap">
            <!-- Input oculto para subir Excel -->
            <input
              ref="fileInputRef"
              type="file"
              accept=".xlsx,.xls"
              style="display: none;"
              @change="handleImportFileChange"
            >

            <VBtn
              color="primary"
              variant="elevated"
              prepend-icon="ri-add-line"
              class="font-weight-bold"
              @click="openCreateForm"
            >
              Nueva Equivalencia
            </VBtn>

            <VBtn
              color="info"
              variant="tonal"
              prepend-icon="ri-upload-2-line"
              :loading="isImporting"
              class="font-weight-semibold"
              @click="triggerImportFile"
            >
              Importar Excel (.xlsx)
            </VBtn>

            <VTooltip
              text="Descarga un archivo Excel con la hoja y columnas exactas para llenar y subir sin errores"
              location="top"
            >
              <template #activator="{ props: tooltipProps }">
                <VBtn
                  v-bind="tooltipProps"
                  color="success"
                  variant="outlined"
                  prepend-icon="ri-file-excel-2-line"
                  :loading="isDownloadingTemplate"
                  class="font-weight-semibold"
                  @click="downloadTemplate"
                >
                  Formato Excel
                </VBtn>
              </template>
            </VTooltip>
          </div>

          <VBtn
            v-if="search || categoryFilter !== 'ALL' || fitTypeFilter !== 'ALL'"
            variant="text"
            color="error"
            size="small"
            prepend-icon="ri-filter-off-line"
            @click="resetFilters"
          >
            Limpiar Filtros
          </VBtn>
        </div>

        <!-- Resumen de Importación Excel -->
        <VAlert
          v-if="importSummary"
          :type="(importSummary.errors && importSummary.errors.length > 0) ? 'warning' : 'success'"
          variant="tonal"
          closable
          class="mb-4 rounded-lg"
          @click:close="importSummary = null"
        >
          <div class="font-weight-bold mb-1">
            Resumen de importación ({{ importSummary.fileName }} — Hoja: {{ importSummary.sheet_name }})
          </div>
          <div class="d-flex flex-wrap gap-3 text-body-2">
            <span><strong>{{ importSummary.created || 0 }}</strong> creados</span>
            <span>•</span>
            <span><strong>{{ importSummary.updated || 0 }}</strong> actualizados</span>
            <span>•</span>
            <span><strong>{{ importSummary.skipped || 0 }}</strong> omitidos</span>
            <span v-if="importSummary.errors && importSummary.errors.length > 0">
              • <strong>{{ importSummary.errors.length }}</strong> filas con advertencias
            </span>
          </div>
          <div
            v-if="importSummary.errors && importSummary.errors.length > 0"
            class="mt-2 text-caption"
          >
            <div
              v-for="(err, idx) in importSummary.errors.slice(0, 5)"
              :key="idx"
            >
              • Fila {{ err.row }}: {{ err.message }}
            </div>
            <div v-if="importSummary.errors.length > 5" class="font-italic mt-1">
              ... y {{ importSummary.errors.length - 5 }} advertencia(s) más.
            </div>
          </div>
        </VAlert>

        <!-- Filtros de búsqueda -->
        <VRow dense class="mb-4">
          <VCol cols="12" md="6">
            <VTextField
              v-model="search"
              label="Buscar en el diccionario"
              placeholder="Ej: Sail 1.4, Aveo, Tiggo, RAV4, 333417HVP, bocín..."
              prepend-inner-icon="ri-search-2-line"
              variant="outlined"
              density="compact"
              clearable
              hide-details
            />
          </VCol>

          <VCol cols="12" sm="6" md="3">
            <VSelect
              v-model="categoryFilter"
              :items="categoryFilterOptions"
              item-title="title"
              item-value="value"
              label="Categoría"
              variant="outlined"
              density="compact"
              hide-details
            />
          </VCol>

          <VCol cols="12" sm="6" md="3">
            <VSelect
              v-model="fitTypeFilter"
              :items="fitTypeFilterOptions"
              item-title="title"
              item-value="value"
              label="Tipo de Calce"
              variant="outlined"
              density="compact"
              hide-details
            />
          </VCol>
        </VRow>

        <!-- Loading -->
        <div v-if="loading" class="text-center py-10">
          <VProgressCircular indeterminate color="primary" size="38" />
          <div class="text-caption text-medium-emphasis mt-2">
            Cargando equivalencias...
          </div>
        </div>

        <!-- Estado vacío -->
        <VCard
          v-else-if="equivalences.length === 0"
          variant="outlined"
          class="rounded-xl pa-8 text-center"
        >
          <VIcon icon="ri-exchange-line" size="42" color="secondary" class="mb-2" />
          <div class="text-subtitle-1 font-weight-bold mb-1">
            No se encontraron equivalencias
          </div>
          <p class="text-body-2 text-medium-emphasis mb-0">
            Prueba con otro término de búsqueda, agrega una equivalencia manual o importa un archivo Excel (.xlsx).
          </p>
        </VCard>

        <!-- Tabla de equivalencias -->
        <template v-else>
          <!-- Vista Escritorio -->
          <div class="d-none d-md-block border rounded-xl overflow-hidden">
            <VTable density="comfortable" class="equivalences-table">
              <thead>
                <tr class="bg-grey-lighten-5">
                  <th class="text-left font-weight-bold" style="min-width: 280px;">
                    Vehículo Origen ↔ Compatible
                  </th>
                  <th class="text-left font-weight-bold" style="min-width: 170px;">
                    Posición / Códigos
                  </th>
                  <th class="text-left font-weight-bold" style="width: 165px;">
                    Tipo de Calce
                  </th>
                  <th class="text-left font-weight-bold" style="min-width: 240px;">
                    Detalle Técnico y Fuente
                  </th>
                  <th class="text-center font-weight-bold" style="width: 100px;">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="eq in equivalences" :key="eq.id">
                  <td class="py-3">
                    <div class="d-flex flex-column gap-1">
                      <div class="text-body-2 font-weight-bold text-high-emphasis">
                        {{ eq.source_model }}
                      </div>
                      <div class="d-flex align-center gap-1.5 text-body-2 text-primary font-weight-semibold">
                        <VIcon
                          :icon="eq.is_bidirectional ? 'ri-arrow-left-right-line' : 'ri-arrow-right-line'"
                          size="14"
                        />
                        <span>{{ eq.compatible_model }}</span>
                      </div>
                      <div class="d-flex align-center gap-1.5 mt-0.5">
                        <VChip size="x-small" color="secondary" variant="tonal">
                          {{ eq.category || 'General' }}
                        </VChip>
                        <VChip
                          v-if="eq.is_bidirectional"
                          size="x-small"
                          color="primary"
                          variant="outlined"
                        >
                          Bidireccional
                        </VChip>
                      </div>
                    </div>
                  </td>

                  <td class="py-3">
                    <div class="text-body-2 font-weight-medium text-high-emphasis mb-1">
                      {{ eq.position || 'No especificada' }}
                    </div>
                    <div
                      v-if="eq.reference_codes"
                      class="text-caption font-family-mono px-2 py-0.5 rounded bg-grey-lighten-4 d-inline-block text-high-emphasis"
                      style="word-break: break-word;"
                    >
                      {{ eq.reference_codes }}
                    </div>
                  </td>

                  <td class="py-3">
                    <VChip
                      size="small"
                      :color="getFitTypeColor(eq.fit_type)"
                      variant="tonal"
                      class="font-weight-bold"
                    >
                      {{ eq.fit_type }}
                    </VChip>
                  </td>

                  <td class="py-3">
                    <div class="text-caption text-high-emphasis" style="line-height: 1.4;">
                      {{ eq.technical_detail || 'Sin notas técnicas adicionales.' }}
                    </div>
                    <div
                      v-if="eq.source_certainty"
                      class="text-caption text-medium-emphasis mt-1 d-flex align-center gap-1"
                    >
                      <VIcon icon="ri-shield-check-line" size="13" color="info" />
                      <span>{{ eq.source_certainty }}</span>
                    </div>
                  </td>

                  <td class="py-3 text-center">
                    <div class="d-flex align-center justify-center gap-1">
                      <VBtn
                        icon="ri-edit-line"
                        size="x-small"
                        color="warning"
                        variant="tonal"
                        title="Editar equivalencia"
                        @click="openEditForm(eq)"
                      />
                      <VBtn
                        icon="ri-delete-bin-line"
                        size="x-small"
                        color="error"
                        variant="tonal"
                        title="Eliminar equivalencia"
                        @click="openDeleteConfirm(eq)"
                      />
                    </div>
                  </td>
                </tr>
              </tbody>
            </VTable>
          </div>

          <!-- Vista Móvil -->
          <div class="d-md-none d-flex flex-column gap-3">
            <VCard
              v-for="eq in equivalences"
              :key="'mob-' + eq.id"
              variant="outlined"
              class="rounded-xl pa-3"
            >
              <div class="d-flex justify-space-between align-start gap-2 mb-2">
                <div>
                  <div class="text-body-2 font-weight-bold text-high-emphasis">
                    {{ eq.source_model }}
                  </div>
                  <div class="text-body-2 text-primary font-weight-semibold d-flex align-center gap-1 mt-0.5">
                    <VIcon :icon="eq.is_bidirectional ? 'ri-arrow-left-right-line' : 'ri-arrow-right-line'" size="14" />
                    <span>{{ eq.compatible_model }}</span>
                  </div>
                </div>
                <div class="d-flex gap-1">
                  <VBtn icon="ri-edit-line" size="x-small" color="warning" variant="tonal" @click="openEditForm(eq)" />
                  <VBtn icon="ri-delete-bin-line" size="x-small" color="error" variant="tonal" @click="openDeleteConfirm(eq)" />
                </div>
              </div>

              <div class="d-flex flex-wrap gap-1.5 mb-2">
                <VChip size="x-small" :color="getFitTypeColor(eq.fit_type)" variant="tonal" class="font-weight-bold">
                  {{ eq.fit_type }}
                </VChip>
                <VChip size="x-small" color="secondary" variant="tonal">
                  {{ eq.position || 'Delantero / Posterior' }}
                </VChip>
                <VChip v-if="eq.reference_codes" size="x-small" variant="outlined" class="font-family-mono">
                  {{ eq.reference_codes }}
                </VChip>
              </div>

              <div v-if="eq.technical_detail" class="text-caption text-medium-emphasis">
                {{ eq.technical_detail }}
              </div>
            </VCard>
          </div>

          <!-- Paginación -->
          <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-2 mt-4">
            <div class="text-caption text-medium-emphasis">
              Mostrando <strong>{{ equivalences.length }}</strong> de <strong>{{ totalItems }}</strong> coincidencias
            </div>
            <VPagination
              v-if="totalPages > 1"
              v-model="page"
              :length="totalPages"
              :total-visible="6"
              density="compact"
              rounded="circle"
              color="primary"
              @update:model-value="loadEquivalences"
            />
          </div>
        </template>
      </VCardText>

      <VDivider />
      <VCardActions class="pa-3 px-5 justify-end bg-surface">
        <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line" @click="closeDialog">
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>

  <!-- Sub-Modal: Crear / Editar Equivalencia -->
  <VDialog v-model="isFormOpen" max-width="680" scrollable>
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="isSaving"
          @click="isFormOpen = false"
        />
        <div class="custom-dialog-avatar">
          <VIcon :icon="editingRecord ? 'ri-edit-line' : 'ri-add-circle-line'" />
        </div>
        <h3 class="custom-dialog-title">
          {{ editingRecord ? 'Editar Equivalencia' : 'Nueva Equivalencia en Diccionario' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Registra o actualiza compatibilidades entre modelos de vehículos
        </p>
      </div>

      <VCardText class="pa-5">
        <VRow dense>
          <VCol cols="12" sm="6">
            <VCombobox
              v-model="form.category"
              :items="availableCategories"
              label="Categoría"
              placeholder="Ej: GM / Chevrolet, Autos Chinos..."
              variant="outlined"
              density="comfortable"
              clearable
            />
          </VCol>

          <VCol cols="12" sm="6">
            <VCombobox
              v-model="form.fit_type"
              :items="fitTypeSuggestions"
              label="Tipo de Calce *"
              placeholder="Ej: Calce Directo, Adaptación Menor..."
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol cols="12" sm="6">
            <VTextField
              v-model="form.source_model"
              label="Vehículo que Llega al Taller *"
              placeholder="Ej: Chevrolet Aveo Family / Emotion"
              prepend-inner-icon="ri-car-line"
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol cols="12" sm="6">
            <VTextField
              v-model="form.compatible_model"
              label="Le Calza / Se Adapta de... *"
              placeholder="Ej: Chevrolet Sail 1.4 / ChevyTaxi"
              prepend-inner-icon="ri-exchange-line"
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol cols="12" sm="6">
            <VCombobox
              v-model="form.position"
              :items="positionSuggestions"
              label="Posición"
              placeholder="Ej: Delantero y Posterior"
              variant="outlined"
              density="comfortable"
              clearable
            />
          </VCol>

          <VCol cols="12" sm="6">
            <VTextField
              v-model="form.reference_codes"
              label="Código(s) Referencia"
              placeholder="Ej: 333417HVP / 333418HVP"
              prepend-inner-icon="ri-barcode-line"
              variant="outlined"
              density="comfortable"
              clearable
            />
          </VCol>

          <VCol cols="12">
            <VTextarea
              v-model="form.technical_detail"
              label="Detalle Técnico / Qué Revisar o Modificar"
              placeholder="Notas de taller, medidas, cambios de bocín, diferencias de año..."
              rows="3"
              auto-grow
              variant="outlined"
              density="comfortable"
            />
          </VCol>

          <VCol cols="12" sm="7">
            <VTextField
              v-model="form.source_certainty"
              label="Fuente / Nivel de Certeza"
              placeholder="Ej: Confirmado Luxury Evys + Catálogo OEM"
              prepend-inner-icon="ri-shield-check-line"
              variant="outlined"
              density="comfortable"
              clearable
            />
          </VCol>

          <VCol cols="12" sm="5" class="d-flex align-center">
            <VSwitch
              v-model="form.is_bidirectional"
              label="Búsqueda bidireccional"
              color="primary"
              hide-details
              inset
            />
          </VCol>
        </VRow>
      </VCardText>

      <VDivider />
      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium"
          height="40"
          :disabled="isSaving"
          @click="isFormOpen = false"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="isSaving"
          @click="saveEquivalence"
        >
          {{ editingRecord ? 'Actualizar' : 'Guardar' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>

  <!-- Sub-Modal: Confirmar Eliminación -->
  <VDialog v-model="isDeleteOpen" max-width="460">
    <VCard class="custom-dialog-card elevation-12">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="isDeleting"
          @click="isDeleteOpen = false"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-delete-bin-line" />
        </div>
        <h3 class="custom-dialog-title">
          Eliminar Equivalencia
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción removerá la regla del diccionario
        </p>
      </div>

      <VCardText class="pa-6 text-center">
        <p class="text-body-2 text-medium-emphasis mb-0">
          ¿Eliminar la regla entre <strong class="text-high-emphasis">{{ recordToDelete?.source_model }}</strong> y
          <strong class="text-high-emphasis">{{ recordToDelete?.compatible_model }}</strong>?
        </p>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium"
          height="40"
          :disabled="isDeleting"
          @click="isDeleteOpen = false"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="error"
          variant="elevated"
          prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="isDeleting"
          @click="confirmDelete"
        >
          Sí, Eliminar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
