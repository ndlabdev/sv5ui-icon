<script lang="ts" module>
    import { registerIcons } from 'sv5ui'

    registerIcons({
        'acme:logo': { body: '<path d="M1 1h22v22H1z"/>', width: 24, height: 24 },
        'lucide:bell': { body: '<path d="M2 2h20v20H2z"/>', width: 24, height: 24 }
    })
</script>

<script lang="ts">
    let { children } = $props()
</script>

<a href="/later">later</a>
{@render children()}
