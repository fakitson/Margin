# PDF.js

Mozilla's PDF reader, which Margin's PDF viewer (`src/pdf.js`) shows PDFs with.

- **Version:** 6.5.438, from npm: `pdfjs-dist` (Apache-2.0, see `LICENSE`; the parts in the folders have their own `LICENSE*` files). Files are copied as they are, nothing changed.
- **`pdf.min.mjs`, `pdf.worker.min.mjs`:** the reader and its worker.
- **`wasm/`:** decoders for pictures in PDFs (JPEG 2000 and JBIG2, which scans use, and colour profiles). They run only because the manifest allows `wasm-unsafe-eval` for Margin's own pages.
- **`cmaps/`:** the character maps many Chinese, Japanese and Korean PDFs rely on.
- **`standard_fonts/`:** the Symbol and Dingbats fonts (Greek letters in older PDFs). Other fonts a PDF doesn't bring itself come from your computer.

Left out: PDF.js's own viewer, its script engine (PDF forms with scripts) and the other standard fonts.

To update: `npm pack pdfjs-dist@<version>`, copy the same files from `build/` (the `.min` ones), `wasm/`, `cmaps/` and `standard_fonts/`, change the version here, and run `node test/e2e-pdf.mjs`.
