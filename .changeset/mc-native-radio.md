---
'tessera-learn': minor
---

In Windows High Contrast mode, `MultipleChoice` shows which option is selected, and marks the correct and incorrect options with a check and a cross. Its keyboard focus ring is now around the radio instead of the whole option.

**Breaking:** the radio is the input itself, so `input` rules in course CSS now restyle it, and `.tessera-mc-radio-custom` is gone. To upgrade, rename `.tessera-mc-radio-custom` → `.tessera-mc-option input`.
