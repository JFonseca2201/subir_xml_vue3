<script setup>
import { ref, watch, onMounted } from 'vue'
import { useLoaderStore } from '@/stores/loader'
import FormValidationAlert from '@/components/common/FormValidationAlert.vue'
import { useFormValidation } from '@/composables/useFormValidation'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  warehouseSelected: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits([
  'update:isDialogVisible',
  'updateWarehouse',
])

const warehouse = ref({
  name: '',
  address: '',
  state: 1, // 1 = Activo, 0 = Inactivo
})

const formRef = ref(null)

const requiredRule = v => !!v || 'Campo obligatorio'

const nameRules = [
  requiredRule,
  v => {
    if (!v) return 'Campo obligatorio'
    if (v.length < 3) return 'El nombre debe tener al menos 3 caracteres'
    if (v.length > 255) return 'El nombre no puede exceder 255 caracteres'
    
    return true
  },
]

const addressRules = [
  v => {
    if (v && v.length > 1000) return 'La dirección no puede exceder 1000 caracteres'
    
    return true
  },
]

const warning = ref(null)
const error_exist = ref(null)
const loader = useLoaderStore()
const { validationAlertVisible, validationAlertMessage, validateAndNotify, resetValidationAlert } = useFormValidation()

const notificationShow = ref(false)
const notificationMessage = ref('')
const notificationType = ref('success')

const showNotification = (message, type = 'success') => {
  notificationMessage.value = message
  notificationType.value = type
  notificationShow.value = true
}

const update = async () => {
  error_exist.value = null
  warning.value = null
  loader.start()

  if (formRef.value && typeof formRef.value.validate === 'function') {
    const valid = await validateAndNotify(formRef, '#warehouseEditForm')
    if (!valid.valid) {
      loader.stop()
      warning.value = 'Corrige los campos obligatorios.'
      
      return
    }
  }

  try {
    let data = {
      name: props.warehouseSelected.name,
      address: props.warehouseSelected.address,
      state: props.warehouseSelected.state,
      sucursale_id: props.warehouseSelected.sucursale_id || 1,
    }
    console.log('Actualizando almacén:', data)

    const resp = await $api('warehouses/' + props.warehouseSelected.id, {
      method: "PUT",
      body: data,
      onResponseError({ response }) {
        error_exist.value = 'Error al actualizar almacén, verifique que no exista el almacén con el mismo nombre: ' + (response?._data?.message || '')
      },
    })

    console.log(resp)
    showNotification('Almacén actualizado con éxito', 'success')

    const updatedWarehouse = {
      id: props.warehouseSelected.id,
      name: props.warehouseSelected.name.toUpperCase(),
      address: props.warehouseSelected.address?.toUpperCase() || null,
      state: props.warehouseSelected.state,
      created_at: props.warehouseSelected.created_at,
    }

    emit('updateWarehouse', updatedWarehouse)
    setTimeout(() => {
      onFormReset()
    }, 500)

    loader.stop()

  } catch (error) {
    console.log(error)
    error_exist.value = 'Error al actualizar almacén, verifique que no exista el almacén con el mismo nombre'
    loader.stop()
  } finally {
    loader.stop()
  }
}

const onFormReset = () => {
  warehouse.value = {
    name: '',
    address: '',
    state: null,
  }
  warning.value = null
  error_exist.value = null
  emit('update:isDialogVisible', false)
}
</script>

<template>
  <VDialog
    scrollable
    :width="$vuetify.display.smAndDown ? 'auto' : 720"
    :model-value="props.isDialogVisible"
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:isDialogVisible', val)"
  >
    <VCard class="custom-dialog-card pa-0 elevation-10">
      <!-- Header Banner Primary -->
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="onFormReset"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-store-2-line" />
        </div>
        <h3 class="custom-dialog-title">
          Editar Almacén
        </h3>
        <p class="custom-dialog-subtitle">
          Modifica los datos del almacén o bodega seleccionada
        </p>
      </div>

      <VCardText class="pa-6 pa-sm-8">
        <!-- Alerta de Validación de Campos Obligatorios -->
        <FormValidationAlert
          :visible="Boolean(warning || validationAlertVisible)"
          :message="warning || validationAlertMessage"
          @close="warning = null; validationAlertVisible = false"
        />

        <VAlert
          v-if="error_exist"
          type="error"
          variant="tonal"
          closable
          class="mb-4 rounded-lg form-validation-alert"
          @click:close="error_exist = null"
        >
          {{ error_exist }}
        </VAlert>
        <!-- Form -->
        <VForm
          id="warehouseEditForm"
          ref="formRef"
          @submit.prevent="update"
        >
          <VRow>
            <!-- Nombre -->
            <VCol
              cols="12"
              sm="12"
            >
              <VTextField
                v-model="warehouseSelected.name"
                :rules="nameRules"
                label="Nombre"
                placeholder="ej. Almacén Central"
                variant="outlined"
                density="comfortable"
                prepend-inner-icon="ri-store-line"
                hide-details="auto"
                required
              />
            </VCol>

            <!-- Dirección -->
            <VCol
              cols="12"
              sm="12"
            >
              <VTextField
                v-model="warehouseSelected.address"
                :rules="addressRules"
                label="Dirección"
                placeholder="ej. Calle Ficticia 123"
                variant="outlined"
                density="comfortable"
                prepend-inner-icon="ri-map-pin-line"
                hide-details="auto"
              />
            </VCol>

            <!-- Estado -->
            <VCol
              cols="12"
              sm="12"
            >
              <VSelect
                v-model="props.warehouseSelected.state"
                label="Estado"
                prepend-inner-icon="ri-toggle-line"
                variant="outlined"
                density="comfortable"
                :items="[
                  { title: 'Activo', value: 1 },
                  { title: 'Inactivo', value: 0 }
                ]"
                required
              />
            </VCol>

            <!-- Alertas de Error/Éxito -->
            <VCol
              v-if="warning"
              cols="12"
            >
              <VAlert
                color="warning"
                variant="tonal"
                closable
              >
                {{ warning }}
              </VAlert>
            </VCol>
            <VCol
              v-if="error_exist"
              cols="12"
            >
              <VAlert
                color="error"
                variant="tonal"
                closable
              >
                {{ error_exist }}
              </VAlert>
            </VCol>
          </VRow>
        </VForm>
      </VCardText>

      <VDivider />

      <!-- Acciones -->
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
          @click="onFormReset"
        >
          Cancelar
        </VBtn>

        <VBtn
          type="submit"
          form="warehouseEditForm"
          color="primary"
          variant="elevated"
          prepend-icon="ri-refresh-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="loader.loading"
          :disabled="loader.loading"
        >
          Actualizar Almacén
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>

  <!-- Notificación Toast -->
  <NotificationToast
    v-model:show="notificationShow"
    :message="notificationMessage"
    :type="notificationType"
  />
</template>
