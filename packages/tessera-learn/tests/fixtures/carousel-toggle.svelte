<script>
  import Carousel from '../../src/components/Carousel.svelte';
  import CarouselSlide from '../../src/components/CarouselSlide.svelte';

  let { show = true } = $props();
</script>

<Carousel>
  <CarouselSlide>A</CarouselSlide>
  {#if show}<CarouselSlide>B</CarouselSlide>{/if}
  <CarouselSlide>C</CarouselSlide>
</Carousel>
