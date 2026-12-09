<!-- The current-site menu shared by wago.sh, docs.wago.sh, and plugins.wago.sh.
     Keep the three copies in sync. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

// Close the menu on a click outside it or on Escape.
function onClick(event: MouseEvent) {
  for (const menu of document.querySelectorAll<HTMLDetailsElement>('details.wago-sites[open]')) {
    if (!menu.contains(event.target as Node)) menu.open = false
  }
}
function onKey(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  for (const menu of document.querySelectorAll<HTMLDetailsElement>('details.wago-sites[open]')) {
    menu.open = false
    menu.querySelector('summary')?.focus()
  }
}
onMounted(() => {
  document.addEventListener('click', onClick)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onClick)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <details class="wago-sites">
    <summary class="wago-sites__current" aria-label="Switch wago site">docs<svg class="wago-sites__caret" viewBox="0 0 10 6" aria-hidden="true"><path d="M0 0h10L5 6z"/></svg></summary>
    <nav class="wago-sites__menu" aria-label="wago sites">
      <a class="wago-sites__link" href="https://wago.sh/">Home</a>
      <a class="wago-sites__link" href="https://docs.wago.sh/" aria-current="page">Docs</a>
      <a class="wago-sites__link" href="https://plugins.wago.sh/">Plugins</a>
    </nav>
  </details>
</template>
