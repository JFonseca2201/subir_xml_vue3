<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { $api, getStorageUrl } from '@/utils/api'
import ReceiptUploader from '@/components/common/ReceiptUploader.vue'

// Props
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  expense: {
    type: Object,
    default: null,
  },
  accounts: {
    type: Array,
    default: () => [],
  },
})

// Emits
const emit = defineEmits(['update:modelValue', 'updated'])

// Estado
const loading = ref(false)
const isLoadingData = ref(false)
const formRef = ref(null)
const employees = ref([])
const accounts = ref([])
const newReceiptFiles = ref([])
const existingAttachments = ref([])
const isLoadingAttachments = ref(false)

// Métodos de pago
const paymentMethods = [
  { text: 'Efectivo', value: 'EFECTIVO' },
  { text: 'Transferencia', value: 'TRANSFERENCIA' },
]

// Función local para notificaciones (reemplaza el composable faltante)
const showNotification = (message, type = 'info') => {
  // Crear elemento toast
  const toast = document.createElement('div')

  toast.className = `toast toast-${type}`
  toast.textContent = message
  toast.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 20px;
        background: ${type === 'error' ? '#f44336' : type === 'success' ? '#4caf50' : '#2196f3'};
        color: white;
        border-radius: 4px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
        z-index: 9999;
        font-size: 14px;
        max-width: 300px;
        overflow-wrap: break-word;
        animation: slideIn 0.3s ease-out;
    `

  // Agregar al DOM
  document.body.appendChild(toast)

  // Remover automáticamente después de 4 segundos
  setTimeout(() => {
    if (toast.parentNode) {
      toast.parentNode.removeChild(toast)
    }
  }, 4000)
}

// Agregar animación CSS si no existe
if (!document.querySelector('#toast-styles')) {
  const style = document.createElement('style')

  style.id = 'toast-styles'
  style.textContent = `
        @keyframes slideIn {
            from {
                transform: translateX(100%);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }
    `
  document.head.appendChild(style)
}

// Computed
const show = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
})

const dialogTitle = computed(() => isEditing.value ? 'Editar Pago' : 'Nuevo Pago')

const filteredAccounts = computed(() => {
  const method = form.value.payment_method
  let result = accounts.value
  if (method === 'EFECTIVO') {
    result = accounts.value.filter(acc => acc.type === 'cash')
  } else if (method === 'TRANSFERENCIA') {
    result = accounts.value.filter(acc => acc.type === 'bank')
  }

  // Asegurar que si hay una cuenta asignada, siempre esté en el listado para VSelect
  if (form.value.account_id) {
    const selectedAcc = accounts.value.find(acc => Number(acc.id) === Number(form.value.account_id))
    if (selectedAcc && !result.some(acc => Number(acc.id) === Number(selectedAcc.id))) {
      result = [selectedAcc, ...result]
    }
  }

  return result
})

// Formulario reactivo
const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

// Formulario reactivo
const form = ref({
  employee_id: null,
  account_id: null,
  amount: null,
  description: '',
  payment_date: new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0],
  payment_method: 'TRANSFERENCIA',
  reference: '',
})

// Funciones
const resetForm = () => {
  form.value = {
    employee_id: null,
    account_id: null,
    amount: null,
    description: '',
    payment_date: new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0],
    payment_method: 'TRANSFERENCIA',
    reference: '',
  }
  newReceiptFiles.value = []
  formRef.value?.reset()
}

const closeDialog = () => {
  show.value = false
  setTimeout(() => {
    resetForm()
  }, 300)
}

const handleSubmit = async () => {
  const { valid } = await formRef.value.validate()
  if (!valid) return

  loading.value = true

  try {
    if (!props.expense?.id) {
      throw new Error('ID de pago no proporcionado')
    }

    const payload = {
      ...form.value,
      type: 'payment',
    }

    console.log('🔍 EditPayment - Enviando actualización:', payload)

    const response = await $api(`employee-expenses/${props.expense.id}`, {
      method: 'PUT',
      body: payload,
    })

    // Subir nuevos comprobantes si fueron seleccionados
    if (newReceiptFiles.value.length > 0) {
      const formData = new FormData()

      formData.append('attachable_type', 'employee_payment')
      formData.append('attachable_id', props.expense.id)
      formData.append('identifier', `PAGO-EMP-${String(props.expense.id).padStart(5, '0')}`)
      if (props.expense.employee_name) {
        formData.append('party_name', props.expense.employee_name)
      }

      newReceiptFiles.value.forEach(fileObj => {
        const rawFile = fileObj.file || fileObj

        formData.append('receipts[]', rawFile)
      })
      await $api('attachments/upload', {
        method: 'POST',
        body: formData,
      })
    }

    console.log('🔍 EditPayment - Respuesta de actualización:', response)
    showNotification('Pago actualizado exitosamente', 'success')
    emit('updated', response)
    closeDialog()
  } catch (error) {
    console.error('Error al actualizar pago:', error)

    if (error.status === 422 && error.data?.message) {
      showNotification(error.data.message, 'error')
    } else if (error.status === 404) {
      showNotification('Pago no encontrado', 'error')
    } else {
      showNotification('Error al actualizar el pago. Por favor, intente nuevamente.', 'error')
    }
  } finally {
    loading.value = false
  }
}

const fetchExistingAttachments = async paymentId => {
  // 1. Cargar inmediatamente desde props.expense o resetear
  existingAttachments.value = (props.expense?.attachments && Array.isArray(props.expense.attachments))
    ? [...props.expense.attachments]
    : []

  const id = paymentId || props.expense?.id
  if (!id) return

  isLoadingAttachments.value = true
  try {
    const res = await $api('attachments', {
      params: {
        attachable_type: 'employee_payment',
        attachable_id: id,
      },
    })

    let attList = []
    if (Array.isArray(res)) {
      attList = res
    } else if (res && Array.isArray(res.data)) {
      attList = res.data
    } else if (res && Array.isArray(res.attachments)) {
      attList = res.attachments
    }

    existingAttachments.value = attList
  } catch (e) {
    console.error('Error al cargar comprobantes:', e)
  } finally {
    isLoadingAttachments.value = false
  }
}

const deleteAttachment = async id => {
  try {
    await $api(`attachments/${id}`, { method: 'DELETE' })
    showNotification('Comprobante eliminado', 'success')
    existingAttachments.value = existingAttachments.value.filter(a => a.id !== id)
  } catch (e) {
    showNotification('Error al eliminar comprobante', 'error')
  }
}

const isImageFile = att => {
  if (!att) return false
  if (att.is_image) return true
  const path = att.file_path || att.url || att.file_name || ''
  
  return /\.(jpeg|jpg|png|webp|gif|svg)$/i.test(path)
}

const isPdfFile = att => {
  if (!att) return false
  if (att.is_pdf) return true
  const path = att.file_path || att.url || att.file_name || ''
  
  return /\.pdf$/i.test(path)
}

const getFullUrl = path => {
  return getStorageUrl(path)
}

const openAttachment = att => {
  const url = att.download_url || getFullUrl(att.file_path || att.url)

  window.open(url, '_blank')
}

const loadEmployees = async () => {
  try {
    const response = await $api('employees')

    employees.value = (response.employees || []).map(emp => ({
      ...emp,
      id: Number(emp.id),
      name: `${emp.first_name || ''} ${emp.last_name || ''}`.trim(),
      display_title: `${emp.first_name || ''} ${emp.last_name || ''} (${emp.position || 'Empleado'} - Sueldo: ${formatCurrency(emp.salary)})`.trim(),
    }))
  } catch (error) {
    console.error('Error al cargar empleados:', error)
  }
}

const loadAccounts = async () => {
  try {
    const response = await $api('accounts')

    accounts.value = (response || []).map(account => {
      const rawName = account.name || account.account_name || account.description || (account.type === 'cash' ? 'Caja (Efectivo)' : 'Banco / Transferencia')

      const cleanedName = rawName
        .replace(/\(EFECTIVO\)/gi, '')
        .replace(/\(TRANSFERENCIA\)/gi, '')
        .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
        .trim()

      return {
        ...account,
        id: Number(account.id),
        display_name: account.bank_name ? `${account.bank_name} (${cleanedName})` : cleanedName,
      }
    })
  } catch (error) {
    console.error('Error al cargar cuentas:', error)
  }
}

// Función para asignar IDs de empleado y cuenta
const assignEmployeeAndAccountIds = paymentData => {
  if (!paymentData) return
  console.log('🔍 EditPayment - Asignando datos de pago:', paymentData)

  // 1. Asignar Empleado (por ID o por nombre)
  let empId = paymentData.employee_id || paymentData.employee?.id
  if (!empId && paymentData.employee_name && employees.value.length > 0) {
    const cleanSearchName = paymentData.employee_name.trim().toLowerCase()

    const emp = employees.value.find(e =>
      (e.name && e.name.toLowerCase() === cleanSearchName) ||
      `${e.first_name || ''} ${e.last_name || ''}`.trim().toLowerCase() === cleanSearchName ||
      cleanSearchName.includes((e.name || '').toLowerCase()),
    )

    if (emp) empId = emp.id
  }
  if (empId) {
    form.value.employee_id = Number(empId)
  }

  // 2. Asignar Cuenta (por ID o por nombre)
  let accId = paymentData.account_id || paymentData.account?.id
  if (!accId && paymentData.account_name && accounts.value.length > 0) {
    const cleanAccName = paymentData.account_name
      .replace(/\(EFECTIVO\)|\(TRANSFERENCIA\)|\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
      .trim()
      .toLowerCase()

    const acc = accounts.value.find(a => {
      const name = (a.name || '').toLowerCase()
      const bank = (a.bank_name || '').toLowerCase()
      const display = (a.display_name || '').toLowerCase()
      
      return name.includes(cleanAccName) || display.includes(cleanAccName) || cleanAccName.includes(name) || (bank && cleanAccName.includes(bank))
    })

    if (acc) accId = acc.id
  }
  if (accId) {
    form.value.account_id = Number(accId)
  }

  // 3. Asignar Método de Pago
  if (paymentData.payment_method) {
    form.value.payment_method = paymentData.payment_method
  } else if (form.value.account_id && accounts.value.length > 0) {
    const selectedAcc = accounts.value.find(a => Number(a.id) === Number(form.value.account_id))
    if (selectedAcc) {
      form.value.payment_method = selectedAcc.type === 'cash' ? 'EFECTIVO' : 'TRANSFERENCIA'
    }
  }

  // 4. Asignar campos básicos
  form.value.amount = paymentData.amount || null
  form.value.description = paymentData.description || ''
  form.value.reference = paymentData.reference || paymentData.invoice_number || ''

  const dateValue = paymentData.payment_date || paymentData.date || new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0]
  if (dateValue && typeof dateValue === 'string' && dateValue.includes('/')) {
    const [day, month, year] = dateValue.split('/')

    form.value.payment_date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  } else if (dateValue) {
    form.value.payment_date = dateValue
  }
}

watch(() => props.expense, async newVal => {
  if (newVal) {
    await nextTick()
    assignEmployeeAndAccountIds(newVal)
    fetchExistingAttachments(newVal.id)
  }
}, { immediate: true })

watch(() => show.value, async newVal => {
  if (newVal) {
    isLoadingData.value = true
    try {
      await Promise.all([loadEmployees(), loadAccounts()])
      await nextTick()
      if (props.expense) {
        assignEmployeeAndAccountIds(props.expense)
        fetchExistingAttachments(props.expense.id)
      }
    } finally {
      isLoadingData.value = false
    }
  }
})

// Lifecycle
onMounted(async () => {
  isLoadingData.value = true
  try {
    await Promise.all([loadEmployees(), loadAccounts()])
    if (props.expense) {
      assignEmployeeAndAccountIds(props.expense)
      fetchExistingAttachments(props.expense.id)
    }
  } finally {
    isLoadingData.value = false
  }
})
</script>

<template>
  <VDialog
    v-model="show"
    scrollable
    max-width="580"
    :fullscreen="$vuetify.display.smAndDown"
    persistent
  >
    <VCard class="custom-dialog-card">
      <!-- Header Banner Primary -->
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="closeDialog"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-edit-line" />
        </div>
        <h3 class="custom-dialog-title">
          Editar Pago de Nómina
        </h3>
        <p class="custom-dialog-subtitle">
          Modifica los datos del pago registrado y comprobantes
        </p>
      </div>

      <VCardText
        class="pa-4"
        style="overflow-x: hidden;"
      >
        <!-- Skeleton Loader mientras cargan datos -->
        <div
          v-if="isLoadingData"
          class="py-2"
        >
          <VRow class="ma-0">
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSkeletonLoader
                type="text"
                height="52"
                class="rounded-lg mb-2"
              />
            </VCol>
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSkeletonLoader
                type="text"
                height="52"
                class="rounded-lg mb-2"
              />
            </VCol>
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSkeletonLoader
                type="text"
                height="52"
                class="rounded-lg mb-2"
              />
            </VCol>
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSkeletonLoader
                type="text"
                height="52"
                class="rounded-lg mb-2"
              />
            </VCol>
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSkeletonLoader
                type="text"
                height="52"
                class="rounded-lg mb-2"
              />
            </VCol>
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSkeletonLoader
                type="text"
                height="52"
                class="rounded-lg mb-2"
              />
            </VCol>
            <VCol
              cols="12"
              class="pa-2"
            >
              <VSkeletonLoader
                type="article"
                class="rounded-lg"
              />
            </VCol>
          </VRow>
        </div>

        <VForm
          v-else
          ref="formRef"
          @submit.prevent="handleSubmit"
        >
          <VRow class="ma-0">
            <!-- 1. Selección de Empleado -->
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSelect
                v-model="form.employee_id"
                :items="employees"
                item-title="display_title"
                item-value="id"
                label="Empleado"
                placeholder="Selecciona un empleado"
                :rules="[v => !!v || 'Debes seleccionar un empleado']"
                required
              >
                <template #prepend-inner>
                  <VIcon
                    color="primary"
                    size="20"
                  >
                    ri-user-follow-line
                  </VIcon>
                </template>
              </VSelect>
            </VCol>

            <!-- 2. Monto a Pagar -->
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VTextField
                v-model="form.amount"
                label="Monto a Pagar"
                type="number"
                step="0.01"
                min="0.01"
                prefix="$"
                placeholder="0.00"
                :rules="[v => !!v && v > 0 || 'El monto debe ser mayor a 0']"
                required
              >
                <template #prepend-inner>
                  <VIcon
                    color="primary"
                    size="20"
                  >
                    ri-money-dollar-circle-line
                  </VIcon>
                </template>
              </VTextField>
            </VCol>

            <!-- 3. Método de Pago -->
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSelect
                v-model="form.payment_method"
                :items="paymentMethods"
                item-title="text"
                item-value="value"
                label="Método de Pago"
                placeholder="Selecciona método de pago"
                :rules="[v => !!v || 'El método de pago es requerido']"
                required
              >
                <template #prepend-inner>
                  <VIcon
                    color="primary"
                    size="20"
                  >
                    ri-bank-card-line
                  </VIcon>
                </template>
              </VSelect>
            </VCol>

            <!-- 4. Cuenta de Salida -->
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VSelect
                v-model="form.account_id"
                :items="filteredAccounts"
                item-value="id"
                item-title="display_name"
                label="Cuenta de Salida"
                placeholder="Selecciona cuenta"
                :rules="[v => !!v || 'La cuenta es requerida']"
                required
              >
                <template #prepend-inner>
                  <VIcon
                    color="primary"
                    size="20"
                  >
                    {{ form.payment_method === 'EFECTIVO' ? 'ri-money-dollar-circle-line' : 'ri-bank-line' }}
                  </VIcon>
                </template>
                <template #item="{ props, item }">
                  <VListItem
                    v-bind="props"
                    :title="undefined"
                  >
                    <template #prepend>
                      <VAvatar
                        size="30"
                        :color="item.raw.type === 'cash' ? 'success' : 'primary'"
                        variant="tonal"
                        class="me-2"
                      >
                        <VIcon
                          :icon="item.raw.type === 'cash' ? 'ri-money-dollar-circle-line' : 'ri-bank-card-line'"
                          size="18"
                        />
                      </VAvatar>
                    </template>
                    <VListItemTitle class="font-weight-medium">
                      {{ item.raw.display_name }}
                    </VListItemTitle>
                    <VListItemSubtitle class="text-caption mt-1">
                      Saldo disponible: <span
                        class="font-weight-bold"
                        :class="item.raw.saldo_actual >= 0 ? 'text-success' : 'text-error'"
                      >${{ parseFloat(item.raw.saldo_actual || 0).toFixed(2) }}</span>
                    </VListItemSubtitle>
                  </VListItem>
                </template>
              </VSelect>
            </VCol>

            <!-- 5. Fecha de Pago -->
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VTextField
                v-model="form.payment_date"
                label="Fecha de Emisión / Pago"
                type="date"
                :rules="[v => !!v || 'La fecha es requerida']"
                required
              >
                <template #prepend-inner>
                  <VIcon
                    color="primary"
                    size="20"
                  >
                    ri-calendar-event-line
                  </VIcon>
                </template>
              </VTextField>
            </VCol>

            <!-- 6. Referencia -->
            <VCol
              cols="12"
              md="6"
              class="pa-2"
            >
              <VTextField
                v-model="form.reference"
                label="Nº Documento / Transferencia (Opcional)"
                placeholder="Ej. TRANS-98421"
              >
                <template #prepend-inner>
                  <VIcon
                    color="secondary"
                    size="20"
                  >
                    ri-hashtag
                  </VIcon>
                </template>
              </VTextField>
            </VCol>

            <!-- 7. Observaciones o Descripción -->
            <VCol
              cols="12"
              class="pa-2"
            >
              <VTextarea
                v-model="form.description"
                label="Observaciones o Notas del Pago (Opcional)"
                placeholder="Detalles adicionales sobre el pago..."
                rows="2"
              >
                <template #prepend-inner>
                  <VIcon
                    color="secondary"
                    size="20"
                  >
                    ri-file-text-line
                  </VIcon>
                </template>
              </VTextarea>
            </VCol>

            <!-- 8. Sección de Comprobantes Adjuntos con Previsualización Grid -->
            <VCol
              cols="12"
              class="pa-2"
            >
              <VDivider class="my-2" />
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="text-subtitle-2 font-weight-bold text-high-emphasis d-flex align-center gap-1">
                  <VIcon
                    icon="ri-attachment-2"
                    color="primary"
                    size="18"
                  />
                  Comprobante(s) de Pago (Previsualización)
                </span>
                <VChip
                  v-if="existingAttachments.length > 0"
                  size="x-small"
                  color="success"
                  variant="tonal"
                  class="font-weight-bold"
                >
                  {{ existingAttachments.length }} guardado(s)
                </VChip>
              </div>

              <!-- Grid de Comprobantes Guardados -->
              <div
                v-if="existingAttachments.length > 0"
                class="mb-4"
              >
                <div class="existing-grid">
                  <div
                    v-for="att in existingAttachments"
                    :key="att.id"
                    class="existing-card elevation-1"
                  >
                    <!-- Imagen Thumbnail Previsualización -->
                    <div
                      v-if="isImageFile(att)"
                      class="existing-media"
                      @click="openAttachment(att)"
                    >
                      <img
                        :src="getFullUrl(att.file_path || att.url)"
                        :alt="att.file_name"
                        class="existing-img"
                      >
                      <div class="existing-overlay">
                        <VIcon
                          icon="ri-external-link-line"
                          color="white"
                          size="18"
                        />
                      </div>
                    </div>

                    <!-- PDF Thumbnail Previsualización -->
                    <div
                      v-else-if="isPdfFile(att)"
                      class="existing-media pdf-media"
                      @click="openAttachment(att)"
                    >
                      <VIcon
                        icon="ri-file-pdf-2-fill"
                        size="36"
                        color="error"
                      />
                      <span class="pdf-tag">PDF</span>
                    </div>

                    <!-- General Media -->
                    <div
                      v-else
                      class="existing-media"
                      @click="openAttachment(att)"
                    >
                      <VIcon
                        icon="ri-file-3-line"
                        size="32"
                        color="primary"
                      />
                    </div>

                    <!-- Info & Acciones -->
                    <div class="existing-info pa-2">
                      <div
                        class="text-caption font-weight-medium text-truncate text-high-emphasis"
                        :title="att.file_name"
                      >
                        {{ att.file_name || 'Comprobante' }}
                      </div>
                      <div class="d-flex align-center justify-space-between text-caption text-disabled mt-1">
                        <span style="font-size: 10px;">{{ att.created_at ? new Date(att.created_at).toLocaleDateString() : 'Archivo' }}</span>
                        <div class="d-flex gap-1">
                          <VBtn
                            icon="ri-download-2-line"
                            size="x-small"
                            variant="text"
                            color="primary"
                            title="Descargar"
                            @click.stop="openAttachment(att)"
                          />
                          <VBtn
                            icon="ri-delete-bin-line"
                            size="x-small"
                            variant="text"
                            color="error"
                            title="Eliminar"
                            @click.stop="deleteAttachment(att.id)"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Subir Nuevos Comprobantes -->
              <ReceiptUploader
                v-model="newReceiptFiles"
                label="Adjuntar Nuevos Comprobantes (Foto / PDF)"
                hint="Puedes agregar o reemplazar fotos del comprobante de pago"
                :max-files="5"
                @error="msg => showNotification(msg, 'error')"
              />
            </VCol>
          </VRow>

          <VDivider />

          <VCardActions
            class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
            style="position: sticky; bottom: 0; z-index: 2;"
          >
            <VBtn
              color="secondary"
              variant="outlined"
              prepend-icon="ri-close-line"
              class="rounded-lg px-6 font-weight-medium"
              height="40"
              @click="closeDialog"
            >
              Cancelar
            </VBtn>
            <VBtn
              color="primary"
              variant="elevated"
              type="submit"
              :loading="loading"
              :disabled="loading"
              prepend-icon="ri-refresh-line"
              class="rounded-lg px-6 font-weight-bold"
              height="40"
            >
              Actualizar Pago
            </VBtn>
          </VCardActions>
        </VForm>
      </VCardText>
    </VCard>
  </VDialog>
</template>

<style scoped>
.existing-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: 12px;
}

.existing-card {
  border-radius: 8px;
  border: 1px solid var(--border-glass, rgba(0, 0, 0, 0.08));
  background: var(--bg-surface, #ffffff);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.existing-media {
  height: 95px;
  width: 100%;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  cursor: pointer;
  overflow: hidden;
}

.existing-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.existing-media:hover .existing-img {
  transform: scale(1.06);
}

.existing-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.existing-media:hover .existing-overlay {
  opacity: 1;
}

.pdf-media {
  background: #fef2f2;
  flex-direction: column;
  gap: 2px;
}

.pdf-tag {
  font-size: 9px;
  font-weight: 800;
  color: #dc2626;
  letter-spacing: 0.5px;
}

.existing-info {
  background: var(--bg-surface, #ffffff);
  border-top: 1px solid var(--border-glass, rgba(0, 0, 0, 0.05));
}
</style>