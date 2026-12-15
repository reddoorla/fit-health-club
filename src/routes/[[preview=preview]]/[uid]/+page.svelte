<script lang="ts">
  import { SliceZone } from "@prismicio/svelte";
  import { components } from "$lib/slices";
  import FrozenPage from "$lib/frozen-page/FrozenPage.svelte";

  let { data } = $props();
</script>

{#if "frozen" in data && data.frozen}
  <!-- A frozen location page: its own nav, footer and stylesheet are in the
       template, so the root layout renders it bare. -->
  <!-- Keyed by template: a link from one location page to another reuses this
       route, and only a fresh FrozenPage re-runs its onMount hydration
       (sliders, strips, nav) on the new page's markup. -->
  {#key data.template}
    <FrozenPage template={data.template} styleCss={data.styleCss} slots={data.slots} home={false} />
  {/key}
{:else if "page" in data}
  <SliceZone slices={data.page.data.slices} {components} />
{/if}
