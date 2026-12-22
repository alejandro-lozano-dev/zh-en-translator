# Chinese–English Translator

Static site that translates Chinese to English and English to Chinese, using the free
[MyMemory API](https://mymemory.translated.net/doc/spec.php) (no key; daily usage limits apply).

No build step. Run locally with `python3 -m http.server`; GitHub Pages serves the `main` branch.

Voice input uses the browser's Web Speech API (Chrome, Edge, Safari) and needs HTTPS or localhost.
