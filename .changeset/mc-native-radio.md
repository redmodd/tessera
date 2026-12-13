---
'tessera-learn': minor
---

In Windows High Contrast mode, `MultipleChoice` shows which option is selected. Its keyboard focus ring is now around the radio instead of the whole option.

**Breaking:** the radio is the input itself, so custom CSS for `.tessera-mc-radio-custom` stops applying. Style `.tessera-mc-option input` instead: `color` sets the dot and the selected border.
