<script setup>
import { ref, watch } from 'vue'
import { useLoaderStore } from '@/stores/loader'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { $api } from '@/utils/api'

// Props
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  employee: {
    type: Object,
    default: () => ({}),
  },
})

// Emits
const emit = defineEmits(['update:modelValue', 'employee-updated'])

// Estado
const loader = useLoaderStore()
const { showNotification } = useGlobalToast()

const employeeForm = ref({
  id: null,
  identification: '',
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  position: '',
  salary: 0,
  hired_at: null,
  status: 'active',
})

const employeeFormRef = ref(null)

const statusOptions = [
  { label: 'Activo', value: 'active', color: 'success' },
  { label: 'Inactivo', value: 'inactive', color: 'error' },
]

// Reglas de validación
const requiredRule = v => !!v || 'Campo obligatorio'
const minLengthRule = min => v => !v || v.length >= min || `Mínimo ${min} caracteres`
const maxLengthRule = max => v => !v || v.length <= max || `Máximo ${max} caracteres`
const emailRule = v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Email no válido'
const numericRule = v => !v || !isNaN(v) || 'Debe ser un número'
const minValueRule = min => v => !v || parseFloat(v) >= min || `Mínimo ${min}`
const maxValueRule = max => v => !v || parseFloat(v) <= max || `Máximo ${max}`

// Validación de cédula ecuatoriana
const ecuadorianIdRule = v => {
  if (!v) return 'Campo obligatorio'
    
  // Eliminar espacios y guiones
  const cleanId = v.replace(/[\s-]/g, '')
    
  // Debe tener exactamente 10 dígitos
  if (!/^\d{10}$/.test(cleanId)) {
    return 'La cédula debe tener exactamente 10 dígitos'
  }
    
  // Los dos primeros dígitos no pueden ser 00
  if (cleanId.substring(0, 2) === '00') {
    return 'Los dos primeros dígitos no pueden ser 00'
  }
    
  // Validar provincia (01-24, excepto 30 que es para personas naturales)
  const province = parseInt(cleanId.substring(0, 2))
  if (province < 1 || province > 24) {
    return 'Código de provincia inválido'
  }
    
  // Algoritmo de validación de cédula ecuatoriana
  const digits = cleanId.split('').map(Number)
  const provinceCode = digits[0] * 10 + digits[1]
  const thirdDigit = digits[2]
    
  // El tercer dígito debe ser 0-5 (0-9 para personas naturales, 6 para sociedades públicas)
  if (thirdDigit < 0 || thirdDigit > 5) {
    return 'Tercer dígito inválido'
  }
    
  // Calcular dígito verificador
  const coefficients = [2, 1, 2, 1, 2, 1, 2, 1, 2]
  let sum = 0
    
  for (let i = 0; i < 9; i++) {
    let product = digits[i] * coefficients[i]
    if (product >= 10) {
      product = product - 9
    }
    sum += product
  }
    
  const remainder = sum % 10
  const calculatedVerifier = remainder === 0 ? 0 : 10 - remainder
  const actualVerifier = digits[9]
    
  if (calculatedVerifier !== actualVerifier) {
    return 'Cédula inválida - dígito verificador incorrecto'
  }
    
  return true
}

const identificationRules = [
  ecuadorianIdRule,
  maxLengthRule(10),
]

const nameRules = [
  requiredRule,
  minLengthRule(2),
  maxLengthRule(100),
]

const emailRules = [
  requiredRule,
  emailRule,
  maxLengthRule(150),
]

const phoneRules = [
  v => !v || /^\d{10}$/.test(String(v).replace(/\D/g, '')) || 'El teléfono debe tener 10 dígitos',
]

const positionRules = [
  requiredRule,
  minLengthRule(2),
  maxLengthRule(100),
]

const salaryRules = [
  requiredRule,
  numericRule,
  minValueRule(0),
  maxValueRule(99999999.99),
]

const hiredAtRules = [
  requiredRule,
]

const filterDigitsKey = event => {
  if (event.key && event.key.length > 1) return
  const charStr = event.key || String.fromCharCode(event.keyCode || event.which)
  if (!/^[0-9]$/.test(charStr)) {
    event.preventDefault()
  }
}

// Métodos
const loadEmployeeData = () => {
  if (props.employee) {
    const isActive = !props.employee.deleted_at && (
      props.employee.status === undefined ||
      props.employee.status === null ||
      props.employee.status === 'active' ||
      props.employee.status === 1 ||
      props.employee.status === '1'
    )

    employeeForm.value = {
      id: props.employee.id,
      identification: props.employee.identification,
      first_name: props.employee.first_name,
      last_name: props.employee.last_name,
      email: props.employee.email,
      phone: props.employee.phone || '',
      position: props.employee.position,
      salary: props.employee.salary,
      hired_at: props.employee.hired_at?.split(' ')[0] || null,
      status: isActive ? 'active' : 'inactive',
    }
  }
}

const resetEmployeeForm = () => {
  employeeForm.value = {
    id: null,
    identification: '',
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    position: '',
    salary: 0,
    hired_at: null,
    status: 'active',
  }
  if (employeeFormRef.value) {
    employeeFormRef.value.reset()
  }
}

const updateEmployee = async () => {
  if (employeeFormRef.value && typeof employeeFormRef.value.validate === 'function') {
    const valid = await employeeFormRef.value.validate()
    if (!valid.valid) {
      showNotification('Por favor, completa todos los campos obligatorios', 'warning')
      
      return
    }
  }

  try {
    loader.start()
        
    const response = await $api(`employees/${employeeForm.value.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        identification: employeeForm.value.identification.trim(),
        first_name: employeeForm.value.first_name.trim(),
        last_name: employeeForm.value.last_name.trim(),
        email: employeeForm.value.email.trim(),
        phone: employeeForm.value.phone ? employeeForm.value.phone.trim() : null,
        position: employeeForm.value.position.trim(),
        salary: parseFloat(employeeForm.value.salary),
        hired_at: employeeForm.value.hired_at,
        status: employeeForm.value.status,
        is_active: employeeForm.value.status === 'active',
      }),
    })

    if (response.status === 200) {
      showNotification('Empleado actualizado exitosamente', 'success')
            
      // Cerrar diálogo
      emit('update:modelValue', false)
            
      // Emitir evento de empleado actualizado
      emit('employee-updated', response.employee)
            
      // Resetear formulario
      resetEmployeeForm()
    }
  } catch (error) {
    console.error('Error al actualizar empleado:', error)
    showNotification('Error al actualizar empleado', 'error')
  } finally {
    loader.stop()
  }
}

const closeDialog = () => {
  emit('update:modelValue', false)
  resetEmployeeForm()
}

// Watchers
watch(() => props.modelValue, newValue => {
  if (newValue) {
    loadEmployeeData()
  } else {
    resetEmployeeForm()
  }
})

watch(() => props.employee, () => {
  if (props.modelValue) {
    loadEmployeeData()
  }
}, { deep: true })
</script>

<template>
  <VDialog
    scrollable
    :model-value="modelValue"
    max-width="620"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <VCard class="custom-dialog-card elevation-24">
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
          Editar Empleado
        </h3>
        <p class="custom-dialog-subtitle">
          Actualización de datos personales y laborales
        </p>
      </div>
            
      <VCardText class="pa-4">
        <VForm
          ref="employeeFormRef"
          @submit.prevent="updateEmployee"
        >
          <!-- Información Personal -->
          <div class="mb-4">
            <h3 class="text-h6 font-weight-medium mb-3">
              Información Personal
            </h3>
            <VRow>
              <VCol
                cols="12"
                md="6"
              >
                <VTextField
                  v-model="employeeForm.identification"
                  :rules="identificationRules"
                  label="Cédula"
                  placeholder="Ej. 1710034065"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-id-card-line"
                  hide-details="auto"
                  required
                  maxlength="10"
                  @keypress="filterDigitsKey"
                />
              </VCol>

              <VCol
                cols="12"
                md="6"
              >
                <VTextField
                  v-model="employeeForm.first_name"
                  :rules="nameRules"
                  label="Nombres"
                  placeholder="Ej. JUAN CARLOS"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-user-line"
                  hide-details="auto"
                  required
                />
              </VCol>

              <VCol
                cols="12"
                md="6"
              >
                <VTextField
                  v-model="employeeForm.last_name"
                  :rules="nameRules"
                  label="Apellidos"
                  placeholder="Ej. PÉREZ GARCÍA"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-user-line"
                  hide-details="auto"
                  required
                />
              </VCol>

              <VCol
                cols="12"
                md="6"
              >
                <VTextField
                  v-model="employeeForm.email"
                  :rules="emailRules"
                  label="Email"
                  placeholder="Ej. juan.perez@empresa.com"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-mail-line"
                  hide-details="auto"
                  required
                  type="email"
                />
              </VCol>

              <VCol
                cols="12"
                md="6"
              >
                <VTextField
                  v-model="employeeForm.phone"
                  :rules="phoneRules"
                  label="Teléfono"
                  placeholder="Ej. 0991234567"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-phone-line"
                  hide-details="auto"
                  maxlength="10"
                  @keypress="filterDigitsKey"
                />
              </VCol>

              <VCol
                cols="12"
                md="6"
              >
                <VTextField
                  v-model="employeeForm.position"
                  :rules="positionRules"
                  label="Cargo"
                  placeholder="Ej. DESARROLLADOR SENIOR"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-briefcase-line"
                  hide-details="auto"
                  required
                />
              </VCol>
            </VRow>
          </div>

          <!-- Información Laboral -->
          <div class="mb-4">
            <h3 class="text-h6 font-weight-medium mb-3">
              Información Laboral
            </h3>
            <VRow>
              <VCol
                cols="12"
                md="4"
              >
                <VTextField
                  v-model="employeeForm.salary"
                  :rules="salaryRules"
                  label="Salario"
                  placeholder="0.00"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-money-dollar-circle-line"
                  hide-details="auto"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                />
              </VCol>

              <VCol
                cols="12"
                md="4"
              >
                <VTextField
                  v-model="employeeForm.hired_at"
                  :rules="hiredAtRules"
                  label="Fecha de Contratación"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-calendar-line"
                  hide-details="auto"
                  type="date"
                  required
                />
              </VCol>

              <VCol
                cols="12"
                md="4"
              >
                <VSelect
                  v-model="employeeForm.status"
                  :items="statusOptions"
                  item-title="label"
                  item-value="value"
                  label="Estado Laboral"
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="ri-toggle-line"
                  hide-details="auto"
                  required
                >
                  <template #selection="{ item }">
                    <div class="d-flex align-center gap-2">
                      <VBadge
                        dot
                        :color="item.raw.value === 'active' ? 'success' : 'error'"
                        inline
                      />
                      <span class="font-weight-medium">{{ item.raw.label }}</span>
                    </div>
                  </template>
                  <template #item="{ item, props: itemProps }">
                    <VListItem
                      v-bind="itemProps"
                      :title="undefined"
                    >
                      <template #prepend>
                        <VBadge
                          dot
                          :color="item.raw.value === 'active' ? 'success' : 'error'"
                          class="me-2"
                        />
                      </template>
                      <VListItemTitle>{{ item.raw.label }}</VListItemTitle>
                    </VListItem>
                  </template>
                </VSelect>
              </VCol>
            </VRow>
          </div>
        </VForm>
      </VCardText>

      <VDivider />
      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          variant="outlined"
          color="secondary"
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
          prepend-icon="ri-refresh-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          @click="updateEmployee"
        >
          Actualizar Empleado
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
