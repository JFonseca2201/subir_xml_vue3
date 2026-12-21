import { defineStore } from 'pinia'

export const useLoaderStore = defineStore('loader', {
  state: () => ({
    activeCount: 0,
  }),
  getters: {
    loading: state => state.activeCount > 0,
  },
  actions: {
    start() {
      this.activeCount += 1
    },
    stop() {
      this.activeCount = Math.max(0, this.activeCount - 1)
    },
    forceStop() {
      this.activeCount = 0
    },
  },
})
