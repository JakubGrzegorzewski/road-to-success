<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import { User } from "@/scripts/database/User.ts";

const { t } = useI18n();
const router = useRouter();

const fullName = ref('')
const popupMessage = ref('')
const isFirst = ref(false);

async function onSubmit() {
  if (!fullName.value.trim()) return
  await User.add({ fullName: fullName.value })
  fullName.value = ''
  popupMessage.value = t('user.added')
}

function close() {
  popupMessage.value = ''
  if (window.history.state?.back) router.back()
  else void router.push('/')
}

onMounted(async () => {
  isFirst.value = (await User.getAll()).length === 0
})
</script>

<template>
    <form @submit.prevent="onSubmit" class="form">
      <div>
        <h2 v-if="isFirst">{{ t('user.addFirstUser') }}</h2>
        <h2 v-else>{{ t('user.addUser') }}</h2>
        <p v-if="isFirst" class="hint">{{ t('user.firstUserHint') }}</p>
        <label for="person-name">{{ t('user.nameRankCombo') }}</label>
        <input id="person-name" v-model="fullName" class="text-input-component" required autocomplete="name" enterkeyhint="done" />
      </div>
      <ButtonComponent type="submit" class="submit" :button-text="t('edit.add')" button-style="primary" block />
      <PopupComponent
          v-if="popupMessage"
          :title="popupMessage"
          message=""
          :option-two="{ text: t('edit.ok'), action: close }"
      />
    </form>
</template>

<style scoped>
.form {
  max-width: 560px;
  margin: var(--space-lg) auto;
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-md);
  padding: 28px;
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  border: 1px solid var(--border);
  font-family: var(--font);
  color: var(--text);
}

h2 {
  margin: 0 0 8px;
  font-size: var(--text-xl);
  font-weight: 900;
}

.hint {
  margin: 0 0 var(--space-md);
  color: var(--text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

label {
  display: block;
  font-size: var(--text-sm);
  margin-bottom: 6px;
  font-weight: 700;
}

input {
  min-height: 44px;
}

.submit {
  justify-self: end;
  min-width: 120px;
}

@media (max-width: 600px) {
  .form {
    padding: var(--space-md) var(--space-sm);
    margin: var(--space-sm);
  }
  .submit {
    justify-self: stretch;
  }
}
</style>
