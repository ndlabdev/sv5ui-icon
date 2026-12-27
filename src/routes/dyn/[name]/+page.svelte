<script lang="ts">
    import { page } from '$app/state'
    import { Icon } from '$lib/index.js'
</script>

<h1>Dynamic</h1>
<div id="icons" style="font-size: 32px; color: #16a34a">
    <Icon name={page.params.name!} />
    <Icon mode="svg" name={page.params.name!} />
</div>
