<script lang="ts">
    let { children } = $props()
    // Built at runtime so the source scan cannot see it: a truly dynamic icon name.
    const dynamic = ['mdi', 'airplane'].join(':')
</script>

<nav style="display: flex; gap: 12px; font: 14px sans-serif">
    <a href="/">css</a>
    <a href="/svg">svg</a>
    <a id="dyn" href={'/dyn/' + dynamic}>dynamic</a>
    <a id="dyn-bundled" href="/dyn/lucide:house">dynamic (bundled)</a>
    <a href="/prerendered">prerendered</a>
</nav>
{@render children()}
