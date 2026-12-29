# WebP/AVIF Image & Audio Converter

Save a WebP or AVIF image as PNG or JPG, convert several images at once, or send a clip to the audio trimmer.

## Install WebP/AVIF Image & Audio Converter

Choose your browser to open its official store and confirm the installation.

| **[Add to Chrome](https://chromewebstore.google.com/detail/webpavif-image-audio-conv/aljcnjafllpjgcjginmbbpjdofhkckbe)** | **[Get for Edge](https://microsoftedge.microsoft.com/addons/detail/webpavif-image-audio-c/jnfbceaeihailjbhplhjgghlicmldgmp)** | **[Add to Firefox](https://addons.mozilla.org/en-US/firefox/addon/webp-avif-image-audio-convert)** |
| :---: | :---: | :---: |
| Chrome Web Store | Microsoft Edge Add-ons | Firefox Add-ons |

**Try it now.** Pin the extension to your toolbar for quick access. Open a page with images, choose **Images** and try saving one thumbnail as **PNG**.

[View the extension guide on Coders Hub](https://coders-hub.com/extensions/image-audio-converter)

![Four landscape thumbnails with image formats, dimensions and conversion controls](assets/chrome-store/screenshot-1280x800.png)

## Save a batch of images

1. Open the page and scroll until the pictures you want have loaded. Open the extension and select **Images**.
2. Choose **WebP** or **AVIF** to narrow the gallery. Check the pixel dimensions under the thumbnail.
3. Choose **PNG** on a single card to preserve transparency, or **JPG** for a photo that needs no transparency. **Original** keeps the source format.
4. For a batch, check the filter first. **Save shown as PNG** and **Save shown as JPG** apply to the displayed selection.

## Choose a workflow

| Goal | Action |
| --- | --- |
| Save one image while browsing | Right-click the image and choose a conversion action. |
| Reduce file size | Choose **Compress** to open [Image Compressor](https://coders-hub.com/tools/images/image-compressor). |
| Read text in an image | Choose **OCR** to open [Image to Text](https://coders-hub.com/tools/images/image-to-text). |
| Keep an audio clip | Open **Audio** and choose **Download** to save the original. |
| Cut or convert audio | Choose **Trim in Coders Hub** or **Convert in Coders Hub** to open the [trimmer](https://coders-hub.com/tools/video/audio-trimmer-cutter) or [converter](https://coders-hub.com/tools/video/audio-converter). |

## When a file is missing

- **Empty audio list** — Start playback and reopen the popup. Some players stream segments without exposing a single audio file.
- **Missing picture** — Load the full-size image and scan again. Browser settings pages and extension stores restrict page access.
- **Failed conversion** — Try **Original**. A site can block access to a resource, and format support depends on the browser. Use media you have permission to save.

## Permissions and privacy

Opening the popup uses `activeTab` and `scripting` to find media on the current page. `contextMenus` adds right-click actions and `downloads` saves the files you choose. Fetching an original can contact its host. Choosing a Coders Hub tool opens a new tab for that workflow.

## Development

The popup UI lives in `popup.html` and `popup.js`. `background.js` handles the context menu, downloads and tool actions. To test locally, load the folder containing `manifest.json` as an unpacked extension in Chrome. Try a page with one WebP and one AVIF, filter to AVIF and verify that the batch action saves only the AVIF as a PNG.

[Store artwork](./assets/chrome-store) includes the screenshot and promotional tile. The screenshot uses sample data.

## Support the extension

If this extension saves you time, a star on GitHub or a review in your browser’s store helps others find it.

**[☕ Buy me a coffee](https://buymeacoffee.com/coders_hub)** · [Report an issue](https://github.com/jmimohsin/WebP-AVIF-Image-Audio-Converter/issues) · [Support Coders Hub](https://coders-hub.com/support)

---

Built with ❤️ by [Coders Hub](https://coders-hub.com/)
