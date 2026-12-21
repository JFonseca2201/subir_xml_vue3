<script setup>
import { ref, watch, onMounted, computed } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { $api, getStorageUrl } from '@/utils/api'
import { usePermissions } from '@/composables/usePermissions'
import UserAddDialog from '@/components/inventory/users/UserAddDialog.vue'
import UserViewDialog from '@/components/inventory/users/UserViewDialog.vue'
import UserEditDialog from '@/components/inventory/users/UserEditDialog.vue'
import UserDeleteDialog from '@/components/inventory/users/UserDeleteDialog.vue'

const { showNotification } = useGlobalToast()
const { can } = usePermissions()
const roles = ref([])

const isUserAddDialogVisible = ref(false)
const isUserEditDialogVisible = ref(false)
const isUserDeleteDialogVisible = ref(false)
const isUserViewDialogVisible = ref(false)

const isLoading = ref(false)
const isSearching = ref(false)
const list_users = ref([])
const seachQuery = ref(null)
const user_selected_edit = ref(null)
const user_selected_delete = ref(null)
const user_selected_view = ref(null)
const viewLoading = ref(false)

// Helper de estado del usuario
const isUserActive = user => {
  if (!user) return false
  if (user.status !== undefined && user.status !== null) {
    return String(user.status) === '1' || user.status === 1 || user.status === 'active' || user.status === true
  }
  if (user.is_active !== undefined && user.is_active !== null) {
    return user.is_active === true || user.is_active === 1 || String(user.is_active) === '1'
  }

  return true
}

// Métricas computadas
const activeUsersCount = computed(() => {
  return list_users.value.filter(u => isUserActive(u)).length
})

const usersWithRoleCount = computed(() => {
  return list_users.value.filter(u => !!u.role?.name).length
})

const hasActiveFilters = computed(() => {
  return !!(seachQuery.value && seachQuery.value.trim())
})

const resetFilters = () => {
  seachQuery.value = null
  list()
}

const formatDate = date => {
  if (!date) return '-'
  const clean = String(date).split('T')[0].split(' ')[0]
  const parts = clean.split('-')
  if (parts.length === 3) {
    return `${parts[0]}/${parts[1]}/${parts[2]}`
  }
  const d = new Date(date)
  if (isNaN(d.getTime())) return date
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')

  return `${y}/${m}/${day}`
}

const normalizeAvatarUrl = avatar => {
  if (!avatar) return null
  return getStorageUrl(avatar)
}

const getUserInitials = (name, surname) => {
  const n = (name || '').trim()
  const s = (surname || '').trim()
  if (n && s) return (n[0] + s[0]).toUpperCase()
  if (n) return n.slice(0, 2).toUpperCase()

  return 'US'
}

let usersAbortController = null

const list = async () => {
  if (usersAbortController) {
    usersAbortController.abort()
  }
  usersAbortController = new AbortController()

  isLoading.value = true
  try {
    const resp = await $api("users?search=" + (seachQuery.value ? seachQuery.value : ''), {
      method: 'GET',
      signal: usersAbortController.signal,
    })

    list_users.value = (resp.users || []).map(user => ({
      ...user,
      avatar: normalizeAvatarUrl(user.avatar),
    }))
  } catch (error) {
    if (error?.name === 'AbortError' || error?.message?.includes('aborted')) return
    console.error('Error al cargar usuarios:', error)
  } finally {
    isLoading.value = false
    isSearching.value = false
  }
}

const debouncedList = useDebounceFn(() => {
  list()
}, 350)

const addNewUser = newUser => {
  const userToAdd = {
    ...newUser,
    role: { ...newUser.role },
  }

  list_users.value.unshift(userToAdd)
  showNotification('Usuario agregado correctamente', 'success')
}

const addEditUser = updatedUser => {
  const index = list_users.value.findIndex(user => user.id === updatedUser.id)
  if (index !== -1) {
    const currentUser = list_users.value[index]

    const userToUpdate = {
      ...updatedUser,
      avatar: updatedUser.avatar || currentUser.avatar,
      role: updatedUser.role || currentUser.role,
      role_id: updatedUser.role_id || currentUser.role_id,
    }

    list_users.value[index] = userToUpdate
    showNotification('Usuario actualizado correctamente', 'success')
  } else {
    list()
  }
}

const addDeleteUser = deletedUser => {
  const index = list_users.value.findIndex(user => user.id === deletedUser.id)
  if (index !== -1) {
    list_users.value.splice(index, 1)
    showNotification('Usuario eliminado correctamente', 'success')
  } else {
    list()
  }
}

const viewItem = async item => {
  isUserViewDialogVisible.value = true
  viewLoading.value = true
  user_selected_view.value = { ...item }

  try {
    const resp = await $api(`users/${item.id}`, {
      method: 'GET',
      onResponseError({ response }) {
        console.error('Error al cargar detalles del usuario:', response._data)
        showNotification('Error al cargar detalles del usuario', 'error')
      },
    })

    if (resp?.user) {
      user_selected_view.value = {
        ...resp.user,
        avatar: normalizeAvatarUrl(resp.user.avatar),
      }
    }
  } catch (error) {
    console.error('Error al cargar usuario:', error)
    showNotification('Error al cargar usuario', 'error')
    isUserViewDialogVisible.value = false
  } finally {
    viewLoading.value = false
  }
}

const editItem = item => {
  user_selected_edit.value = item
  isUserEditDialogVisible.value = true
}

const deleteItem = item => {
  if (item.id === 1) {
    showNotification('No se puede eliminar al usuario con ID 1 (Super-Admin)', 'error')

    return
  }
  user_selected_delete.value = item
  isUserDeleteDialogVisible.value = true
}

const loadRoles = async () => {
  try {
    const resp = await $api("role", {
      method: "GET",
      onResponseError({ response }) {
        console.error('Error al cargar roles:', response._data?.error)
      },
    })

    roles.value = resp.roles || []
  } catch (error) {
    console.error('Error al cargar roles:', error)
  }
}

watch(seachQuery, () => {
  isSearching.value = true
  debouncedList()
})

onMounted(() => {
  loadRoles()
  list()
})
</script>

<template>
  <div class="pa-4 pa-sm-6 users-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar size="42" color="primary" variant="tonal" rounded="lg" class="me-3">
            <VIcon icon="ri-shield-user-line" size="26" />
          </VAvatar>
          Gestión de Usuarios
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Cuentas de acceso, credenciales y asignación de roles en el sistema
        </p>
      </div>

      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
        <VBtn v-if="can('register_user')" color="primary" prepend-icon="ri-add-line"
          class="elevation-2 font-weight-bold" @click="isUserAddDialogVisible = true">
          Nuevo Usuario
        </VBtn>
      </div>
    </div>

    <!-- Barra de Métricas Rápidas (KPIs) -->
    <VRow class="mb-4 d-none d-sm-flex" dense>
      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-user-follow-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Total Usuarios
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis text-truncate">
              {{ list_users.length }} <span class="text-caption text-disabled font-weight-regular">en sistema</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="success" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-checkbox-circle-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Usuarios Activos
            </div>
            <div class="text-h6 font-weight-bold text-success text-truncate">
              {{ activeUsersCount }} <span class="text-caption text-disabled font-weight-regular">activos</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 h-100">
          <VAvatar size="44" color="info" variant="tonal" rounded="lg" class="flex-shrink-0">
            <VIcon icon="ri-shield-keyhole-line" size="24" />
          </VAvatar>
          <div class="min-w-0 flex-grow-1">
            <div class="text-caption text-medium-emphasis font-weight-medium text-truncate">
              Con Rol Asignado
            </div>
            <div class="text-h6 font-weight-bold text-info text-truncate">
              {{ usersWithRoleCount }} <span class="text-caption text-disabled font-weight-regular">usuarios</span>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Filtros y Búsqueda -->
    <VCard class="rounded-xl border elevation-0 mb-5 bg-surface">
      <VCardText class="pa-4">
        <div class="d-flex align-center justify-space-between mb-3">
          <div class="d-flex align-center gap-2 text-subtitle-2 font-weight-bold text-high-emphasis">
            <VIcon icon="ri-filter-3-line" size="18" color="primary" />
            <span>Filtros de Búsqueda</span>
          </div>

          <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line"
            class="font-weight-semibold" @click="resetFilters">
            Limpiar Filtros
          </VBtn>
        </div>

        <VRow dense class="gap-y-3">
          <VCol cols="12">
            <VTextField v-model="seachQuery" label="Buscar usuario" placeholder="Nombre, email, identificación..."
              variant="outlined" density="comfortable" hide-details="auto" clearable color="primary"
              :loading="isLoading || isSearching" prepend-inner-icon="ri-search-2-line" />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- ESTADO DE CARGA -->
    <div v-if="isLoading">
      <!-- Skeleton Móvil -->
      <div class="d-md-none d-flex flex-column gap-3">
        <VCard v-for="n in 4" :key="'mob-skel-usr-' + n" class="mobile-user-card elevation-0 pa-4">
          <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
            <div class="shimmer-line" style="width: 80px; height: 16px;" />
            <div class="d-flex gap-1">
              <div class="shimmer-button rounded" style="width: 28px; height: 28px;" />
              <div class="shimmer-button rounded" style="width: 28px; height: 28px;" />
            </div>
          </div>
          <div class="d-flex align-center gap-3 mb-3">
            <div class="shimmer-circle" style="width: 40px; height: 40px; border-radius: 8px;" />
            <div class="flex-grow-1">
              <div class="shimmer-line w-75 mb-2" style="height: 16px;" />
              <div class="shimmer-line w-40" style="height: 12px;" />
            </div>
          </div>
          <div class="d-flex justify-space-between pt-2 border-t">
            <div class="shimmer-line" style="width: 70px; height: 16px;" />
            <div class="shimmer-chip" style="width: 70px; height: 24px;" />
          </div>
        </VCard>
      </div>

      <!-- Skeleton Escritorio -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable>
          <tbody>
            <tr v-for="n in 5" :key="n" class="skeleton-row align-middle">
              <td class="py-3" style="width: 30%;">
                <div class="d-flex align-center gap-3">
                  <div class="shimmer-circle flex-shrink-0" style="width: 38px; height: 38px; border-radius: 50%;" />
                  <div class="flex-grow-1">
                    <div class="shimmer-line w-75 mb-1.5" />
                    <div class="shimmer-line w-40" />
                  </div>
                </div>
              </td>
              <td class="py-3" style="width: 26%;">
                <div class="shimmer-line w-75" />
              </td>
              <td class="py-3" style="width: 19%;">
                <div class="shimmer-chip" />
              </td>
              <td class="py-3" style="width: 12%;">
                <div class="shimmer-line w-60" />
              </td>
              <td class="py-3 text-center" style="width: 13%;">
                <div class="d-flex justify-center gap-1">
                  <div class="shimmer-button rounded" />
                  <div class="shimmer-button rounded" />
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCard>
    </div>

    <!-- ESTADO VACÍO -->
    <VCard v-else-if="!list_users || list_users.length === 0"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4">
      <VAvatar size="76" color="primary" variant="tonal" class="mb-4">
        <VIcon size="38" icon="ri-user-unfollow-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron usuarios
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-5 mx-auto" style="max-width: 480px;">
        Intenta ajustar los términos de búsqueda o registra un nuevo usuario al sistema.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn v-if="hasActiveFilters" variant="outlined" color="secondary" prepend-icon="ri-filter-off-line"
          @click="resetFilters">
          Restablecer Filtros
        </VBtn>
        <VBtn v-if="can('register_user')" color="primary" prepend-icon="ri-add-line"
          @click="isUserAddDialogVisible = true">
          Nuevo Usuario
        </VBtn>
      </div>
    </VCard>

    <!-- LISTADO DE USUARIOS (MÓVIL Y ESCRITORIO) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4">
        <VCard v-for="user in list_users" :key="'mob-user-' + user.id" class="mobile-user-card elevation-0">
          <!-- Cabecera Móvil: ID + Rol + Acciones Rápidas -->
          <div class="d-flex align-center justify-space-between gap-2 mb-2 pb-2 border-b">
            <div class="d-flex align-center gap-2 min-w-0">
              <span class="text-caption text-disabled font-weight-bold">#{{ user.id }}</span>
              <VChip size="x-small" :color="user.role?.name?.toLowerCase().includes('admin') ? 'primary' : 'secondary'"
                variant="tonal" class="font-weight-semibold text-uppercase">
                <VIcon icon="ri-shield-keyhole-line" size="12" class="me-1" />
                {{ user.role?.name || 'Sin rol' }}
              </VChip>
            </div>

            <!-- Botones de Acción Móvil -->
            <div class="d-flex align-center gap-1 flex-shrink-0">
              <VBtn size="x-small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Ficha"
                @click="viewItem(user)" />
              <VBtn v-if="can('edit_user')" size="x-small" color="warning" variant="tonal" icon="ri-pencil-line"
                title="Editar Usuario" @click="editItem(user)" />
              <VBtn v-if="can('delete_user') && user.id !== 1" size="x-small" color="error" variant="tonal"
                icon="ri-delete-bin-line" title="Eliminar Usuario" @click="deleteItem(user)" />
            </div>
          </div>

          <!-- Usuario Nombre y Avatar -->
          <div class="d-flex align-start gap-3 mb-2">
            <VAvatar size="40" rounded="circle" color="primary" variant="tonal"
              class="font-weight-bold elevation-0 flex-shrink-0 mt-0.5">
              <span>{{ getUserInitials(user.name, user.surname) }}</span>
            </VAvatar>
            <div class="min-w-0 flex-grow-1">
              <div class="font-weight-bold text-high-emphasis text-uppercase text-body-1">
                {{ user.name }} {{ user.surname || '' }}
              </div>
              <div class="text-caption text-medium-emphasis mt-0.5 d-flex align-center gap-1">
                <VIcon icon="ri-mail-line" size="14" color="medium-emphasis" />
                <span class="text-truncate">{{ user.email }}</span>
              </div>
            </div>
          </div>

          <!-- Pie Móvil: Fecha de Registro y Estado -->
          <div class="d-flex align-center justify-space-between pt-1.5 border-t">
            <span class="text-caption text-disabled font-weight-medium">
              Reg: {{ formatDate(user.created_at) }}
            </span>
            <div class="status-pill-clean" :class="isUserActive(user) ? 'status-paid' : 'status-pending'">
              <span class="status-dot" />
              <span>{{ isUserActive(user) ? 'Activo' : 'Inactivo' }}</span>
            </div>
          </div>
        </VCard>
      </div>

      <!-- VISTA ESCRITORIO: TABLA MODERNA (d-none d-md-block) -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable hover class="users-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 30%;">
                Usuario
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 26%;">
                Email
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 19%;">
                Rol de Acceso
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 12%;">
                Fecha Reg.
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 13%;">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in list_users" :key="user.id" class="user-table-row">
              <!-- Usuario con Avatar circular e indicador de estado -->
              <td class="py-3">
                <div class="d-flex align-center gap-3 min-w-0">
                  <div class="position-relative d-inline-flex align-center justify-center flex-shrink-0">
                    <VAvatar size="38" rounded="circle" color="primary" variant="tonal"
                      class="font-weight-bold elevation-0 cursor-pointer" @click="viewItem(user)">
                      <span class="text-caption font-weight-bold">{{ getUserInitials(user.name, user.surname) }}</span>
                    </VAvatar>
                    <VTooltip location="top">
                      <template #activator="{ props: statusTipProps }">
                        <span v-if="isUserActive(user)" v-bind="statusTipProps" class="position-absolute"
                          style="bottom: 0; right: 0; width: 11px; height: 11px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.18);" />
                        <span v-else v-bind="statusTipProps"
                          class="position-absolute d-inline-flex align-center justify-center"
                          style="bottom: -1px; right: -1px; width: 15px; height: 15px; border-radius: 50%; background-color: #ef4444; color: #fff; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.2);">
                          <VIcon icon="ri-close-line" size="10" />
                        </span>
                      </template>
                      <span>{{ isUserActive(user) ? 'Activo' : 'Inactivo' }}</span>
                    </VTooltip>
                  </div>
                  <div class="min-w-0 flex-grow-1">
                    <div class="font-weight-bold text-high-emphasis text-uppercase text-body-2 text-truncate cursor-pointer hover-underline"
                      :title="`${user.name} ${user.surname || ''}`" @click="viewItem(user)">
                      {{ user.name }} {{ user.surname || '' }}
                    </div>
                  </div>
                </div>
              </td>

              <!-- Email -->
              <td class="py-3">
                <span class="text-body-2 text-medium-emphasis text-truncate d-block" :title="user.email">
                  {{ user.email }}
                </span>
              </td>

              <!-- Rol (Único VChip justificado) -->
              <td class="py-3">
                <VChip size="small" :color="user.role?.name?.toLowerCase().includes('admin') ? 'primary' : 'secondary'"
                  variant="tonal" class="font-weight-semibold text-uppercase">
                  <VIcon icon="ri-shield-keyhole-line" size="14" class="me-1" />
                  {{ user.role?.name || 'Sin rol' }}
                </VChip>
              </td>

              <!-- Fecha -->
              <td class="py-3" style="white-space: nowrap;">
                <span class="text-caption text-medium-emphasis">
                  {{ formatDate(user.created_at) }}
                </span>
              </td>

              <!-- Acciones -->
              <td class="text-center">
                <div class="d-flex justify-center align-center gap-1">
                  <VBtn size="small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Ficha de Usuario"
                    @click="viewItem(user)" />
                  <VBtn v-if="can('edit_user')" size="small" color="warning" variant="tonal" icon="ri-pencil-line"
                    title="Editar Usuario" @click="editItem(user)" />
                  <VBtn v-if="can('delete_user') && user.id !== 1" size="small" color="error" variant="tonal"
                    icon="ri-delete-bin-line" title="Eliminar Usuario" @click="deleteItem(user)" />
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCard>

      <!-- Paginación / Resumen -->
      <VCard class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
        <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100">
          <div class="text-body-2 text-medium-emphasis">
            Mostrando <strong class="text-high-emphasis">{{ list_users.length }}</strong> usuarios registrados
          </div>
        </div>
      </VCard>
    </div>

    <!-- DIÁLOGOS -->
    <UserAddDialog v-if="isUserAddDialogVisible" v-model:isDialogVisible="isUserAddDialogVisible" :roles="roles"
      @add-user="addNewUser" />
    <UserViewDialog v-if="isUserViewDialogVisible && user_selected_view"
      v-model:isDialogVisible="isUserViewDialogVisible" :user="user_selected_view" :loading="viewLoading" />
    <UserEditDialog v-if="isUserEditDialogVisible && user_selected_edit"
      v-model:isDialogVisible="isUserEditDialogVisible" :user-selected="user_selected_edit" :roles="roles"
      @edit-user="addEditUser" />
    <UserDeleteDialog v-if="isUserDeleteDialogVisible && user_selected_delete"
      v-model:isDialogVisible="isUserDeleteDialogVisible" :user-selected="user_selected_delete"
      @delete-user="addDeleteUser" />
  </div>
</template>


