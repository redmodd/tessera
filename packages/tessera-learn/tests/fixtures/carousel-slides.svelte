<script>
  import Carousel from '../../src/components/Carousel.svelte';
  import CarouselSlide from '../../src/components/CarouselSlide.svelte';

  let { items } = $props();
</script>

<Carousel>
  {#each items as item (item)}
    <CarouselSlide>{item}</CarouselSlide>
  {/each}
</Carousel>
