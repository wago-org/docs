<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useData } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import VersionSwitcher from './VersionSwitcher.vue'
import VersionBanner from './components/VersionBanner.vue'
import SiteSwitcher from './SiteSwitcher.vue'
import ThemeToggle from './ThemeToggle.vue'
import wordmark from './wordmark.svg?raw'

const { Layout } = DefaultTheme
const { isDark } = useData()
let systemPreference: MediaQueryList | undefined

function updateThemeColor(dark: boolean) {
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#0b0a10' : '#fbfbfd')
}

function followSystem(event: MediaQueryListEvent) {
  isDark.value = event.matches
  try {
    localStorage.setItem('wagoDocsSystemTheme', event.matches ? 'dark' : 'light')
    localStorage.removeItem('vitepress-theme-appearance')
  } catch {
    // The live system preference still applies when storage is unavailable.
  }
}

onMounted(() => {
  systemPreference = window.matchMedia('(prefers-color-scheme: dark)')
  systemPreference.addEventListener('change', followSystem)
  updateThemeColor(isDark.value)
})

onBeforeUnmount(() => systemPreference?.removeEventListener('change', followSystem))
watch(isDark, updateThemeColor)
</script>

<template>
  <Layout>
    <template #nav-bar-title-after>
      <span class="wago-wordmark" aria-hidden="true" v-html="wordmark" />
      <span class="visually-hidden">wago docs</span>
    </template>
    <template #nav-bar-content-before>
      <SiteSwitcher class="wago-sites--bar" />
    </template>
    <template #nav-bar-content-after>
      <ThemeToggle />
    </template>
    <template #sidebar-nav-before>
      <VersionSwitcher />
    </template>
    <template #doc-before>
      <VersionBanner />
    </template>
  </Layout>
</template>
