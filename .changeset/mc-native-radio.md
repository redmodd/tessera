---
'tessera-learn': minor
---

`MultipleChoice` marks the correct and incorrect options with a check and a cross as well as color, and shows which option is selected in Windows High Contrast mode. Its keyboard focus ring is now around the radio instead of the whole option. The result line below every question is now text only, without the check or cross.

**Breaking:** the radio is the input itself, so `input` rules in course CSS now restyle it, and `.tessera-mc-radio-custom` is gone. To upgrade, rename `.tessera-mc-radio-custom` → `.tessera-mc-option input`.
