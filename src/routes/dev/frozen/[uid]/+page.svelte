<script lang="ts">
  import FrozenPage from "$lib/frozen-page/FrozenPage.svelte";

  let { data } = $props();
</script>

<FrozenPage
  template={data.template}
  styleCss={data.styleCss}
  slots={data.slots}
  formTs={data.uid === "home" ? data.formTs : undefined}
/>
