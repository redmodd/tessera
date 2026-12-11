---
'tessera-learn': patch
---

`Carousel` numbers its slides by position and keeps the selected slide when a `CarouselSlide` inside `{#if}` or `{#each}` hides, shows or moves. When the selected slide hides while it has focus, focus moves to the dot of the slide that replaces it.
