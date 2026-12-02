# Gemini CLI Context: rml2pdf

This project is a JavaScript library for generating PDF documents from RML (Report Markup Language), inspired by ReportLab's RML. It uses `pdfkit` for rendering and `xml2js` for parsing.

## Project Overview

- **Core Logic:** Converts XML-based RML into PDF documents.
- **Main Technologies:** Node.js (ES Modules), PDFKit, xml2js, bwip-js (for barcodes).
- **Architecture:**
  - **Entry Point:** `src/index.js` provides the `RML2PDF` class.
  - **Parsing:** `DocumentParser` orchestrates the parsing of `<template>`, `<stylesheet>`, and `<story>` sections using specialized parsers (`TemplateParser`, `StyleParser`, `StoryParser`).
  - **Rendering:** `PDFRenderer` and `PageRenderer` handle the layout and drawing process.
  - **Flowables:** High-level content elements (paragraphs, tables, images, etc.) that flow through document frames.
  - **Registry Pattern:** `FlowableRendererRegistry` manages specialized renderers for each flowable type, ensuring a modular and maintainable rendering pipeline.

## Project Structure

- `src/parser/`: XML parsing logic.
- `src/renderer/`: PDF generation and layout logic.
- `src/renderer/flowables/`: Strategy-based renderers for different content types (Paragraph, Table, Image, List, Spacer, HR, Pre, Illustration).
- `src/utils/`: Shared utilities for units, colors, fonts, and helper functions.
- `examples/`: RML example files and a `run.js` script for generating them.
- `test/`: Comprehensive test suite using Node's built-in test runner (`node --test`).

## Building and Running

### Prerequisites

- Node.js (24+).

### Installation

```bash
npm install
```

### Running Examples

```bash
npm run example                  # Runs simple.rml (default)
npm run example -- <name>        # Runs a specific example from examples/<name>.rml
npm run example:list             # Lists all available examples
npm run example:all              # Generates PDFs for all examples/*.rml
```

### Running Tests

```bash
npm test
```

## Development Conventions

- **ES Modules:** The project uses standard ES modules (`import`/`export`).
- **Flowable Interface:** All new flowable renderers in `src/renderer/flowables/` must implement:
  - `calculateHeight(element, width, context)`: Returns the numeric height in points.
  - `render(element, x, y, width, context, pageRenderer)`: Performs the actual PDFKit drawing calls and returns the consumed height.
- **Unit Conversion:** Always use `toPoints()` from `src/utils/units.js` for coordinate and dimension calculations. RML often provides values in `cm`, `mm`, `in`, or `pt`.
- **Coordinate System:**
  - **RML/PDFKit Logic:** RML traditionally uses a bottom-left origin (standard PDF), but `PageRenderer` manages the translation to PDFKit's top-left origin for flowable positioning.
  - **Frames:** Frames are defined with `x1`, `y1` (bottom-left) in RML, which `PageRenderer` translates for layout.
- **Logging:** Use `createLogger` from `src/utils/helpers.js` for debug-level information.

## Key Design Patterns

- **Strategy Pattern:** Used for rendering different flowable types via the `FlowableRendererRegistry`.
- **Registry Pattern:** Centralizes handler mapping for both parsing (`StoryParser`) and rendering (`FlowableRendererRegistry`), making it easy to extend the language.
- **Unified Interface:** Flowables share a common lifecycle of parsing -> height calculation -> rendering with overflow handling.
