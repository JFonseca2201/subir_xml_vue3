<script setup>
import { ref, watch } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: { type: Boolean, default: false },
  novelty: { type: Object, default: null },
})

const emit = defineEmits(['update:isDialogVisible', 'saved'])
const { showNotification } = useGlobalToast()

const saving = ref(false)
const formError = ref('')
const voucherFiles = ref(null)

const form = ref({
  has_voucher: true,
  voucher_reference: '',
  notes: '',
})

const syncFromNovelty = () => {
  formError.value = ''
  voucherFiles.value = null
  const n = props.novelty
  if (!n) return
  form.value = {
    has_voucher: n.has_voucher !== undefined ? Boolean(n.has_voucher) : true,
    voucher_reference: n.voucher_reference || '',
    notes: n.notes || '',
  }
}

watch(() => [props.isDialogVisible, props.novelty], ([visible]) => {
  if (visible && props.novelty) syncFromNovelty()
})

watch(voucherFiles, files => {
  const file = Array.isArray(files) ? files[0] : files
  if (file) form.value.has_voucher = true
})

const close = () => emit('update:isDialogVisible', false)

const submit = async () => {
  if (!props.novelty?.id) return
  formError.value = ''

  const file = Array.isArray(voucherFiles.value) ? voucherFiles.value[0] : voucherFiles.value
  if (!file && !form.value.voucher_reference?.trim() && !props.novelty?.has_voucher_file) {
    formError.value = 'Adjunta el archivo PDF/imagen del comprobante o ingresa la referencia del certificado.'
    return
  }

  saving.value = true
  try {
    const fd = new FormData()
    fd.append('has_voucher', form.value.has_voucher ? '1' : '0')
    fd.append('voucher_reference', form.value.voucher_reference?.trim() || '')
    fd.append('notes', form.value.notes?.trim() || '')
    if (file) {
      fd.append('voucher_file', file)
    }

    const res = await $api(`attendance-vacations/novelties/${props.novelty.id}/voucher`, {
      method: 'POST',
      body: fd,
    })

    showNotification(res.message || 'Comprobante actualizado correctamente', 'success')
    emit('saved', res.data)
    close()
  } catch (err) {
    formError.value = err?.data?.message || 'No se pudo actualizar el comprobante.'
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
      <div class="custom-dialog-header-info">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-file-shield-2-line" />
        </div>
        <h3 class="custom-dialog-title">
          Comprobante / Certificado
        </h3>
        <p class="custom-dialog-subtitle">
          Adjuntar o actualizar respaldo documental de la novedad
        </p>
      </div>

      <VCardText class="pa-5">
        <VAlert v-if="formError" type="error" variant="tonal" density="compact" class="mb-4 rounded-lg" closable @click:close="formError = ''">
          {{ formError }}
        </VAlert>

        <!-- Resumen de la novedad -->
        <div v-if="novelty" class="pa-3.5 rounded-xl border mb-4 bg-surface">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-1">
            <span class="font-weight-bold text-body-1 text-high-emphasis text-uppercase">
              {{ novelty.employee_name || novelty.employee?.full_name || 'Empleado' }}
            </span>
            <VChip size="x-small" color="info" variant="tonal" class="font-weight-semibold">
              {{ novelty.novelty_date }} · {{ novelty.hours }}h
            </VChip>
          </div>
          <div class="text-body-2 text-medium-emphasis">
            {{ novelty.reason }}
          </div>
          <div v-if="novelty.has_voucher_file && novelty.voucher_original_name" class="text-caption text-success mt-2 d-flex align-center gap-1">
            <VIcon icon="ri-check-line" size="14" />
            <span>Archivo actual: {{ novelty.voucher_original_name }}</span>
          </div>
        </div>

        <VSwitch
          v-model="form.has_voucher"
          color="info"
          density="compact"
          hide-details
          class="mb-4"
          label="Comprobante / certificado presentado"
        />

        <VTextField
          v-model="form.voucher_reference"
          label="N° Certificado / Referencia"
          placeholder="Ej: Certificado IESS #004521, Receta médica..."
          prepend-inner-icon="ri-hashtag"
          variant="outlined"
          density="comfortable"
          color="info"
          class="mb-4"
          hide-details="auto"
        />

        <VFileInput
          v-model="voucherFiles"
          :label="novelty?.has_voucher_file ? 'Reemplazar archivo adjunto (PDF o Imagen)' : 'Adjuntar archivo (PDF o Imagen)'"
          accept=".pdf,.jpg,.jpeg,.png,.webp"
          prepend-icon=""
          prepend-inner-icon="ri-attachment-2"
          variant="outlined"
          density="comfortable"
          color="info"
          clearable
          show-size
          class="mb-4"
          hide-details="auto"
        />

        <VTextarea
          v-model="form.notes"
          label="Observaciones (opcional)"
          rows="2"
          variant="outlined"
          density="compact"
          color="info"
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
          color="primary"
          variant="elevated"
          :loading="saving"
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="submit"
        >
          Guardar Comprobante
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
