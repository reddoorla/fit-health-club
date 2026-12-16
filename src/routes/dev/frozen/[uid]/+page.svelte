<script lang="ts">
  import FrozenPage from "$lib/frozen-page/FrozenPage.svelte";

  let { data } = $props();
</script>

<!-- Keyed as the [uid] route is: a link between fixture pages reuses this
     route, and only a fresh FrozenPage re-runs its hydration. -->
{#key data.uid}
  <FrozenPage
    template={data.template}
    styleCss={data.styleCss}
    slots={data.slots}
    formTs={data.uid === "home" ? data.formTs : undefined}
    home={data.uid === "home"}
    testMode
  />
{/key}
