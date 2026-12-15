<script setup>
import { ref } from 'vue'
import { useLoaderStore } from '@/stores/loader'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { $api } from '@/utils/api'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
})

const emit = defineEmits([
  'update:isDialogVisible',
  'imported',
])

const loader = useLoaderStore()
const { showNotification } = useGlobalToast()

let selectedFile = null
const error_exist = ref(null)
const isDownloadingTemplate = ref(false)

const downloadTemplate = async () => {
  isDownloadingTemplate.value = true
  try {
    const blob = await $api('products/import-template', {
      method: 'GET',
      responseType: 'blob',
    })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', 'Formato_Importacion_Productos.xlsx')
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
    showNotification('Formato Excel descargado correctamente', 'success')
  } catch (err) {
    console.error('Error al descargar formato Excel de productos:', err)
    showNotification('No se pudo descargar el formato de Excel', 'error')
  } finally {
    isDownloadingTemplate.value = false
  }
}

const importExcel = async () => {
  error_exist.value = null

  if (!selectedFile) {
    error_exist.value = 'Por favor selecciona un archivo Excel (.xlsx, .xls o .csv)'

    return
  }

  loader.start()
  try {
    const formData = new FormData()
    formData.append('excel', selectedFile)

    const resp = await $api('products/import-excel', {
      method: 'POST',
      body: formData,
      onResponseError({ response }) {
        const data = response._data || {}

        error_exist.value = data.message || data.error || 'Error al importar el archivo Excel'
      },
    })

    if (!error_exist.value) {
      showNotification(resp?.message || 'Productos importados correctamente', 'success')
      emit('imported')
      closeDialog()
    }
  } catch (error) {
    console.error('Error importing Excel:', error)
    if (!error_exist.value) {
      error_exist.value = 'Error de conexión al procesar el archivo.'
    }
  } finally {
    loader.stop()
  }
}

const loadFile = $event => {
  const file = $event.target.files[0]
  if (!file) return

  const fileName = file.name || ''
  const ext = fileName.split('.').pop().toLowerCase()
  const allowedExtensions = ['xlsx', 'xls', 'csv']

  if (!allowedExtensions.includes(ext)) {
    error_exist.value = 'Archivo no válido. Por favor selecciona un archivo Excel (.xlsx, .xls o .csv)'
    selectedFile = null

    return
  }
  error_exist.value = null
  selectedFile = file
}

const closeDialog = () => {
  selectedFile = null
  error_exist.value = null
  emit('update:isDialogVisible', false)
}
</script>

<template>
  <VDialog
    scrollable
    :model-value="props.isDialogVisible"
    max-width="620"
    :fullscreen="$vuetify.display.smAndDown"
    persistent
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card">
      <!-- Header Banner Primary -->
      <div class="custom-dialog-header-primary bg-primary text-white">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          :disabled="loader.loading"
          @click="closeDialog"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-file-excel-2-line" />
        </div>
        <h3 class="custom-dialog-title">
          Importación Masiva desde Excel
        </h3>
        <p class="custom-dialog-subtitle">
          Descarga el formato oficial o sube tu archivo Excel / CSV para registrar productos
        </p>
      </div>

      <VCardText class="pt-5">
        <!-- Bloque de Descarga del Formato Oficial -->
        <div class="pa-3.5 rounded-xl border bg-grey-lighten-5 d-flex align-center justify-space-between flex-wrap gap-3 mb-5">
          <div class="d-flex align-center gap-2.5 flex-grow-1" style="min-width: 200px;">
            <VAvatar size="38" color="success" variant="tonal" rounded="lg" class="flex-shrink-0">
              <VIcon icon="ri-file-excel-2-line" size="20" />
            </VAvatar>
            <div>
              <div class="text-body-2 font-weight-bold text-high-emphasis">
                Formato Oficial de Importación (.xlsx)
              </div>
              <div class="text-caption text-medium-emphasis" style="line-height: 1.35;">
                Incluye columnas exactas, 2 ejemplos y hoja <strong>Guía y Catálogos</strong> con tus almacenes, unidades y categorías.
              </div>
            </div>
          </div>

          <VBtn
            color="success"
            variant="tonal"
            size="small"
            prepend-icon="ri-download-2-line"
            :loading="isDownloadingTemplate"
            :disabled="loader.loading"
            class="font-weight-bold rounded-lg flex-shrink-0"
            @click="downloadTemplate"
          >
            Descargar Formato
          </VBtn>
        </div>

        <p class="text-body-2 mb-3">
          Selecciona tu archivo Excel (<code>.xlsx</code>, <code>.xls</code> o <code>.csv</code>).
          Columnas obligatorias: <strong>description</strong>, <strong>categoria</strong> y <strong>price</strong>.
        </p>

        <VFileInput
          accept=".xlsx, .xls, .csv"
          label="Seleccionar archivo Excel"
          variant="outlined"
          clearable
          prepend-inner-icon="ri-upload-cloud-2-line"
          :disabled="loader.loading"
          @change="loadFile($event)"
        />

        <VAlert
          v-if="error_exist"
          type="error"
          variant="tonal"
          class="mt-4"
        >
          {{ error_exist }}
        </VAlert>
      </VCardText>

      <VDivider />
      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          color="secondary"
          variant="outlined"
          prepend-icon="ri-close-line"
          :disabled="loader.loading"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          @click="closeDialog"
        >
          Cancelar
        </VBtn>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-upload-cloud-2-line"
          :loading="loader.loading"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="importExcel"
        >
          Importar Data
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
