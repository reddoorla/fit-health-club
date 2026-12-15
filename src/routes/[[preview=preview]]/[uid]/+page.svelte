<script lang="ts">
  import { SliceZone } from "@prismicio/svelte";
  import { components } from "$lib/slices";
  import FrozenPage from "$lib/frozen-page/FrozenPage.svelte";

  let { data } = $props();
</script>

{#if "frozen" in data && data.frozen}
  <!-- A frozen location page: its own nav, footer and stylesheet are in the
       template, so the root layout renders it bare. -->
  <FrozenPage template={data.template} styleCss={data.styleCss} slots={data.slots} />
{:else if "page" in data}
  <SliceZone slices={data.page.data.slices} {components} />
{/if}
