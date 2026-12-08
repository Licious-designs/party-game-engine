# Custom avatars

Put avatar images in one of these two folders:

| Folder | Who sees it |
| --- | --- |
| `family/` | Every game, including Family mode |
| `friends/` | Friends mode only. Hidden in Family mode, and anyone already using one is shown a theme avatar instead. |

**Tips**
- Square images, about 256×256, look best. They're shown in a circle.
- Use `.png`, `.jpg`, `.webp`, `.gif` or `.svg`, ideally under 200 KB.
- The file name becomes the avatar's name: `santa-dad.png` shows as "Santa Dad". Stick to letters, numbers, spaces, `-` and `_`.

**After adding images**, push to GitHub. The "Update avatar list" GitHub Action rebuilds `manifest.json` within a minute or so. No file to edit.

To test locally before pushing, run this from the project folder:

```
node scripts/build-avatar-manifest.js
```
