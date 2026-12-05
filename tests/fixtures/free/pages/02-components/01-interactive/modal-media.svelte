<script module>
  export const pageConfig = { title: 'Modal, Video & Audio' };
</script>

<script>
  import { RevealModal, Video, Audio, Sorting } from 'tessera-learn';
</script>

<h1>Modal, Video & Audio</h1>

<h2>RevealModal</h2>

<RevealModal title="More Details">
  {#snippet trigger()}
    <button
      style="padding: 0.5rem 1rem; background: var(--tessera-primary); color: var(--tessera-on-primary); border: none; border-radius: 6px; cursor: pointer;"
    >
      Click to reveal
    </button>
  {/snippet}
  {#snippet content()}
    <p>This content appears in a modal overlay.</p>
    <p>Focus should be trapped inside this modal.</p>
  {/snippet}
</RevealModal>

<h2>Video</h2>

<Video
  src="https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"
  title="Sample video"
  transcript="A flower opening, used to demonstrate the native player."
/>

<Video
  src="https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"
  poster="$assets/test.png"
  title="Sample video with poster"
  transcript="A flower opening, behind a poster image."
/>

<h2>Audio</h2>

<Audio
  src="https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3"
  title="Sample Audio"
  transcript="An instrumental sample track used to demonstrate the audio player."
/>

<h2>Sorting</h2>

<Sorting
  id="sort-produce"
  question="Sort each item"
  items={['Apple', 'Carrot', 'Pear']}
  targets={['Fruit', 'Vegetable']}
  correct={[0, 1, 0]}
/>
