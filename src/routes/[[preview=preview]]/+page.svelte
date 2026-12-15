<script lang="ts">
  import { SliceZone } from "@prismicio/svelte";
  import { components } from "$lib/slices";
  import FrozenPage from "$lib/frozen-page/FrozenPage.svelte";

  let { data, form } = $props();
</script>

{#if "frozen" in data && data.frozen}
  <!-- The frozen home page: its own nav, footer and stylesheet are in
       the template, so the root layout renders it bare. -->
  <FrozenPage
    template={data.template}
    styleCss={data.styleCss}
    slots={data.slots}
    formTs={data.formTs}
    {form}
  />
{:else if "page" in data}
  <SliceZone slices={data.page.data.slices} {components} />
{/if}
