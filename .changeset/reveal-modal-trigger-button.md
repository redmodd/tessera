---
'tessera-learn': minor
---

`RevealModal` renders its trigger as a button, so it opens from the keyboard. **Breaking:** the `trigger` snippet is now the button's content; move any `<button>` out of it and keep only its text or image. The dialog takes its name from `title`. `Image` with `decorative` no longer adds `aria-hidden`, and a closed `AccordionItem` panel is `inert` instead of `aria-hidden`.
