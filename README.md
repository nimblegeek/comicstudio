# Comic Studio

Turn photos of hand-drawn comics into clean, printable comic books. Built for a young cartoonist.

## How it works

1. **Photo**: take or choose a photo of a drawing. Each photo becomes a page.
2. **Clean up**: "Magic clean" removes shadows, whitens the paper, darkens lines and brightens colours. Straighten, rotate and crop.
3. **Story**: add talk, think, shout and whisper bubbles, captions and sound effects. Drag, resize, and point the tail at the speaker.
4. **Book**: export a PDF (A4 or US Letter, optional cover, optional 3 mm bleed), a single page as PNG, or save the project as JSON to continue later.

Everything runs in the browser in one file: `index.html`. The only outside resources are Google Fonts and jsPDF from cdnjs.

## Free and Premium

The free version makes books of up to 3 pages, with a small "Made with Comic Studio" line on exports. Premium (249 kr per year) removes both limits. Payments go through Stripe using three small serverless functions in `api/`. See [SETUP.md](SETUP.md) for how it works and how to switch it on.

## Run it

Open `index.html` in a browser, or serve the folder (the Upgrade button needs `vercel dev` and the Stripe settings from SETUP.md):

```
python3 -m http.server
```

## Try it on your phone

Comic Studio is a website, so you can open it in the phone's browser — no app store needed.

1. Open the live site (or, on the same Wi-Fi, the address shown by `python3 -m http.server`).
2. On the Photo step, tap **Take a photo** to photograph a drawing, or **Choose a photo** to pick one already on the phone.
3. Add it to your home screen if you like: in Safari use Share → Add to Home Screen; in Chrome use the menu → Add to Home screen / Install app. It then opens like a small app, without the browser address bar.

Dragging bubbles, crop handles and the “hold to see the photo” button all use the same pointer events as a mouse, so a finger works the same as a cursor. On a phone, tap a selected bubble again to jump to the text box and edit what it says. Downloading a PDF or picture uses the phone's share sheet, so you can save it to Files or send it on.

## Ideas for next versions

- Perspective correction for photos taken at an angle
- Automatic panel detection
- Character cut-outs saved as reusable stickers
- A font made from the child's own handwriting
- Saving work automatically between visits
