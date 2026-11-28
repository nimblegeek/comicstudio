# Comic Studio

Turn photos of hand-drawn comics into clean, printable comic books. Built for a young cartoonist.

## How it works

1. **Photo**: take or choose a photo of a drawing. Each photo becomes a page.
2. **Clean up**: "Magic clean" removes shadows, whitens the paper, darkens lines and brightens colours. Straighten, rotate and crop.
3. **Story**: add talk, think, shout and whisper bubbles, captions and sound effects. Drag, resize, and point the tail at the speaker.
4. **Book**: export a PDF (A4 or US Letter, optional cover, optional 3 mm bleed), a single page as PNG, or save the project as JSON to continue later.

Everything runs in the browser in one file: `index.html`. The only outside resources are Google Fonts and jsPDF from cdnjs.

## Run it

Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server
```

## Ideas for next versions

- Perspective correction for photos taken at an angle
- Automatic panel detection
- Character cut-outs saved as reusable stickers
- A font made from the child's own handwriting
- Saving work automatically between visits
