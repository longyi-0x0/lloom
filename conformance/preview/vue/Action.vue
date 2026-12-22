<script setup lang="ts">
defineProps<{ enabled: boolean; caption: string }>();
const emit = defineEmits<{ activate: [] }>();
</script>

<template>
  <button :disabled="!enabled" @click="emit('activate')">{{ caption }}</button>
</template>

<style scoped>
button {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 8px;
  background: #604bef;
  color: white;
  font: 14px system-ui;
}
button:disabled { background: #b0a5f7; }
</style>
