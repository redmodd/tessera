---
'tessera-learn': minor
---

`RevealModal` text is readable on a dark theme. A `<dialog>` in a custom layout is centered, follows the theme and locks page scroll while open as a modal. Previous and Next in the default layout sit at either side of the content. Button sizes and colors are more consistent.

**Breaking:** some built-in class names changed, so custom CSS aimed at the old ones stops applying. To upgrade, rename them:

- `.tessera-quiz-btn-secondary` → `.tessera-btn-secondary`
- `.tessera-error-retry` → `.tessera-error button`
- `.tessera-page-nav-btn`, for the exit dialog's buttons → `.tessera-exit-dialog button`
- `.tessera-modal-content`, for the modal's corners, shadow or height limit → `.tessera-modal`
- `.tessera-sidebar-overlay.visible` → `.tessera-sidebar-overlay`
