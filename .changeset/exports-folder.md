---
'tessera-learn': minor
'create-tessera': minor
---

**Behavior change:** `tessera export` writes the SCORM, cmi5 or xAPI zip to an `exports/` folder in the course instead of the course folder itself. Each export replaces any earlier zip in `exports/`, even one from an earlier title, and never deletes a zip anywhere else. If `exports/` is a symlink, no other zips are deleted. `tessera duplicate` leaves out `exports/` and copies your own zips. A web export still writes to `dist/`.

In an existing workspace:

- Add `/courses/*/exports/` to `.gitignore`, in place of `/courses/*/*.zip` if it is there.
- Update any script that picks up the zip.
- Delete old exported zips from the course folders.
- Move any files of your own out of a course's `exports/` folder, and change `build.outDir` if a `tessera.config.js` sets it to `exports`.
