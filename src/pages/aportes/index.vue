<script setup>
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from 'vue'
import { useLoaderStore } from '@/stores/loader'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { $api } from '@/utils/api'
import { useRouter } from 'vue-router'
import AporteCreateDialog from '@/components/inventory/aportes/AporteCreateDialog.vue'
import AporteEditDialog from '@/components/inventory/aportes/AporteEditDialog.vue'
import MovementReceiptNoteDialog from '@/components/inventory/finances-records/MovementReceiptNoteDialog.vue'
import AttachReceiptsDialog from '@/components/common/AttachReceiptsDialog.vue'

// Router y seguridad
const router = useRouter()
const loader = useLoaderStore()
const { showNotification } = useGlobalToast()

// Obtener usuario actual del localStorage
const currentUser = computed(() => {
  const userStr = localStorage.getItem('user')

  return userStr ? JSON.parse(userStr) : null
})

// Validación de seguridad - solo rol_id === 1 puede acceder
const canAccessAportes = computed(() => {
  const user = currentUser.value
  const roleId = user?.role?.id

  return user && roleId === 1
})

// Estado del componente con Scroll Infinito
const aportes = ref([]) // Grupos por día para el template
const rawAportesList = ref([]) // Lista plana acumulada para Scroll Infinito
const resumen = ref({
  total_hoy: 0,
  total_mes: 0,
  total_general: 0,
})

const currentPage = ref(1)
const itemsPerPage = 25
const loading = ref(false)
const loadingMore = ref(false)
const hasMore = ref(false)
const totalAportes = ref(0)
const infiniteScrollSentinel = ref(null)
let scrollObserver = null
let searchDebounceTimeout = null

const showCreateDialog = ref(false)
const showEditDialog = ref(false)
const editingAporte = ref(null)

// Estado para el diálogo de eliminación
const showDeleteDialog = ref(false)
const aporteToDelete = ref(null)
const isDeleting = ref(false)

const getPartnerInitials = name => {
  if (!name) return 'S'
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()

  return parts[0].slice(0, 2).toUpperCase()
}

// Búsqueda y filtros
const searchQuery = ref('')
const selectedFilter = ref('all') // 'all', 'today', 'month'

const resetFilters = () => {
  searchQuery.value = ''
  selectedFilter.value = 'all'
  loadAportes(true)
}

// Limpiar nombre de cuenta
const cleanAccountName = name => {
  if (!name) return 'N/A'

  return name
    .replace(/\(EFECTIVO\)/gi, '')
    .replace(/\(TRANSFERENCIA\)/gi, '')
    .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
    .trim()
}

// Agrupar aportes acumulados por fecha
const groupAportesByDate = items => {
  if (!items || !items.length) return []
  const groups = {}

  items.forEach(aporte => {
    const rawDate = aporte.fecha_aporte || 'Sin fecha'
    const dateKey = rawDate !== 'Sin fecha' ? rawDate.split('T')[0] : 'Sin fecha'

    if (!groups[dateKey]) {
      let displayDate = 'Sin fecha'
      if (rawDate !== 'Sin fecha') {
        const todayStr = new Date().toISOString().split('T')[0]
        const yesterdayObj = new Date()
        yesterdayObj.setDate(yesterdayObj.getDate() - 1)
        const yesterdayStr = yesterdayObj.toISOString().split('T')[0]

        if (dateKey === todayStr) {
          displayDate = 'Hoy'
        } else if (dateKey === yesterdayStr) {
          displayDate = 'Ayer'
        } else {
          try {
            displayDate = new Intl.DateTimeFormat('es-EC', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            }).format(new Date(rawDate))
            displayDate = displayDate.charAt(0).toUpperCase() + displayDate.slice(1)
          } catch (e) {
            displayDate = dateKey
          }
        }
      }

      groups[dateKey] = {
        fecha: dateKey,
        label: displayDate,
        total_dia: 0,
        aportes: [],
      }
    }

    groups[dateKey].total_dia += parseFloat(aporte.monto || 0)
    groups[dateKey].aportes.push(aporte)
  })

  return Object.values(groups).sort((a, b) => {
    if (a.fecha === 'Sin fecha') return 1
    if (b.fecha === 'Sin fecha') return -1
    return b.fecha.localeCompare(a.fecha)
  })
}

// Cargar Aportes con soporte para Scroll Infinito
const loadAportes = async (reset = true) => {
  if (reset) {
    currentPage.value = 1
    loading.value = true
  } else {
    loadingMore.value = true
  }

  try {
    const params = {
      page: currentPage.value,
      per_page: itemsPerPage,
    }

    if (searchQuery.value && searchQuery.value.trim() !== '') {
      params.search = searchQuery.value.trim()
    }
    if (selectedFilter.value && selectedFilter.value !== 'all') {
      params.filter = selectedFilter.value
    }

    const response = await $api('aportes', { params })

    if (response.resumen) {
      resumen.value = response.resumen
    }

    if (response.pagination) {
      totalAportes.value = response.pagination.total ?? 0
      hasMore.value = Boolean(response.pagination.has_more)
    }

    let newItems = []
    if (response.items && Array.isArray(response.items)) {
      newItems = response.items
    } else if (response.data && Array.isArray(response.data)) {
      response.data.forEach(dia => {
        if (dia.aportes && Array.isArray(dia.aportes)) {
          newItems.push(...dia.aportes)
        }
      })
    }

    if (reset) {
      rawAportesList.value = newItems
    } else {
      const existingIds = new Set(rawAportesList.value.map(a => a.id))
      const uniqueNew = newItems.filter(a => !existingIds.has(a.id))
      rawAportesList.value = [...rawAportesList.value, ...uniqueNew]
    }

    aportes.value = groupAportesByDate(rawAportesList.value)
    nextTick(() => setupIntersectionObserver())
  } catch (error) {
    console.error('Error al cargar aportes:', error)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

const loadMoreAportes = async () => {
  if (loading.value || loadingMore.value || !hasMore.value) return
  currentPage.value++
  await loadAportes(false)
}

// Configuración de IntersectionObserver para Scroll Infinito
const setupIntersectionObserver = () => {
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }
  if (typeof IntersectionObserver === 'undefined') return

  scrollObserver = new IntersectionObserver(
    entries => {
      const entry = entries[0]
      if (entry && entry.isIntersecting) {
        if (!loading.value && !loadingMore.value && hasMore.value) {
          loadMoreAportes()
        }
      }
    },
    {
      root: null,
      rootMargin: '300px',
      threshold: 0.05,
    }
  )

  if (infiniteScrollSentinel.value) {
    scrollObserver.observe(infiniteScrollSentinel.value)
  }
}

// Fallback por evento de scroll en ventana
const handleWindowScroll = () => {
  if (loading.value || loadingMore.value || !hasMore.value) return
  const scrollY = window.scrollY || document.documentElement.scrollTop
  const windowHeight = window.innerHeight
  const docHeight = document.documentElement.scrollHeight
  if (scrollY + windowHeight >= docHeight - 350) {
    loadMoreAportes()
  }
}

watch(selectedFilter, () => {
  loadAportes(true)
})

watch(searchQuery, () => {
  if (searchDebounceTimeout) clearTimeout(searchDebounceTimeout)
  searchDebounceTimeout = setTimeout(() => {
    loadAportes(true)
  }, 350)
})

const isNoteDialogVisible = ref(false)
const selectedAporteForNote = ref(null)
const isReceiptsDialogVisible = ref(false)
const selectedAporteForReceipts = ref(null)

const openCreateDialog = () => {
  showCreateDialog.value = true
}

const openEditDialog = aporte => {
  editingAporte.value = aporte
  showEditDialog.value = true
}

const openNoteDialog = aporte => openAporteNoteDialog(aporte)

const openAporteNoteDialog = aporte => {
  selectedAporteForNote.value = {
    ...aporte,
    id: aporte.id,
    type: 'income',
    amount: aporte.monto,
    entry_date: aporte.fecha_aporte,
    description: `Aporte de Capital: ${aporte.partner_nombre}${aporte.descripcion ? ' — ' + aporte.descripcion : ''}`,
    payment_method: aporte.metodo_pago,
    account: { name: aporte.cuenta },
    invoice_number: `APORTE-${String(aporte.id).padStart(5, '0')}`,
    metadata: {
      document_number: `APORTE-${String(aporte.id).padStart(5, '0')}`,
      partner_name: aporte.partner_nombre,
      user_name: aporte.user_nombre,
      metodo: aporte.metodo_pago,
    },
    resolved_attachments: aporte.attachments || [],
  }
  isNoteDialogVisible.value = true
}

const openAttachDialog = aporte => {
  selectedAporteForReceipts.value = aporte
  isReceiptsDialogVisible.value = true
}

const closeCreateDialog = () => {
  showCreateDialog.value = false
}

const closeEditDialog = () => {
  showEditDialog.value = false
  editingAporte.value = null
}

const onAporteCreated = () => {
  loadAportes()
  closeCreateDialog()
}

const onAporteUpdated = () => {
  loadAportes()
  closeEditDialog()
}

const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

const openDeleteDialog = aporte => {
  aporteToDelete.value = aporte
  showDeleteDialog.value = true
}

const closeDeleteDialog = () => {
  showDeleteDialog.value = false
  aporteToDelete.value = null
}

const confirmDeleteAporte = async () => {
  if (!aporteToDelete.value || isDeleting.value) return

  isDeleting.value = true
  loader.start()

  try {
    await $api(`aportes/${aporteToDelete.value.id}`, {
      method: 'DELETE',
    })

    showNotification('Aporte eliminado exitosamente', 'success')
    // Eliminación reactiva sin reiniciar el scroll
    const deletedId = aporteToDelete.value.id
    rawAportesList.value = rawAportesList.value.filter(a => a.id !== deletedId)
    aportes.value = groupAportesByDate(rawAportesList.value)
    if (totalAportes.value > 0) totalAportes.value--
    closeDeleteDialog()
  } catch (error) {
    console.error('Error al eliminar aporte:', error)
    showNotification('Error al eliminar aporte', 'error')
  } finally {
    isDeleting.value = false
    loader.stop()
  }
}

const deleteAporte = aporte => {
  openDeleteDialog(aporte)
}

// Aportes listos para renderizar
const filteredAportes = computed(() => {
  return aportes.value
})

const totalAportesCount = computed(() => {
  if (totalAportes.value) return totalAportes.value
  return rawAportesList.value.length
})

// Ciclo de vida
onMounted(() => {
  if (canAccessAportes.value) {
    loadAportes(true)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', handleWindowScroll, { passive: true })
  }
})

onUnmounted(() => {
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('scroll', handleWindowScroll)
  }
})
</script>

<template>
  <!-- Estado sin permisos -->
  <div v-if="!canAccessAportes" class="d-flex justify-center align-center" style="min-height: 400px">
    <VCard class="pa-8 text-center rounded-xl elevation-4" max-width="460">
      <VAvatar color="error" variant="tonal" size="72" class="mb-4">
        <VIcon size="38" icon="ri-lock-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold mb-2 text-high-emphasis">
        Acceso Restringido
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-6">
        No tienes permisos suficientes para acceder a la gestión de
        aportes.
      </p>
      <VBtn color="primary" size="large" variant="elevated" prepend-icon="ri-dashboard-line"
        class="font-weight-semibold" @click="router.push('/dashboard')">
        Volver al Dashboard
      </VBtn>
    </VCard>
  </div>

  <div v-else class="pa-4 pa-sm-6 aportes-page">
    <!-- Encabezado Principal (Sin fondo de tarjeta) -->
    <div class="d-flex align-center justify-space-between flex-wrap mb-4 mb-md-6 gap-3 gap-md-4">
      <div class="d-flex align-center gap-3">
        <VAvatar color="primary" variant="tonal" rounded="lg" size="42" size-sm="44">
          <VIcon icon="ri-group-line" size="24" />
        </VAvatar>
        <div>
          <div class="d-flex align-center gap-2">
            <h1
              class="text-h5 text-sm-h4 font-weight-bold text-high-emphasis mb-0 operations-page-title d-flex align-center">
              Aportes de Capital
            </h1>
            <div class="status-pill-clean status-transfer">
              <span class="status-dot" />
              <span>{{ totalAportesCount }} {{ totalAportesCount === 1 ? 'registro' : 'registros' }}</span>
            </div>
          </div>
          <p class="text-medium-emphasis mb-0 d-none d-sm-block">
            Gestión de aportes de socios y control de capital acumulado
          </p>
        </div>
      </div>

      <!-- Botones de Acción -->
      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn color="primary" variant="elevated" size="default" prepend-icon="ri-add-circle-line"
          class="font-weight-bold elevation-1" @click="openCreateDialog">
          Nuevo Aporte
        </VBtn>
        <VBtn title="Actualizar datos" variant="outlined" color="secondary" prepend-icon="ri-refresh-line"
          size="default" class="font-weight-medium" :loading="loading" @click="loadAportes(true)">
          Actualizar
        </VBtn>
      </div>
    </div>

    <!-- Tarjetas de Resumen KPI con colores tonales -->
    <VRow class="mb-5 d-none d-sm-flex">
      <!-- Aportes Hoy -->
      <VCol cols="12" sm="6" md="4">
        <VCard class="pa-4 rounded-xl tonal-card bg-primary-tonal border-primary operations-kpi-card" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-primary text-uppercase tracking-wider">
                Aportes Hoy
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(resumen.total_hoy) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Total acumulado jornada de hoy
              </span>
            </div>
            <VAvatar color="primary" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-calendar-check-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>

      <!-- Aportes del Mes -->
      <VCol cols="12" sm="6" md="4">
        <VCard class="pa-4 rounded-xl tonal-card bg-success-tonal border-success operations-kpi-card" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-success text-uppercase tracking-wider">
                Aportes del Mes
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(resumen.total_mes) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Total acumulado mes en curso
              </span>
            </div>
            <VAvatar color="success" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-calendar-event-fill" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>

      <!-- Total General -->
      <VCol cols="12" sm="12" md="4">
        <VCard class="pa-4 rounded-xl tonal-card bg-info-tonal border-info operations-kpi-card" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-info text-uppercase tracking-wider">
                Total General
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(resumen.total_general) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Suma histórica total de aportes
              </span>
            </div>
            <VAvatar color="info" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-money-dollar-box-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Barra de Búsqueda y Filtros Rápidos -->
    <VCard class="pa-4 mb-6 rounded-xl border-light elevation-1">
      <div class="d-flex align-center justify-space-between mb-3">
        <div class="d-flex align-center gap-2 text-subtitle-2 font-weight-bold text-high-emphasis">
          <VIcon icon="ri-filter-3-line" size="18" color="primary" />
          <span>Filtros de Búsqueda</span>
        </div>

        <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line" class="font-weight-semibold"
          @click="resetFilters">
          Limpiar Filtros
        </VBtn>
      </div>

      <VRow align="center" justify="space-between">
        <VCol cols="12" md="6">
          <VTextField v-model="searchQuery" prepend-inner-icon="ri-search-2-line"
            placeholder="Buscar por socio, descripción o cuenta..." hide-details clearable variant="outlined"
            density="comfortable" color="primary" :loading="loading" />
        </VCol>

        <VCol cols="12" md="6" class="d-flex justify-end align-center">
          <div class="finance-filter-container d-flex align-center justify-end gap-2">
            <span class="text-body-2 font-weight-medium text-medium-emphasis finance-filter-label">Filtrar:</span>
            <div class="finance-filter-btn-group">
              <VBtn size="small" :variant="selectedFilter === 'all' ? 'elevated' : 'tonal'"
                prepend-icon="ri-apps-2-line" :color="selectedFilter === 'all' ? 'primary' : 'secondary'"
                class="font-weight-semibold" @click="selectedFilter = 'all'">
                Todos
              </VBtn>
              <VBtn size="small" :variant="selectedFilter === 'today' ? 'elevated' : 'tonal'"
                :color="selectedFilter === 'today' ? 'primary' : 'secondary'" class="font-weight-semibold"
                prepend-icon="ri-calendar-todo-line" @click="selectedFilter = 'today'">
                Hoy
              </VBtn>
              <VBtn size="small" :variant="selectedFilter === 'month' ? 'elevated' : 'tonal'"
                :color="selectedFilter === 'month' ? 'primary' : 'secondary'" class="font-weight-semibold"
                prepend-icon="ri-calendar-2-line" @click="selectedFilter = 'month'">
                Este Mes
              </VBtn>
            </div>
          </div>
        </VCol>
      </VRow>
    </VCard>

    <!-- Sin registros iniciales (Base de datos vacía) -->
    <VCard v-if="!loading && !aportes.length" class="text-center pa-12 rounded-xl border-light elevation-1">
      <VAvatar color="primary" variant="tonal" size="80" class="mb-4">
        <VIcon icon="ri-inbox-line" size="42" color="primary" />
      </VAvatar>
      <h3 class="text-h6 font-weight-bold text-high-emphasis">
        No hay aportes registrados
      </h3>
      <p class="text-body-2 text-medium-emphasis max-w-md mx-auto mt-1 mb-6">
        Comienza registrando tu primer aporte de capital.
      </p>
      <VBtn color="primary" variant="elevated" prepend-icon="ri-add-line" class="font-weight-semibold"
        @click="openCreateDialog">
        Registrar Primer Aporte
      </VBtn>
    </VCard>

    <!-- Contenedor v-else para registros existentes (Móvil + Desktop) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-4 mb-4 mobile-card-list-container">
        <div v-if="loading" class="d-flex flex-column gap-3">
          <div v-for="n in 3" :key="n" class="pa-4 rounded-xl border bg-surface">
            <div class="shimmer-line w-50 mb-2" />
            <div class="shimmer-line w-75 mb-3" />
            <div class="shimmer-line w-40" />
          </div>
        </div>
        <div v-else-if="!filteredAportes.length" class="text-center pa-8 rounded-xl border bg-surface">
          <VAvatar size="56" color="primary" variant="tonal" class="mb-3">
            <VIcon size="28" icon="ri-inbox-line" />
          </VAvatar>
          <p class="text-body-1 font-weight-bold mb-1">
            Sin resultados para la búsqueda
          </p>
          <p class="text-caption text-medium-emphasis mb-0">
            Prueba cambiando el término de búsqueda o limpia el filtro.
          </p>
        </div>
        <template v-for="dia in filteredAportes" v-else :key="`mob-aporte-dia-${dia.fecha}`">
          <!-- Cabecera de Día Móvil -->
          <div class="pa-3 rounded-xl bg-slate-50 border d-flex flex-column gap-1.5">
            <div class="d-flex align-center justify-space-between flex-wrap gap-2">
              <div class="d-flex align-center gap-2">
                <VIcon icon="ri-calendar-event-line" size="18" color="primary" />
                <span class="text-body-2 font-weight-bold text-high-emphasis">
                  {{ dia.label }}
                </span>
              </div>
              <div class="status-pill-clean status-transfer">
                <span class="status-dot" />
                <span>{{ dia.aportes.length }} {{ dia.aportes.length === 1 ? 'aporte' : 'aportes' }}</span>
              </div>
            </div>
            <div class="d-flex align-center justify-space-between pt-1 border-t text-caption font-weight-bold">
              <span class="text-medium-emphasis text-uppercase">Total jornada:</span>
              <span class="text-success font-weight-black">
                +{{formatCurrency(dia.total_dia || dia.aportes.reduce((acc, a) => acc + parseFloat(a.monto || 0), 0))
                }}
              </span>
            </div>
          </div>

          <!-- Tarjetas de Aportes del Día -->
          <div v-for="aporte in dia.aportes" :key="`mob-aporte-${aporte.id}`" class="mobile-aporte-card">
            <!-- Fila Superior: Socio y Hora -->
            <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
              <div class="d-flex align-center gap-2">
                <VAvatar size="28" color="success" variant="tonal" rounded="circle" class="font-weight-bold">
                  <span style="font-size: 0.7rem;">{{ getPartnerInitials(aporte.partner_nombre) }}</span>
                </VAvatar>
                <span class="text-caption font-weight-bold text-slate-900">
                  {{ aporte.partner_nombre }}
                </span>
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                {{ aporte.hora || '' }}
              </span>
            </div>

            <!-- Descripción y Cuenta -->
            <div class="mb-2">
              <div class="text-body-2 font-weight-bold text-slate-900">
                {{ aporte.descripcion || 'Aporte de Capital' }}
              </div>
              <div class="d-flex align-center gap-1.5 flex-wrap mt-1 text-caption">
                <VIcon :icon="aporte.metodo_pago === 'EFECTIVO' ? 'ri-money-dollar-circle-line' : 'ri-bank-line'"
                  size="14" :color="aporte.metodo_pago === 'EFECTIVO' ? 'success' : 'primary'" />
                <span class="font-weight-medium text-slate-700">
                  {{ cleanAccountName(aporte.cuenta) }}
                </span>
                <span class="text-medium-emphasis">·</span>
                <span class="text-capitalize text-medium-emphasis font-weight-medium">
                  {{ (aporte.metodo_pago || '').toLowerCase() }}
                </span>
              </div>
            </div>

            <!-- Fila Inferior: Monto y Acciones -->
            <div class="d-flex align-center justify-space-between pt-2 border-t flex-wrap gap-2">
              <div>
                <span class="text-caption text-medium-emphasis d-block" style="font-size: 0.68rem;">MONTO
                  APORTADO</span>
                <span class="text-h6 font-weight-black text-success">
                  +{{ formatCurrency(aporte.monto) }}
                </span>
              </div>

              <div class="d-flex align-center gap-1 ms-auto listing-item-actions">
                <VBtn size="small" variant="tonal" color="primary" icon="ri-eye-line" class="rounded-lg"
                  title="Ver Nota" @click="openAporteNoteDialog(aporte)" />
                <VBtn size="small" variant="tonal" color="secondary" icon="ri-attachment-line" class="rounded-lg"
                  title="Adjuntos" @click="openAttachDialog(aporte)" />
                <VBtn size="small" variant="tonal" color="warning" icon="ri-pencil-line" class="rounded-lg"
                  title="Editar" @click="openEditDialog(aporte)" />
                <VBtn size="small" variant="tonal" color="error" icon="ri-delete-bin-line" class="rounded-lg"
                  title="Eliminar" @click="deleteAporte(aporte)" />
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- Lista de Aportes Separada por Día — Desktop (d-none d-md-block) -->
      <div class="d-none d-md-flex flex-column gap-4">
        <!-- Cargando (Skeleton) -->
        <VCard v-if="loading" class="rounded-xl border elevation-0 overflow-hidden bg-surface">
          <VTable class="aportes-day-table">
            <thead>
              <tr class="bg-grey-lighten-5">
                <th class="text-left py-3 px-4" style="width: 24%;">SOCIO</th>
                <th class="text-left py-3 px-4" style="width: 26%;">DESCRIPCIÓN</th>
                <th class="text-left py-3 px-4" style="width: 16%;">CUENTA DE INGRESO</th>
                <th class="text-left py-3 px-4" style="width: 13%;">REGISTRADO POR</th>
                <th class="text-right py-3 px-4" style="width: 11%;">MONTO</th>
                <th class="text-center py-3 px-4" style="width: 10%;">ACCIONES</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="n in 5" :key="'skel-ap-' + n" class="skeleton-row align-middle">
                <td class="py-3.5 px-4">
                  <div class="d-flex align-center gap-3">
                    <div class="shimmer-circle flex-shrink-0" style="width: 36px; height: 36px; border-radius: 50%;" />
                    <div class="flex-grow-1">
                      <div class="shimmer-line w-75 mb-1.5" />
                      <div class="shimmer-line w-45" />
                    </div>
                  </div>
                </td>
                <td class="py-3.5 px-4">
                  <div class="shimmer-line w-85 mb-1.5" />
                  <div class="shimmer-line w-50" />
                </td>
                <td class="py-3.5 px-4">
                  <div class="d-flex align-center gap-2">
                    <div class="shimmer-circle flex-shrink-0" style="width: 30px; height: 30px; border-radius: 50%;" />
                    <div class="shimmer-line w-60" />
                  </div>
                </td>
                <td class="py-3.5 px-4">
                  <div class="shimmer-line w-70 mb-1.5" />
                  <div class="shimmer-line w-40" />
                </td>
                <td class="py-3.5 px-4">
                  <div class="shimmer-line w-60 ms-auto" />
                </td>
                <td class="py-3.5 px-4 text-center">
                  <div class="d-flex justify-center gap-1.5">
                    <div class="shimmer-button rounded" />
                    <div class="shimmer-button rounded" />
                  </div>
                </td>
              </tr>
            </tbody>
          </VTable>
        </VCard>

        <!-- Sin resultados filtrados -->
        <VCard v-else-if="!filteredAportes.length" class="rounded-xl border elevation-0 pa-12 text-center bg-surface">
          <VAvatar color="primary" variant="tonal" size="64" class="mb-3">
            <VIcon icon="ri-inbox-line" size="32" color="primary" />
          </VAvatar>
          <div class="text-h6 font-weight-bold text-high-emphasis">
            Sin resultados para la búsqueda
          </div>
          <div class="text-body-2 text-medium-emphasis mt-1">
            Prueba cambiando el término de búsqueda o limpia el filtro aplicado.
          </div>
        </VCard>

        <!-- Tarjetas Independientes por Día (espaciadas y sobrias) -->
        <template v-else>
          <VCard v-for="dia in filteredAportes" :key="dia.fecha"
            class="aportes-day-card rounded-xl border elevation-0 bg-surface overflow-hidden">
            <!-- Cabecera del Día -->
            <div class="aportes-day-header d-flex align-center justify-space-between flex-wrap gap-3 px-5 py-3 border-b">
              <div class="d-flex align-center gap-3">
                <VAvatar color="primary" variant="tonal" size="36" rounded="circle" class="flex-shrink-0">
                  <VIcon icon="ri-calendar-event-line" size="18" color="primary" />
                </VAvatar>
                <div class="d-flex align-center gap-2.5 flex-wrap">
                  <span class="text-subtitle-1 font-weight-bold text-high-emphasis">
                    {{ dia.label }}
                  </span>
                  <div class="status-pill-clean status-transfer">
                    <span class="status-dot" />
                    <span>{{ dia.aportes.length }} {{ dia.aportes.length === 1 ? 'aporte' : 'aportes' }}</span>
                  </div>
                </div>
              </div>

              <div class="d-flex align-center gap-2.5">
                <span class="text-caption text-medium-emphasis text-uppercase font-weight-bold"
                  style="letter-spacing: 0.04em;">
                  Total del Día:
                </span>
                <div class="status-pill-clean status-paid font-mono">
                  <span class="status-dot" />
                  <span>+{{ formatCurrency(dia.total_dia || dia.aportes.reduce((acc, a) => acc + parseFloat(a.monto || 0), 0)) }}</span>
                </div>
              </div>
            </div>

            <!-- Tabla de Aportes del Día -->
            <VTable hover class="aportes-day-table">
              <thead>
                <tr class="aportes-thead-row">
                  <th class="text-left py-2.5 px-4" style="width: 24%;">
                    SOCIO
                  </th>
                  <th class="text-left py-2.5 px-4" style="width: 26%;">
                    DESCRIPCIÓN
                  </th>
                  <th class="text-left py-2.5 px-4" style="width: 16%;">
                    CUENTA DE INGRESO
                  </th>
                  <th class="text-left py-2.5 px-4" style="width: 13%;">
                    REGISTRADO POR
                  </th>
                  <th class="text-right py-2.5 pe-6 ps-4" style="width: 11%;">
                    MONTO
                  </th>
                  <th class="text-center py-2.5 px-4" style="width: 10%;">
                    ACCIONES
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="aporte in dia.aportes" :key="aporte.id" class="aporte-row">
                  <!-- Socio -->
                  <td class="py-3.5 px-4">
                    <div class="d-flex align-center gap-3 min-w-0">
                      <VAvatar size="36" color="success" variant="tonal" rounded="circle"
                        class="flex-shrink-0 font-weight-bold elevation-0">
                        <span style="font-size: 0.78rem;">{{ getPartnerInitials(aporte.partner_nombre) }}</span>
                      </VAvatar>
                      <div class="min-w-0">
                        <div class="text-body-2 font-weight-bold text-high-emphasis text-truncate"
                          :title="aporte.partner_nombre">
                          {{ aporte.partner_nombre }}
                        </div>
                        <div class="text-caption text-medium-emphasis" style="font-size: 0.72rem;">
                          Socio inversionista
                        </div>
                      </div>
                    </div>
                  </td>

                  <!-- Descripción -->
                  <td class="py-3.5 px-4">
                    <div class="text-body-2 font-weight-medium text-high-emphasis aportes-desc-clamp"
                      :title="aporte.descripcion || 'Aporte de Capital'">
                      {{ aporte.descripcion || 'Aporte de Capital' }}
                    </div>
                  </td>

                  <!-- Cuenta & Método -->
                  <td class="py-3.5 px-4">
                    <div class="d-flex align-center gap-2.5 min-w-0">
                      <VAvatar size="32" :color="aporte.metodo_pago === 'EFECTIVO' ? 'success' : 'primary'"
                        variant="tonal" rounded="circle" class="flex-shrink-0">
                        <VIcon :icon="aporte.metodo_pago === 'EFECTIVO' ? 'ri-money-dollar-circle-line' : 'ri-bank-line'"
                          size="16" />
                      </VAvatar>
                      <div class="min-w-0">
                        <div class="text-body-2 font-weight-semibold text-high-emphasis text-truncate">
                          {{ cleanAccountName(aporte.cuenta) }}
                        </div>
                        <div class="text-caption text-medium-emphasis text-capitalize" style="font-size: 0.72rem;">
                          {{ (aporte.metodo_pago || '').toLowerCase() }}
                        </div>
                      </div>
                    </div>
                  </td>

                  <!-- Registrado por -->
                  <td class="py-3.5 px-4">
                    <div class="d-flex align-center gap-2 min-w-0">
                      <VAvatar size="28" color="secondary" variant="tonal" rounded="circle" class="flex-shrink-0">
                        <VIcon icon="ri-user-line" size="14" />
                      </VAvatar>
                      <div class="min-w-0">
                        <div class="text-body-2 font-weight-medium text-high-emphasis text-truncate">
                          {{ aporte.user_nombre || 'Super-Admin' }}
                        </div>
                        <div class="text-caption text-medium-emphasis d-flex align-center gap-1"
                          style="font-size: 0.72rem;">
                          <VIcon icon="ri-time-line" size="11" />
                          <span>{{ aporte.hora || '—' }}</span>
                        </div>
                      </div>
                    </div>
                  </td>

                  <!-- Monto -->
                  <td class="py-3.5 pe-6 ps-4 text-right" style="white-space: nowrap;">
                    <span class="font-mono text-body-1 font-weight-black text-success">
                      +{{ formatCurrency(aporte.monto) }}
                    </span>
                  </td>

                  <!-- Acciones -->
                  <td class="py-3.5 px-4 text-center" style="white-space: nowrap;">
                    <div class="d-flex align-center justify-center gap-1.5">
                      <VBtn icon="ri-eye-line" variant="tonal" color="info" size="small"
                        title="Ver Nota y Comprobantes" @click="openAporteNoteDialog(aporte)" />

                      <VBtn size="small" color="warning" variant="tonal" icon="ri-pencil-line"
                        title="Editar Aporte" @click="openEditDialog(aporte)" />

                      <VMenu location="bottom end" transition="slide-y-transition">
                        <template #activator="{ props: menuProps }">
                          <VBtn v-bind="menuProps" size="small" variant="tonal" color="secondary" icon="ri-more-2-line"
                            title="Más opciones" />
                        </template>

                        <VList density="compact" elevation="6" class="py-1 rounded-lg border" min-width="210">
                          <VListItem @click="openAttachDialog(aporte)">
                            <template #prepend>
                              <VIcon icon="ri-attachment-2" color="secondary" size="18" class="me-2" />
                            </template>
                            <VListItemTitle class="font-weight-medium text-body-2">
                              Adjuntar Comprobante
                            </VListItemTitle>
                          </VListItem>

                          <VDivider class="my-1" />

                          <VListItem class="text-error" @click="deleteAporte(aporte)">
                            <template #prepend>
                              <VIcon icon="ri-delete-bin-line" color="error" size="18" class="me-2" />
                            </template>
                            <VListItemTitle class="font-weight-medium text-body-2 text-error">
                              Eliminar Aporte
                            </VListItemTitle>
                          </VListItem>
                        </VList>
                      </VMenu>
                    </div>
                  </td>
                </tr>
              </tbody>
            </VTable>
          </VCard>

          <!-- Indicador de carga en Scroll Infinito Desktop -->
          <div v-if="loadingMore" class="d-flex align-center justify-center gap-2 py-3 text-caption text-primary font-weight-semibold">
            <VProgressCircular indeterminate size="20" width="2" color="primary" />
            <span>Cargando más aportes...</span>
          </div>

          <!-- Fin del listado alcanzado Desktop -->
          <div v-else-if="!hasMore && rawAportesList.length > 0"
            class="py-3 px-4 rounded-xl border text-center text-caption text-medium-emphasis bg-surface">
            Has llegado al final de los aportes registrados ({{ totalAportesCount }} aportes)
          </div>
        </template>
      </div>

      <!-- Centinela de Scroll Infinito Desktop y Móvil -->
      <div ref="infiniteScrollSentinel" class="py-4 text-center">
        <!-- Spinner móvil -->
        <div v-if="loadingMore" class="d-md-none d-flex align-center justify-center gap-2 py-3 text-caption text-primary font-weight-semibold">
          <VProgressCircular indeterminate size="20" width="2" color="primary" />
          <span>Cargando más aportes...</span>
        </div>
        <div v-else-if="!hasMore && rawAportesList.length > 0" class="d-md-none text-caption text-medium-emphasis py-2">
          Has llegado al final de los aportes ({{ totalAportesCount }} aportes)
        </div>
      </div>
    </div>
  </div>

  <!-- Diálogo de Crear Aportes -->
  <AporteCreateDialog v-model="showCreateDialog" @created="onAporteCreated" />

  <!-- Diálogo de Editar Aportes -->
  <AporteEditDialog v-model="showEditDialog" :aporte="editingAporte" @updated="onAporteUpdated" />

  <!-- Diálogo de Nota de Aporte y Comprobantes (VDialog) -->
  <MovementReceiptNoteDialog v-if="selectedAporteForNote" v-model="isNoteDialogVisible"
    :movement="selectedAporteForNote" @updated="loadAportes" />

  <!-- Diálogo de Gestión de Comprobantes Adjuntos (VDialog) -->
  <AttachReceiptsDialog v-if="selectedAporteForReceipts" :is-dialog-visible="isReceiptsDialogVisible"
    attachable-type="partner_capital" :attachable-id="selectedAporteForReceipts.id"
    :title="`Comprobantes de Aporte — ${selectedAporteForReceipts.partner_nombre}`"
    :identifier="`APORTE-${String(selectedAporteForReceipts.id).padStart(5, '0')}`"
    :party-name="selectedAporteForReceipts.partner_nombre"
    @update:is-dialog-visible="val => { isReceiptsDialogVisible = val; if (!val) selectedAporteForReceipts = null; }"
    @updated="loadAportes" />

  <!-- Diálogo Confirmar Eliminación Estándar del Sistema (VDialog) -->
  <VDialog v-model="showDeleteDialog" scrollable max-width="500" persistent transition="dialog-bottom-transition">
    <VCard class="custom-dialog-card elevation-12">
      <!-- Header Banner Primary (Color del sistema) -->
      <div class="custom-dialog-header-primary bg-primary text-white">
        <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
          :disabled="isDeleting" @click="closeDeleteDialog" />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-delete-bin-line" />
        </div>
        <h3 class="custom-dialog-title">
          Eliminar Aporte
        </h3>
        <p class="custom-dialog-subtitle">
          Esta acción revertirá el saldo y no se puede deshacer
        </p>
      </div>

      <VCardText v-if="aporteToDelete" class="pa-6">
        <div class="text-center">
          <!-- Aporte Avatar -->
          <VAvatar size="72" color="primary" variant="tonal" class="mb-3">
            <VIcon icon="ri-hand-coin-line" size="36" />
          </VAvatar>

          <!-- Aporte Info Summary -->
          <div class="mb-2">
            <h4 class="text-h6 font-weight-bold mb-1 text-high-emphasis">
              ¿Eliminar este aporte de capital?
            </h4>
            <p class="text-caption text-medium-emphasis mb-3">
              Socio: <strong class="text-high-emphasis font-weight-bold">{{ aporteToDelete.partner_nombre }}</strong>
            </p>

            <!-- Detalles en Card Plana -->
            <div class="pa-3 rounded-xl border d-flex flex-column gap-2 text-start info-card-flat">
              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Socio Inversionista:</span>
                <span class="text-caption font-weight-bold text-slate-900">
                  {{ aporteToDelete.partner_nombre }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Cuenta Receptora:</span>
                <span class="text-caption font-weight-bold text-primary">
                  {{ cleanAccountName(aporteToDelete.cuenta) }}
                </span>
              </div>

              <div v-if="aporteToDelete.metodo_pago" class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Método de Pago:</span>
                <span class="text-caption text-medium-emphasis text-uppercase font-weight-medium">
                  {{ aporteToDelete.metodo_pago }}
                </span>
              </div>

              <div v-if="aporteToDelete.descripcion" class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Descripción:</span>
                <span class="text-caption text-high-emphasis text-truncate" style="max-width: 220px;">
                  {{ aporteToDelete.descripcion }}
                </span>
              </div>

              <div class="d-flex justify-space-between align-center">
                <span class="text-caption text-medium-emphasis">Monto Aportado:</span>
                <span class="text-caption font-weight-bold text-success font-mono">
                  +{{ formatCurrency(aporteToDelete.monto) }}
                </span>
              </div>
            </div>

            <div
              class="mt-4 d-flex align-center justify-center gap-1 text-error text-caption font-weight-medium text-center">
              <VIcon icon="ri-error-warning-line" size="16" />
              <span>Esta acción revertirá los fondos de la cuenta asociada y no se puede deshacer.</span>
            </div>
          </div>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;">
        <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium" height="40" :disabled="isDeleting" @click="closeDeleteDialog">
          Cancelar
        </VBtn>
        <VBtn color="error" variant="elevated" prepend-icon="ri-delete-bin-line"
          class="rounded-lg px-6 font-weight-bold elevation-2" height="40" :loading="isDeleting" :disabled="isDeleting"
          @click="confirmDeleteAporte">
          Confirmar Eliminación
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<route lang="yaml">
meta:
  navActiveLink: 'aportes'
</route>

<style scoped>
.aportes-day-card {
  transition: box-shadow 0.2s ease;
}

.aportes-day-header {
  background-color: rgba(var(--v-theme-on-surface), 0.02);
}

.aportes-day-table :deep(table) {
  table-layout: fixed;
  width: 100%;
}

.aportes-thead-row th {
  font-size: 0.72rem !important;
  font-weight: 700 !important;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.62) !important;
  background-color: rgba(var(--v-theme-on-surface), 0.015);
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.aporte-row td {
  vertical-align: middle;
}

.aportes-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.4;
}
</style>
