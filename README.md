# RML2PDF

A JavaScript library for generating PDF documents from RML (Report Markup Language). This is a side project vibe coding by AI, use it at your own risk.

## Table of Contents

- [Introduction](#introduction)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [API Reference](#api-reference)
- [Document Structure](#document-structure)
- [Page Templates](#page-templates)
- [Stylesheets](#stylesheets)
- [Flowables](#flowables)
- [Text Formatting](#text-formatting)
- [Tables](#tables)
- [Images](#images)
- [Lists](#lists)
- [Page Control](#page-control)
- [Page Graphics](#page-graphics)
- [Form Fields](#form-fields)
- [Barcodes](#barcodes)
- [Outlines & Bookmarks](#outlines--bookmarks)
- [Examples](#examples)
- [Troubleshooting](#troubleshooting)
- [Known Gaps](#known-gaps)
- [Element Reference](#element-reference)
- [Contributing](#contributing)

---

## Introduction

RML2PDF converts RML (Report Markup Language) documents into PDF files. RML is an XML-based markup language originally created by ReportLab for describing PDF documents declaratively.

### Features

- ✅ **Declarative PDF Generation** - Define layouts using XML
- ✅ **Rich Text Support** - Bold, italic, underline, strike, sub/super, colors, fonts
- ✅ **Accurate Page Counting** - Two-pass rendering ensures `pageCount` placeholders are correct even within story paragraphs
- ✅ **Page Templates** - Headers, footers, multi-column, and named frame layouts
- ✅ **Advanced PageGraphics** - Support for 0-2 pageGraphics elements (background/foreground) with proper rendering order
- ✅ **Improved Tables** - Full styling, alternating backgrounds, precise cell merging (span), and refined row height calculation
- ✅ **Lists** - Nested ordered and unordered lists with custom bullets
- ✅ **Images** - PNG, JPEG, GIF with alignment and scaling
- ✅ **Vector Graphics** - Paths, shapes (star, wedge, etc.), transformations, and clipping
- ✅ **Barcodes** - Support for 1D and 2D barcodes via bwip-js, including in pageGraphics
- ✅ **Form Fields** - Static form-like elements plus interactive AcroForm widgets: `checkBox`, `textBox`, `letterBoxes`, `textField`, `checkboxField`, `radioField`, `choiceField`, and `listboxField`
- ✅ **Place Elements** - Absolute positioning of selected flowables in pageGraphics
- ✅ **Outlines & Bookmarks** - Interactive PDF navigation and bookmarks
- ✅ **Flow Control** - Keep-together, keep-in-frame, and conditional breaks
- ✅ **Precise Frame Handling** - All flowables respect frame boundaries with proper overflow detection

### Why RML?

| Benefit                | Description                         |
| ---------------------- | ----------------------------------- |
| Separation of Concerns | Separate content from presentation  |
| Template-Based         | Create reusable document templates  |
| Human-Readable         | XML format is easy to read and edit |
| Dynamic Content        | Easy to generate programmatically   |
| Consistent Output      | Same RML always produces same PDF   |

---

## Installation

### Requirements

- Node.js 16.x or higher
- npm or yarn

### npm

```bash
npm install rml2pdf
```

### yarn

```bash
yarn add rml2pdf
```

### From Source

```bash
git clone https://github.com/user/rml2pdf.git
cd rml2pdf
npm install
```

### Verify Installation

```bash
npm run example
# Or run a specific example / list all / generate all:
npm run example:list
npm run example -- complete2
npm run example:all
```

---

## Quick Start

### Basic Example

```javascript
import RML2PDF from "rml2pdf";
import fs from "fs";

const rml = `
<document>
  <story>
    <para>Hello, World!</para>
  </story>
</document>
`;

const rml2pdf = new RML2PDF();
const pdfBuffer = await rml2pdf.fromString(rml);
fs.writeFileSync("hello.pdf", pdfBuffer);
```

### From File

```javascript
import RML2PDF from "rml2pdf";

const rml2pdf = new RML2PDF();

// Generate buffer
const pdfBuffer = await rml2pdf.fromFile("document.rml");

// Or convert directly
await rml2pdf.fileToFile("input.rml", "output.pdf");
```

### Minimal RML Document

```xml
<?xml version="1.0" encoding="utf-8"?>
<document>
  <story>
    <para>This is a minimal RML document.</para>
    <para>It contains two paragraphs.</para>
  </story>
</document>
```

---

## API Reference

### Constructor

```javascript
const rml2pdf = new RML2PDF(options);
```

#### Options

| Option             | Type      | Default         | Description                                                             |
| ------------------ | --------- | --------------- | ----------------------------------------------------------------------- |
| `debug`            | `boolean` | `false`         | Enable debug logging                                                    |
| `compress`         | `boolean` | `true`          | Compress PDF output                                                     |
| `computePageCount` | `boolean` | `true`          | Run a dry layout pass so `pageCount` placeholders are filled accurately |
| `basePath`         | `string`  | `process.cwd()` | Base path for relative files                                            |
| `diagnostics`      | `object`  | `undefined`     | Optional diagnostics sink with `debug()` / `warn()` methods             |
| `logger`           | `object`  | `console`       | Logger used by the default diagnostics implementation                   |

### Methods

#### fromString(rmlString)

Generate PDF from RML string.

```javascript
const pdfBuffer = await rml2pdf.fromString(rmlString);
```

**Parameters:**

- `rmlString` (string) - RML document

**Returns:** `Promise<Buffer>` - PDF buffer

#### fromFile(filePath)

Generate PDF from RML file.

```javascript
const pdfBuffer = await rml2pdf.fromFile("document.rml");
```

**Parameters:**

- `filePath` (string) - Path to RML file

**Returns:** `Promise<Buffer>` - PDF buffer

#### toFile(rmlString, outputPath)

Generate PDF and save to file.

```javascript
await rml2pdf.toFile(rmlString, "output.pdf");
```

**Parameters:**

- `rmlString` (string) - RML document
- `outputPath` (string) - Output file path

**Returns:** `Promise<string>` - Output path

#### fileToFile(inputPath, outputPath)

Convert RML file to PDF file.

```javascript
await rml2pdf.fileToFile("input.rml", "output.pdf");
```

**Parameters:**

- `inputPath` (string) - Input RML file
- `outputPath` (string) - Output PDF file

**Returns:** `Promise<string>` - Output path

#### toStream(rmlString)

Generate PDF as stream.

```javascript
const stream = await rml2pdf.toStream(rmlString);
stream.pipe(fs.createWriteStream("output.pdf"));
```

**Parameters:**

- `rmlString` (string) - RML document

**Returns:** `Promise<PDFDocument>` - PDFKit stream

#### parse(rmlString)

Parse RML without generating PDF (debugging).

```javascript
const parsed = await rml2pdf.parse(rmlString);
console.log(JSON.stringify(parsed, null, 2));
```

**Parameters:**

- `rmlString` (string) - RML document

**Returns:** `Promise<Object>` - Parsed structure

---

## Document Structure

### Overview

RML documents are composed of several sections:

```xml
<?xml version="1.0" encoding="utf-8"?>
<document filename="output.pdf">

  <!-- 1. Initialization (optional) -->
  <docinit>
    <!-- Metadata and font registrations -->
  </docinit>

  <!-- 2. Security (optional) -->
  <encrypt>
    <!-- Password and permissions -->
  </encrypt>

  <!-- 3. Template Section (optional) -->
  <template>
    <!-- Page templates, frames, headers/footers -->
  </template>

  <!-- 4. Stylesheet Section (optional) -->
  <stylesheet>
    <!-- Paragraph styles, table styles, colors, fonts -->
  </stylesheet>

  <!-- 5. Story Section (required) -->
  <story>
    <!-- Document content -->
  </story>

</document>
```

### Document Attributes

| Attribute  | Description                     | Default      |
| ---------- | ------------------------------- | ------------ |
| `filename` | Output filename (informational) | `output.pdf` |
| `pageSize` | Default page size               | `A4`         |

### Page Sizes

| Name      | Points     | Inches        |
| --------- | ---------- | ------------- |
| `A4`      | 595 × 842  | 8.27 × 11.69  |
| `A3`      | 842 × 1190 | 11.69 × 16.54 |
| `A5`      | 420 × 595  | 5.83 × 8.27   |
| `LETTER`  | 612 × 792  | 8.5 × 11      |
| `LEGAL`   | 612 × 1008 | 8.5 × 14      |
| `TABLOID` | 792 × 1224 | 11 × 17       |

Custom sizes:

```xml
<document pageSize="8.5in,11in">
<document pageSize="210mm,297mm">
<document pageSize="612,792">
```

---

## Initialization & Security

### Initialization (docinit)

The `<docinit>` section is used for document-wide settings that must be processed before the stylesheet or story.

#### Metadata

Set PDF document information via attributes:

```xml
<docinit
  title="Annual Report"
  author="Acme Corp"
  subject="Financials"
  keywords="report, finance, 2024"
/>
```

#### Font Registration

Register custom TrueType fonts or font families:

```xml
<docinit>
  <!-- Single font -->
  <registerTTFont faceName="Roboto" fileName="fonts/Roboto-Regular.ttf"/>

  <!-- Font family with variants -->
  <registerFontFamily
    name="Roboto"
    normal="fonts/Roboto-Regular.ttf"
    bold="fonts/Roboto-Bold.ttf"
    italic="fonts/Roboto-Italic.ttf"
    boldItalic="fonts/Roboto-BoldItalic.ttf"
  />

  <!-- Font style mapping -->
  <addMapping faceName="Roboto" bold="1" italic="0" psName="Roboto-Bold"/>
</docinit>
```

### Security (encrypt)

The `<encrypt>` section defines PDF security and permissions:

```xml
<encrypt
  userPassword="password123"
  ownerPassword="admin"
  canPrint="false"
  canModify="false"
  canCopy="true"
/>
```

| Attribute       | Description                             | Default |
| --------------- | --------------------------------------- | ------- |
| `userPassword`  | Password required to open               | None    |
| `ownerPassword` | Password required to change permissions | None    |
| `canPrint`      | Allow printing                          | `true`  |
| `canModify`     | Allow modification                      | `true`  |
| `canCopy`       | Allow content copying                   | `true`  |
| `canAnnotate`   | Allow annotations                       | `true`  |

---

## Page Templates

### Basic Template

```xml
<template>
  <pageTemplate id="main">
    <pageGraphics>
      <setFont name="Helvetica-Bold" size="12"/>
      <fill color="navy"/>
      <drawString x="72" y="800">Document Title</drawString>

      <setFont name="Helvetica" size="9"/>
      <fill color="gray"/>
      <drawCenteredString x="297" y="30">Page {{pageNumber}}</drawCenteredString>
    </pageGraphics>

    <frame id="content" x1="72" y1="72" width="451" height="700"/>
  </pageTemplate>
</template>
```

### Frame Attributes

| Attribute       | Description                       | Required   |
| --------------- | --------------------------------- | ---------- |
| `id`            | Frame identifier                  | No         |
| `x1`            | Left edge position                | Yes        |
| `y1`            | Bottom edge position              | Yes        |
| `width`         | Frame width                       | Yes\*      |
| `height`        | Frame height                      | Yes\*      |
| `x2`            | Right edge (alternative to width) | No         |
| `y2`            | Top edge (alternative to height)  | No         |
| `leftPadding`   | Left padding                      | No (0)     |
| `rightPadding`  | Right padding                     | No (0)     |
| `topPadding`    | Top padding                       | No (0)     |
| `bottomPadding` | Bottom padding                    | No (0)     |
| `showBoundary`  | Draw border for debugging         | No (false) |

> **Note:** RML uses bottom-left origin coordinate system.

### Multi-Column Layout

```xml
<pageTemplate id="twoColumn">
  <pageGraphics>
    <drawCenteredString x="297" y="800">Two Column Layout</drawCenteredString>
  </pageGraphics>

  <frame id="left" x1="72" y1="72" width="220" height="700"/>
  <frame id="right" x1="310" y1="72" width="220" height="700"/>
</pageTemplate>
```

### Multiple Templates

```xml
<template>
  <pageTemplate id="firstPage">
    <pageGraphics>
      <fill color="navy"/>
      <rect x="0" y="750" width="595" height="92" fill="yes" stroke="no"/>
      <fill color="white"/>
      <setFont name="Helvetica-Bold" size="28"/>
      <drawCenteredString x="297" y="780">Report Title</drawCenteredString>
    </pageGraphics>
    <frame id="content" x1="72" y1="72" width="451" height="650"/>
  </pageTemplate>

  <pageTemplate id="regularPage">
    <pageGraphics>
      <setFont name="Helvetica" size="10"/>
      <drawString x="72" y="810">Report Title</drawString>
      <line x1="72" y1="805" x2="523" y2="805"/>
      <drawRightString x="523" y="30">Page {{pageNumber}}</drawRightString>
    </pageGraphics>
    <frame id="content" x1="72" y1="72" width="451" height="710"/>
  </pageTemplate>
</template>
```

Switch templates:

```xml
<story>
  <para style="Title">Welcome</para>

  <setNextTemplate name="regularPage"/>
  <nextPage/>

  <para>Second page content...</para>
</story>
```

### PageGraphics - Background and Foreground

Templates support 0-2 `pageGraphics` elements for rendering content behind and in front of flowables:

```xml
<pageTemplate id="main">
  <!-- First pageGraphics: rendered BEFORE flowables (background) -->
  <pageGraphics>
    <fill color="lightgray"/>
    <rect x="0" y="0" width="595" height="842" fill="yes"/>
    <setFont name="Helvetica-Bold" size="24"/>
    <fill color="navy"/>
    <drawCenteredString x="297" y="800">DRAFT</drawCenteredString>
  </pageGraphics>

  <!-- Second pageGraphics: rendered AFTER flowables (foreground) -->
  <pageGraphics>
    <fill color="red"/>
    <setFont name="Helvetica" size="10"/>
    <drawCenteredString x="297" y="30">CONFIDENTIAL</drawCenteredString>
  </pageGraphics>

  <frame id="content" x1="72" y1="72" width="451" height="700"/>
</pageTemplate>
```

**Rendering Order:**

1. Background pageGraphics (first element)
2. Story flowables (paragraphs, tables, images, etc.)
3. Foreground pageGraphics (second element)

### Place Elements in PageGraphics

Use `<place>` to position flowables at absolute coordinates within pageGraphics:

```xml
<pageGraphics>
  <!-- Place a QR code in the footer -->
  <place x="500" y="30">
    <barCode code="https://example.com" type="qrcode" width="50" height="50"/>
  </place>

  <!-- Place an image in the header -->
  <place x="72" y="780">
    <image file="logo.png" width="100" height="40"/>
  </place>
</pageGraphics>
```

**Supported flowables in place:**

- `<para>` - Paragraphs
- `<blockTable>` - Tables
- `<spacer>` - Vertical spacing
- `<hr>` - Horizontal rules
- `<pre>` / `<xpre>` - Preformatted text
- `<illustration>` - Nested illustration blocks
- `<barCode>` - QR codes and barcodes
- `<image>` - Images at fixed positions

**Note:** Place elements render at absolute coordinates without affecting story flow. Only the flowables listed above are currently rendered inside `<place>`.

---

## Stylesheets

### Paragraph Styles

```xml
<stylesheet>
  <paraStyle
    name="Normal"
    fontName="Helvetica"
    fontSize="11"
    leading="14"
    alignment="left"
    textColor="black"
    spaceAfter="8"
  />

  <paraStyle
    name="Heading1"
    parent="Normal"
    fontName="Helvetica-Bold"
    fontSize="18"
    leading="22"
    spaceBefore="16"
    spaceAfter="8"
    textColor="navy"
  />

  <paraStyle
    name="Code"
    fontName="Courier"
    fontSize="9"
    leading="11"
    backColor="#f5f5f5"
    leftIndent="12"
  />
</stylesheet>
```

### Paragraph Style Attributes

| Attribute         | Description                          | Default          |
| ----------------- | ------------------------------------ | ---------------- |
| `name`            | Style name (required)                | -                |
| `parent`          | Parent style to inherit              | -                |
| `fontName`        | Font name                            | `Helvetica`      |
| `fontSize`        | Font size (points)                   | `10`             |
| `leading`         | Line height (points)                 | `fontSize * 1.2` |
| `alignment`       | `left`, `center`, `right`, `justify` | `left`           |
| `textColor`       | Text color                           | `black`          |
| `backColor`       | Background color                     | -                |
| `leftIndent`      | Left indentation                     | `0`              |
| `rightIndent`     | Right indentation                    | `0`              |
| `firstLineIndent` | First line indent                    | `0`              |
| `spaceBefore`     | Space before                         | `0`              |
| `spaceAfter`      | Space after                          | `0`              |
| `bulletFontName`  | Bullet font                          | fontName         |
| `bulletFontSize`  | Bullet size                          | fontSize         |
| `bulletIndent`    | Bullet indent                        | `0`              |
| `bulletColor`     | Bullet color                         | textColor        |
| `borderWidth`     | Border width                         | -                |
| `borderColor`     | Border color                         | `black`          |
| `borderPadding`   | Border padding                       | `2`              |
| `borderRadius`    | Border radius                        | `0`              |

### Built-in Styles

| Style      | Description          |
| ---------- | -------------------- |
| `Normal`   | Base paragraph style |
| `Heading1` | Large heading        |
| `Heading2` | Medium heading       |
| `Heading3` | Small heading        |
| `Title`    | Centered title       |
| `Code`     | Monospace code       |
| `Bullet`   | List items           |

### Table Styles

```xml
<blockTableStyle id="gridTable">
  <blockBackground colorName="lightgray" start="0,0" stop="-1,0"/>
  <blockFont name="Helvetica-Bold" size="11" start="0,0" stop="-1,0"/>
  <blockAlignment value="CENTER" start="0,0" stop="-1,0"/>
  <blockAlignment value="LEFT" start="0,1" stop="-1,-1"/>
  <lineStyle kind="GRID" colorName="black" thickness="0.5" start="0,0" stop="-1,-1"/>
  <blockLeftPadding length="6" start="0,0" stop="-1,-1"/>
  <blockRightPadding length="6" start="0,0" stop="-1,-1"/>
  <blockTopPadding length="4" start="0,0" stop="-1,-1"/>
  <blockBottomPadding length="4" start="0,0" stop="-1,-1"/>
</blockTableStyle>
```

### Table Style Commands

| Command              | Description           |
| -------------------- | --------------------- |
| `blockFont`          | Set font (name, size) |
| `blockTextColor`     | Text color            |
| `blockBackground`    | Cell background       |
| `blockAlignment`     | Horizontal alignment  |
| `blockValign`        | Vertical alignment    |
| `blockLeftPadding`   | Left padding          |
| `blockRightPadding`  | Right padding         |
| `blockTopPadding`    | Top padding           |
| `blockBottomPadding` | Bottom padding        |
| `lineStyle`          | Grid lines            |

**Cell Range Notation:**

- `start="0,0"` - First column, first row
- `stop="-1,-1"` - Last column, last row
- `stop="-1,0"` - Last column, first row

**Line Style Kinds:**

| Kind         | Description  |
| ------------ | ------------ |
| `GRID`       | All lines    |
| `BOX`        | Outer border |
| `INNERGRID`  | Inner lines  |
| `LINEABOVE`  | Top line     |
| `LINEBELOW`  | Bottom line  |
| `LINEBEFORE` | Left line    |
| `LINEAFTER`  | Right line   |

### List Styles

Define reusable styles for unordered and ordered lists:

```xml
<stylesheet>
 <listStyle
   name="CheckList"
   bulletType="square"
   bulletColor="green"
   bulletFontName="Helvetica"
   bulletFontSize="10"
   leftIndent="20"
 />
</stylesheet>
```

Apply list styles using the `style` attribute:

```xml
<ul style="CheckList">
 <li>First item with square bullet</li>
 <li>Second item</li>
</ul>
```

### List Style Attributes

| Attribute        | Description                                                                | Default     |
| ---------------- | -------------------------------------------------------------------------- | ----------- |
| `name`           | Style name (required)                                                      | -           |
| `parent`         | Parent style to inherit                                                    | -           |
| `bulletType`     | Bullet type: `bullet`, `square`, `circle`, `dash`, `1`, `A`, `a`, `I`, `i` | `bullet`    |
| `bulletColor`    | Bullet color                                                               | `black`     |
| `bulletFontName` | Bullet font                                                                | `Helvetica` |
| `bulletFontSize` | Bullet size (points)                                                       | `10`        |
| `bulletAlign`    | Bullet alignment                                                           | -           |
| `bulletOffsetY`  | Bullet vertical offset                                                     | `0`         |
| `bulletDedent`   | Bullet dedent                                                              | `0`         |
| `bulletDir`      | Bullet direction                                                           | -           |
| `bulletFormat`   | Bullet format string                                                       | -           |
| `leftIndent`     | Left indentation                                                           | `18`        |
| `rightIndent`    | Right indentation                                                          | `0`         |
| `spaceBefore`    | Space before list                                                          | `0`         |
| `spaceAfter`     | Space after list                                                           | `0`         |
| `start`          | Starting number for ordered lists                                          | `1`         |

**Note:** To style the text content of list items, use paragraph styles on the `<para>` elements inside `<li>`:

```xml
<ul style="CheckList">
 <li><para style="Normal">Styled list item text</para></li>
</ul>
```

### Custom Colors

```xml
<stylesheet>
  <color id="brandBlue" RGB="0.2,0.4,0.8"/>
  <color id="brandGreen" CMYK="0.7,0,1,0.2"/>
  <color id="accent" value="#ff6600"/>
</stylesheet>
```

### Custom Fonts

```xml
<stylesheet>
  <registerFont name="MyFont" file="fonts/MyFont.ttf"/>

  <registerFontFamily
    name="Roboto"
    normal="fonts/Roboto-Regular.ttf"
    bold="fonts/Roboto-Bold.ttf"
    italic="fonts/Roboto-Italic.ttf"
    boldItalic="fonts/Roboto-BoldItalic.ttf"
  />
</stylesheet>
```

---

## Flowables

Flowables are content elements that flow through frames.

### Paragraph

```xml
<!-- Simple -->
<para>This is a paragraph.</para>

<!-- With style -->
<para style="Heading1">Chapter 1</para>

<!-- With attributes -->
<para style="Normal" alignment="center" fontSize="14" textColor="navy">
  Centered navy text
</para>

<!-- With formatting -->
<para>
  This has <b>bold</b>, <i>italic</i>, and <u>underlined</u> text.
</para>
```

### Spacer

```xml
<spacer length="24"/>
<spacer length="0.5in"/>
<spacer length="1cm"/>
```

### Horizontal Rule

```xml
<hr/>

<hr width="80%" thickness="2" color="navy" align="center"
    spaceBefore="12" spaceAfter="12"/>

<hr width="50%" dash="5,3" color="gray"/>
```

### Preformatted Text

```xml
<pre style="Code" dedent="true">
function hello() {
    console.log("Hello!");
}
</pre>
```

### Heading Shortcuts

```xml
<title>Document Title</title>   <!-- Title style -->
<h1>Main Heading</h1>           <!-- Heading1 -->
<h2>Sub Heading</h2>            <!-- Heading2 -->
<h3>Minor Heading</h3>          <!-- Heading3 -->
```

### Illustration (Inline Graphics)

Illustrations are flowable containers for vector graphics.

```xml
<illustration width="200" height="100" align="center">
  <fill color="orange"/>
  <rect x="0" y="0" width="200" height="100" fill="yes"/>
  <fill color="black"/>
  <drawCenteredString x="100" y="45">Vector Flowable</drawCenteredString>
</illustration>
```

### Image and Flowables

Wraps text around an image.

```xml
<imageAndFlowables imageName="logo.png" imageWidth="100" imageSide="left">
  <para>Text that flows to the right of the image...</para>
</imageAndFlowables>
```

### Page Turn Over (PTO)

Provides headers and trailers when a flowable (like a long table) spans multiple pages.

```xml
<pto>
  <pto_header>
    <para style="Heading2">Table Continued...</para>
  </pto_header>
  <pto_trailer>
    <para>Continued on next page...</para>
  </pto_trailer>
  <blockTable>
    <!-- Long table content -->
  </blockTable>
</pto>
```

---

## Text Formatting

### Inline Elements

```xml
<para>
  <b>Bold</b> or <strong>strong</strong>
  <i>Italic</i> or <em>emphasized</em>
  <u>Underlined</u>
  <strike>Strikethrough</strike>
  <super>Superscript</super>
  <sub>Subscript</sub>
</para>
```

### Combined Formatting

```xml
<para>
  <b><i>Bold italic</i></b>
  <u><b>Bold underlined</b></u>
</para>
```

### Font Changes

```xml
<para>
  Normal, <font name="Courier" size="12" color="blue">Courier blue</font>, normal.
  <span color="red" fontSize="14">Styled span</span>.
</para>
```

### Links

```xml
<para>
  Visit <a href="https://example.com">Example.com</a>
  <a href="https://github.com" color="green">GitHub</a>
</para>
```

### Line Breaks

```xml
<para>
  Line 1<br/>
  Line 2<br/>
  Line 3
</para>
```

### Special Characters

| Character | Entity   |
| --------- | -------- |
| `<`       | `&lt;`   |
| `>`       | `&gt;`   |
| `&`       | `&amp;`  |
| `"`       | `&quot;` |
| `'`       | `&apos;` |

### Dynamic Content

```xml
<para>Page <pageNumber/> of <pageCount/></para>

<!-- Template syntax -->
<para>Page {{pageNumber}} of {{pageCount}}</para>
```

#### Two-Pass Rendering (Accurate PageCount)

Unlike simple one-pass renderers, RML2PDF performs an internal layout pass (dry run) before the final rendering. This ensures that `<pageCount/>` or `{{pageCount}}` placeholders are accurately filled throughout the entire document, including within the flowable story content and tables, not just in headers and footers.

### Named Strings & Variables

Define variables that can be used throughout the document.

```xml
<namedString id="company">Acme Corp</namedString>
<para>Report by <getName id="company"/></para>

<!-- Inline definition -->
<para>The project <name id="version">1.2.0</name> is ready.</para>
```

### Sequences

Auto-incrementing counters for figures, tables, etc.

```xml
<para>Figure <seq id="figure"/>: First</para>
<para>Figure <seq id="figure"/>: Second</para>
<!-- Output: Figure 1, Figure 2 -->

<seqReset id="figure"/> <!-- Reset to 0 -->
```

---

## Tables

### Basic Table

```xml
<blockTable>
  <tr>
    <td><para>Cell 1</para></td>
    <td><para>Cell 2</para></td>
  </tr>
  <tr>
    <td><para>Cell 3</para></td>
    <td><para>Cell 4</para></td>
  </tr>
</blockTable>
```

### Column Widths

```xml
<!-- Fixed -->
<blockTable colWidths="100,200,150">

<!-- Percentage -->
<blockTable colWidths="20%,50%,30%">

<!-- Mixed (* = remaining) -->
<blockTable colWidths="100,*,100">
```

### With Style

```xml
<blockTable style="gridTable" colWidths="100,150,150">
  <tr>
    <td><para><b>Header 1</b></para></td>
    <td><para><b>Header 2</b></para></td>
    <td><para><b>Header 3</b></para></td>
  </tr>
  <tr>
    <td><para>Data 1</para></td>
    <td><para>Data 2</para></td>
    <td><para>Data 3</para></td>
  </tr>
</blockTable>
```

### Table Attributes

| Attribute     | Description               | Default |
| ------------- | ------------------------- | ------- |
| `colWidths`   | Column widths             | Equal   |
| `rowHeights`  | Row heights               | Auto    |
| `style`       | Table style name          | -       |
| `repeatRows`  | Header rows to repeat     | `0`     |
| `hAlign`      | `LEFT`, `CENTER`, `RIGHT` | `LEFT`  |
| `vAlign`      | `TOP`, `MIDDLE`, `BOTTOM` | `TOP`   |
| `spaceBefore` | Space before              | `0`     |
| `spaceAfter`  | Space after               | `0`     |

### Rich Cell Content

```xml
<blockTable colWidths="200,200">
  <tr>
    <td>
      <para style="Heading2">Title</para>
      <para>Multiple paragraphs.</para>
    </td>
    <td>
      <ul>
        <li>Item 1</li>
        <li>Item 2</li>
      </ul>
    </td>
  </tr>
</blockTable>
```

---

## Images

### Basic

```xml
<image file="logo.png"/>
```

### With Size

```xml
<image file="photo.jpg" width="200" height="150"/>
<image file="photo.jpg" width="300"/>
<image file="photo.jpg" width="200" height="200" preserveAspectRatio="true"/>
```

### Alignment

```xml
<image file="logo.png" width="100" align="left"/>
<image file="logo.png" width="100" align="center"/>
<image file="logo.png" width="100" align="right"/>
```

### Attributes

| Attribute             | Description               | Default |
| --------------------- | ------------------------- | ------- |
| `file` / `src`        | Image path                | -       |
| `width`               | Width                     | Auto    |
| `height`              | Height                    | Auto    |
| `align`               | `left`, `center`, `right` | `left`  |
| `preserveAspectRatio` | Keep ratio                | `true`  |
| `spaceBefore`         | Space before              | `0`     |
| `spaceAfter`          | Space after               | `0`     |

**Supported formats:** PNG, JPEG, GIF

---

## Lists

### Unordered

```xml
<ul>
  <li>First item</li>
  <li>Second item</li>
  <li>Third item</li>
</ul>
```

### Ordered

```xml
<ol>
  <li>Step 1</li>
  <li>Step 2</li>
  <li>Step 3</li>
</ol>
```

### Attributes

| Attribute        | Description     | Default            |
| ---------------- | --------------- | ------------------ |
| `bulletType`     | Bullet style    | `bullet`/`ordered` |
| `start`          | Starting number | `1`                |
| `leftIndent`     | Indentation     | `18`               |
| `bulletFontName` | Bullet font     | `Helvetica`        |
| `bulletFontSize` | Bullet size     | `10`               |

### Bullet Types

| Type     | Symbol |
| -------- | ------ |
| `bullet` | •      |
| `circle` | ○      |
| `square` | ■      |
| `dash`   | –      |

```xml
<ul bulletType="circle">
  <li>Circle bullets</li>
</ul>
```

---

## Page Control

### Page Break

```xml
<nextPage/>
<!-- or -->
<pageBreak/>
```

### Frame Break

```xml
<nextFrame/>
<!-- or -->
<frameBreak/>
```

### Conditional Break

```xml
<condPageBreak height="100"/>
```

### Keep Together

```xml
<keepTogether>
  <para style="Heading2">Heading</para>
  <para>Paragraph stays with heading.</para>
</keepTogether>
```

### Keep in Frame

```xml
<keepInFrame maxWidth="300" maxHeight="200" mode="shrink">
  <para>Constrained content.</para>
</keepInFrame>
```

### Change Template

```xml
<setNextTemplate name="regularPage"/>
<nextPage/>
```

### Indentation

```xml
<indent left="36">
  <para>Indented paragraph.</para>
</indent>
```

---

## Page Graphics

Graphics drawn on every page via `<pageGraphics>`.

### Colors

```xml
<fill color="navy"/>
<stroke color="black"/>
```

### Font

```xml
<setFont name="Helvetica-Bold" size="14"/>
```

### Text

```xml
<drawString x="72" y="800">Left aligned</drawString>
<drawCenteredString x="297" y="800">Centered</drawCenteredString>
<drawRightString x="523" y="800">Right aligned</drawRightString>
```

### Shapes

```xml
<!-- Rectangle -->
<rect x="72" y="700" width="100" height="50"/>
<rect x="72" y="700" width="100" height="50" fill="yes" stroke="no"/>
<rect x="72" y="700" width="100" height="50" round="10"/>

<!-- Circle -->
<circle x="150" y="400" radius="50"/>
<circle x="150" y="400" radius="50" fill="yes"/>

<!-- Ellipse -->
<ellipse x="100" y="300" width="100" height="50"/>
```

### Lines

```xml
<line x1="72" y1="700" x2="523" y2="700"/>
<lines>72 700 523 700</lines>

<lineMode width="2"/>
<lineMode dash="5,3"/>
```

### State

```xml
<saveState/>
  <!-- operations -->
<restoreState/>
```

### Transformations

```xml
<translate dx="100" dy="50"/>
<rotate degrees="45" x="0" y="0"/>
<scale sx="1.5" sy="1.5"/>
<skew alpha="10" beta="5"/>
<transform matrix="1,0,0,1,10,10"/>
```

### Paths & Complex Shapes

```xml
<!-- Custom path -->
<path d="M 10 10 L 100 10 L 100 100 Z" fill="yes" stroke="yes"/>

<!-- Star -->
<star x="100" y="100" radius="50" innerRadius="25" points="5" fill="yes"/>

<!-- Wedge/Arc -->
<wedge x="100" y="100" radius="50" startAngle="0" endAngle="90" fill="yes"/>
<arc x="100" y="100" radius="50" startAngle="0" endAngle="180"/>
```

---

## Examples

### Invoice

```xml
<?xml version="1.0" encoding="utf-8"?>
<document>
  <template>
    <pageTemplate id="invoice">
      <pageGraphics>
        <setFont name="Helvetica-Bold" size="24"/>
        <fill color="navy"/>
        <drawString x="72" y="750">INVOICE</drawString>

        <setFont name="Helvetica" size="10"/>
        <fill color="black"/>
        <drawRightString x="523" y="750">Invoice #: INV-001</drawRightString>
        <drawRightString x="523" y="738">Date: January 15, 2024</drawRightString>

        <setFont name="Helvetica" size="9"/>
        <fill color="gray"/>
        <drawCenteredString x="297" y="30">Thank you for your business!</drawCenteredString>
      </pageGraphics>
      <frame id="content" x1="72" y1="72" width="451" height="650"/>
    </pageTemplate>
  </template>

  <stylesheet>
    <paraStyle name="CompanyName" fontName="Helvetica-Bold" fontSize="14"/>
    <paraStyle name="Address" fontName="Helvetica" fontSize="10" textColor="gray"/>
    <paraStyle name="SectionTitle" fontName="Helvetica-Bold" fontSize="12"
               spaceBefore="16" spaceAfter="8"/>

    <blockTableStyle id="invoiceTable">
      <blockBackground colorName="#f0f0f0" start="0,0" stop="-1,0"/>
      <blockFont name="Helvetica-Bold" start="0,0" stop="-1,0"/>
      <blockAlignment value="RIGHT" start="1,0" stop="-1,-1"/>
      <lineStyle kind="LINEBELOW" colorName="black" thickness="1" start="0,0" stop="-1,0"/>
      <lineStyle kind="LINEABOVE" colorName="black" thickness="1" start="0,-1" stop="-1,-1"/>
      <blockTopPadding length="8" start="0,0" stop="-1,-1"/>
      <blockBottomPadding length="8" start="0,0" stop="-1,-1"/>
    </blockTableStyle>
  </stylesheet>

  <story>
    <para style="CompanyName">Acme Corporation</para>
    <para style="Address">123 Business Street, City, State 12345</para>

    <spacer length="24"/>

    <para style="SectionTitle">Bill To:</para>
    <para>John Smith</para>
    <para>456 Customer Lane, Town, State 67890</para>

    <spacer length="24"/>

    <blockTable style="invoiceTable" colWidths="250,80,80">
      <tr>
        <td><para>Description</para></td>
        <td><para>Qty</para></td>
        <td><para>Amount</para></td>
      </tr>
      <tr>
        <td><para>Professional Services</para></td>
        <td><para>10 hrs</para></td>
        <td><para>$1,000.00</para></td>
      </tr>
      <tr>
        <td><para>Software License</para></td>
        <td><para>1</para></td>
        <td><para>$500.00</para></td>
      </tr>
      <tr>
        <td><para><b>Total</b></para></td>
        <td><para></para></td>
        <td><para><b>$1,500.00</b></para></td>
      </tr>
    </blockTable>

    <spacer length="36"/>

    <para style="SectionTitle">Payment Terms:</para>
    <para>Payment due within 30 days.</para>
  </story>
</document>
```

### Report

```xml
<?xml version="1.0" encoding="utf-8"?>
<document>
  <template>
    <pageTemplate id="cover">
      <pageGraphics>
        <fill color="navy"/>
        <rect x="0" y="0" width="595" height="842" fill="yes"/>
        <fill color="white"/>
        <setFont name="Helvetica-Bold" size="36"/>
        <drawCenteredString x="297" y="500">Annual Report</drawCenteredString>
        <setFont name="Helvetica" size="18"/>
        <drawCenteredString x="297" y="450">2024</drawCenteredString>
      </pageGraphics>
      <frame id="content" x1="72" y1="72" width="451" height="300"/>
    </pageTemplate>

    <pageTemplate id="content">
      <pageGraphics>
        <setFont name="Helvetica" size="9"/>
        <fill color="gray"/>
        <drawString x="72" y="810">Annual Report 2024</drawString>
        <drawRightString x="523" y="810">Page {{pageNumber}}</drawRightString>
        <stroke color="gray"/>
        <line x1="72" y1="805" x2="523" y2="805"/>
      </pageGraphics>
      <frame id="content" x1="72" y1="72" width="451" height="710"/>
    </pageTemplate>
  </template>

  <stylesheet>
    <paraStyle name="ChapterTitle" fontName="Helvetica-Bold" fontSize="24"
               alignment="center" spaceBefore="100" spaceAfter="40" textColor="navy"/>
    <paraStyle name="Body" fontName="Helvetica" fontSize="11"
               leading="16" spaceAfter="12" firstLineIndent="24"/>
  </stylesheet>

  <story>
    <spacer length="200"/>
    <para alignment="center" fontSize="14" textColor="white">
      Prepared by Management
    </para>

    <setNextTemplate name="content"/>
    <nextPage/>

    <para style="ChapterTitle">Executive Summary</para>
    <para style="Body">
      This report provides a comprehensive overview of performance during 2024.
    </para>

    <blockTable colWidths="200,120,120">
      <tr>
        <td><para><b>Metric</b></para></td>
        <td><para><b>2023</b></para></td>
        <td><para><b>2024</b></para></td>
      </tr>
      <tr>
        <td><para>Revenue</para></td>
        <td><para>$10.2M</para></td>
        <td><para>$12.8M</para></td>
      </tr>
    </blockTable>
  </story>
</document>
```

---

## Form Fields

RML2PDF supports two kinds of form-related graphics inside `<pageGraphics>` and `<illustration>`:

- Static drawn elements: `<checkBox>`, `<textBox>`, and `<letterBoxes>`
- Interactive PDF AcroForm widgets: `<textField>`, `<checkboxField>`, `<radioField>`, `<choiceField>`, and `<listboxField>`

### Box Styles

Define reusable styles for form elements in the `<stylesheet>`:

```xml
<stylesheet>
  <boxStyle name="StandardBox"
    fontName="Helvetica"
    fontSize="10"
    strokeColor="black"
    strokeWidth="1"
  />
  <boxStyle name="HighlightBox"
    parent="StandardBox"
    backColor="lightgrey"
    strokeColor="darkblue"
    strokeWidth="2"
    textColor="darkblue"
  />
</stylesheet>
```

### Checkboxes

```xml
<checkBox x="72" y="700" checked="1" label="Accept terms"/>
```

### Text Boxes

Text boxes can contain multi-line text and support automatic font resizing.

```xml
<textBox x="72" y="650" boxWidth="200" boxHeight="40" label="Comment">
  This is a multiline comment
  in a text box.
</textBox>

<textBox x="72" y="600" boxWidth="100" boxHeight="20" shrinkToFit="1">
  This very long text will shrink to fit the box.
</textBox>
```

### Letterboxes

Used for single-character sub-cells, often seen in official forms.

```xml
<letterBoxes x="72" y="550" count="10" boxWidth="15" boxHeight="20">
  RMLLIB
</letterBoxes>

<!-- With partial dividers -->
<letterBoxes x="72" y="500" count="5" combHeight="0.5">
  12345
</letterBoxes>
```

### Form Field Attributes

| Attribute        | Description                 | Elements      |
| ---------------- | --------------------------- | ------------- |
| `x`, `y`         | Position (bottom-left)      | All           |
| `label`          | Label text (above or right) | All           |
| `boxStyle`       | Name of style to apply      | All           |
| `boxWidth`       | Fixed width                 | All           |
| `boxHeight`      | Fixed height                | All           |
| `boxFillColor`   | Background color            | All           |
| `boxStrokeColor` | Border color                | All           |
| `lineWidth`      | Border thickness            | All           |
| `checked`        | `1` or `0`                  | `checkBox`    |
| `checkColor`     | Color of the X mark         | `checkBox`    |
| `shrinkToFit`    | Auto-resize font (`1`/`0`)  | `textBox`     |
| `count`          | Number of character cells   | `letterBoxes` |
| `combHeight`     | Divider height (0.0 to 1.0) | `letterBoxes` |

### Interactive AcroForm Fields

These tags create real PDF form widgets instead of drawing a visual approximation:

```xml
<textField
  name="full_name"
  x="72"
  y="700"
  width="180"
  height="24"
  value="Jane Doe"
  tooltip="Enter your full name"
  borderColor="navy"
  fillColor="#f8fbff"
/>

<checkboxField
  name="subscribe"
  x="72"
  y="660"
  size="16"
  checked="1"
  buttonStyle="check"
/>

<radioField name="contact" value="email" x="72" y="620" size="16" selected="1" shape="circle"/>
<radioField name="contact" value="phone" x="110" y="620" size="16" shape="circle"/>

<choiceField name="country" x="72" y="580" width="140" height="24" value="US">
  <choice label="United States" value="US"/>
  <choice label="Canada" value="CA"/>
</choiceField>

<listboxField name="roles" x="72" y="510" width="140" height="54" value="author,reviewer" fieldFlags="multiSelect">
  <choice label="Author" value="author"/>
  <choice label="Reviewer" value="reviewer"/>
  <choice label="Approver" value="approver"/>
</listboxField>
```

Interactive fields can be used in:

- `<pageGraphics>` with absolute `x`/`y` coordinates
- `<illustration>` graphics blocks
- `<blockTable>` cells, where the widget is positioned relative to the cell origin

Example inside a table cell:

```xml
<blockTable colWidths="120,200">
  <tr>
    <td>
      <checkboxField name="table_terms" size="18" checked="1" tooltip="Accept terms"/>
    </td>
    <td>
      <textField name="table_name" width="120" height="22" value="Jane Doe"/>
    </td>
  </tr>
</blockTable>
```

### Interactive Field Notes

- `textField` creates a text input widget.
- `textField` is single-line by default. Set `multiline="1"` to enable multiline behavior.
- `checkboxField` creates an interactive checkbox.
- `radioField` groups by shared `name`; only one widget in a group should use `selected="1"`.
- `choiceField` creates a combo/dropdown field.
- `listboxField` creates a list widget. Use `fieldFlags="multiSelect"` for multi-select behavior.
- `relative="true"` makes the widget follow the current graphics transform.
- `choiceField` and `listboxField` accept either nested `<choice>` elements or an `options` value supplied through attributes or `<param>`.

### Interactive Field Attributes

| Attribute              | Description                                          | Elements                                   |
| ---------------------- | ---------------------------------------------------- | ------------------------------------------ |
| `name`                 | PDF field name / group name                          | All interactive                            |
| `value`                | Initial value                                        | All interactive                            |
| `x`, `y`               | Position (bottom-left)                               | All interactive                            |
| `width`, `height`      | Widget size                                          | `textField`, `choiceField`, `listboxField` |
| `size`                 | Square widget size                                   | `checkboxField`, `radioField`              |
| `fontName`, `fontSize` | Field text font                                      | `textField`, `choiceField`, `listboxField` |
| `tooltip`              | Hover text                                           | All interactive                            |
| `fillColor`            | Widget background                                    | All interactive                            |
| `textColor`            | Text or mark color                                   | All interactive                            |
| `borderColor`          | Border color                                         | All interactive                            |
| `borderWidth`          | Border width                                         | All interactive                            |
| `borderStyle`          | `solid`, `dashed`, `inset`, `bevelled`, `underlined` | All interactive                            |
| `annotationFlags`      | Blank-separated PDF annotation flags                 | All interactive                            |
| `fieldFlags`           | Blank-separated PDF field flags                      | All interactive                            |
| `forceBorder`          | Force border visibility                              | All interactive                            |
| `relative`             | Respect current transform                            | All interactive                            |
| `maxlen`               | Maximum text length                                  | `textField`, `choiceField`                 |
| `multiline`            | Multiline text widget                                | `textField`                                |
| `checked`              | Initial checkbox state                               | `checkboxField`                            |
| `selected`             | Initial radio state                                  | `radioField`                               |
| `buttonStyle`          | `check`, `cross`, `circle`, `star`, `diamond`        | `checkboxField`, `radioField`              |
| `shape`                | `square` or `circle`                                 | `checkboxField`, `radioField`              |
| `options`              | Fallback option list                                 | `choiceField`, `listboxField`              |

### Interactive Choices and Params

`choiceField` and `listboxField` support nested `<choice>` children:

```xml
<choiceField name="country" x="72" y="580" width="140" height="24">
  <choice label="United States" value="US"/>
  <choice label="Canada" value="CA"/>
</choiceField>
```

They also accept `<param>` values, which is useful when generating RML dynamically:

```xml
<textField x="72" y="700">
  <param name="name" value="full_name"/>
  <param name="value" value="Jane Doe"/>
</textField>
```

---

## Barcodes

RML2PDF supports a wide variety of 1D and 2D barcodes using the `bwip-js` library.

```xml
<barCode code="12345678" type="code128" width="100" height="40"/>

<barCode code="https://example.com" type="qrcode" width="100" height="100"/>
```

### Attributes

| Attribute        | Description                                      | Default   |
| ---------------- | ------------------------------------------------ | --------- |
| `code` / `value` | Data to encode                                   | -         |
| `type`           | Barcode type (code128, qrcode, datamatrix, etc.) | `code128` |
| `width`          | Width (points)                                   | Auto      |
| `height`         | Height (points)                                  | Auto      |
| `barWidth`       | Minimum bar width                                | `1`       |
| `barHeight`      | Minimum bar height                               | Auto      |
| `text`           | Show human-readable text                         | `true`    |
| `scale`          | Scaling factor                                   | `1`       |
| `rotate`         | Rotation (0, 90, 180, 270)                       | `0`       |
| `align`          | `left`, `center`, `right`                        | `center`  |

---

## Outlines & Bookmarks

Create interactive navigation in the PDF.

### Outlines

```xml
<outlineAdd title="Introduction" level="0"/>
<outlineAdd title="Chapter 1" level="0" closed="true">
  <outlineAdd title="Section 1.1" level="1"/>
</outlineAdd>
```

### Bookmarks

```xml
<bookmark title="Page Target" name="page1" level="0"/>
<bookmarkPage name="page1" fit="XYZ" zoom="1.5"/>
```

---

## Troubleshooting

### Empty PDF

**Solutions:**

1. Verify `<story>` has content
2. Check frame coordinates
3. Add `showBoundary="true"` to frames

```xml
<frame id="main" x1="72" y1="72" width="451" height="700" showBoundary="true"/>
```

### Content Cut Off

**Solutions:**

1. Check frame dimensions
2. Verify coordinate system (y=0 at bottom)
3. Adjust margins

### Font Issues

**Standard fonts available:**

| Family    | Variants                            |
| --------- | ----------------------------------- |
| Helvetica | Regular, Bold, Oblique, BoldOblique |
| Times     | Roman, Bold, Italic, BoldItalic     |
| Courier   | Regular, Bold, Oblique, BoldOblique |
| Other     | Symbol, ZapfDingbats                |

### Image Not Showing

**Solutions:**

1. Check file path
2. Set `basePath` option
3. Verify format (PNG, JPEG)

```javascript
new RML2PDF({ basePath: "/path/to/assets" });
```

`basePath` is also a confinement boundary: relative assets are resolved from it, and absolute image/font paths outside that directory are intentionally blocked.

### Debugging

```javascript
// Enable debug mode
const rml2pdf = new RML2PDF({ debug: true });

// Parse only
const parsed = await rml2pdf.parse(rmlString);
console.log(JSON.stringify(parsed, null, 2));
```

### Units

| Unit | Points |
| ---- | ------ |
| `pt` | 1      |
| `in` | 72     |
| `cm` | 28.35  |
| `mm` | 2.835  |
| `px` | 0.75   |

### Colors

**Named:** `black`, `white`, `red`, `green`, `blue`, `navy`, `gray`, `lightgray`

**Hex:** `#rgb` or `#rrggbb`

**RGB:** `rgb(r, g, b)`

---

## Known Gaps

RML2PDF covers a useful subset of RML, but some tags and attributes are only parsed, partially supported, or currently ignored. These cases generally emit warnings in tests or at runtime.

### Parsed But Not Implemented

- Inline rich-text `<onDraw>`, `<bullet>`, `<img>`, and `<index>` are parsed but not rendered.
- Story-level `<showIndex>` is parsed but not rendered.
- Table style commands `blockDirection` and `blockShaping` are parsed but not implemented.

### Parsed With Limited Behavior

- `namedString discard="1"` is parsed, but does not currently change renderer behavior.
- `<place>` supports only this subset of flowables:
  `para`, `blockTable`, `spacer`, `hr`, `pre`, `xpre`, `illustration`, `barCode`, and `image`.
- Story-level `<link>` wrappers that span a page boundary only create an annotation for the first page segment.

### Font Registration Limitations

- Stylesheet `<registerFont>` and `<registerFontFamily>` are supported.
- In `<docinit>`, `registerTTFont`, `registerFontFamily`, and `addMapping` are supported.
- In `<docinit>`, `registerType1Face`, `registerFont`, and `registerCidFont` are parsed but not rendered by the current font registration pipeline.

---

## Element Reference

### Document

| Element             | Description       |
| ------------------- | ----------------- |
| `<document>`        | Root element      |
| `<template>`        | Page templates    |
| `<pageTemplate>`    | Page layout       |
| `<pageGraphics>`    | Headers/footers   |
| `<frame>`           | Content area      |
| `<stylesheet>`      | Styles            |
| `<paraStyle>`       | Paragraph styles  |
| `<blockTableStyle>` | Table styles      |
| `<listStyle>`       | List styles       |
| `<boxStyle>`        | Form field styles |
| `<story>`           | Content           |

### Flowables

| Element               | Description                         |
| --------------------- | ----------------------------------- |
| `<para>`              | Paragraph                           |
| `<spacer>`            | Vertical space                      |
| `<blockTable>`        | Table                               |
| `<tr>`                | Table row                           |
| `<td>`                | Table cell                          |
| `<image>`             | Image                               |
| `<hr>`                | Horizontal rule                     |
| `<pre>`               | Preformatted                        |
| `<ul>`                | Unordered list                      |
| `<ol>`                | Ordered list                        |
| `<li>`                | List item                           |
| `<title>`             | Title                               |
| `<h1>`-`<h6>`         | Headings                            |
| `<nextPage>`          | Page break                          |
| `<nextFrame>`         | Frame break                         |
| `<condPageBreak>`     | Conditional break                   |
| `<keepTogether>`      | Keep together                       |
| `<keepInFrame>`       | Constrain                           |
| `<pageBreak>`         | Page break                          |
| `<frameBreak>`        | Frame break                         |
| `<setNextFrame>`      | Change frame                        |
| `<setNextTemplate>`   | Change template                     |
| `<indent>`            | Indentation                         |
| `<fixedSize>`         | Fixed size container                |
| `<illustration>`      | Graphics container                  |
| `<imageAndFlowables>` | Text wrap around image              |
| `<pto>`               | Page Turn Over                      |
| `<topPadder>`         | Top alignment                       |
| `<namedString>`       | Named value                         |
| `<name>`              | Assign named value                  |
| `<alias>`             | Assign alias                        |
| `<setName>`           | Assign named value                  |
| `<bookmark>`          | Bookmark target                     |
| `<bookmarkPage>`      | Bookmark destination                |
| `<outlineAdd>`        | PDF Outline entry                   |
| `<barCode>`           | Barcode                             |
| `<link>`              | Link wrapper around child flowables |

### Inline

| Element            | Description               |
| ------------------ | ------------------------- |
| `<b>`, `<strong>`  | Bold                      |
| `<i>`, `<em>`      | Italic                    |
| `<u>`              | Underline                 |
| `<strike>`, `<s>`  | Strikethrough             |
| `<super>`, `<sup>` | Superscript               |
| `<sub>`            | Subscript                 |
| `<font>`           | Font change               |
| `<span>`           | Style span                |
| `<a>`              | Link                      |
| `<setLink>`        | Link                      |
| `<br/>`            | Line break                |
| `<pageNumber/>`    | Page number               |
| `<pageCount/>`     | Page count                |
| `<evalString>`     | Evaluated expression      |
| `<unichar>`        | Unicode character         |
| `<getName>`        | Named value               |
| `<name>`           | Set named value           |
| `<seq>`            | Sequence                  |
| `<seqDefault>`     | Initialize sequence       |
| `<seqReset>`       | Reset sequence            |
| `<seqFormat>`      | Sequence format           |
| `<seqChain>`       | Sequence dependency chain |

### Graphics

| Element                | Description                  |
| ---------------------- | ---------------------------- |
| `<fill>`               | Fill color                   |
| `<stroke>`             | Stroke color                 |
| `<setFont>`            | Font                         |
| `<drawString>`         | Text                         |
| `<drawCenteredString>` | Centered text                |
| `<drawRightString>`    | Right text                   |
| `<rect>`               | Rectangle                    |
| `<roundRect>`          | Rounded rectangle            |
| `<circle>`             | Circle                       |
| `<ellipse>`            | Ellipse                      |
| `<wedge>`              | Wedge / Pie slice            |
| `<arc>`                | Arc                          |
| `<polygon>`            | Polygon                      |
| `<star>`               | Star                         |
| `<line>`               | Line                         |
| `<lines>`              | Multiple lines               |
| `<lineMode>`           | Line style                   |
| `<path>`               | Path                         |
| `<image>`              | Image                        |
| `<translate>`          | Translate                    |
| `<rotate>`             | Rotate                       |
| `<scale>`              | Scale                        |
| `<skew>`               | Skew                         |
| `<transform>`          | Matrix transform             |
| `<saveState>`          | Save state                   |
| `<restoreState>`       | Restore state                |
| `<barCode>`            | Inline barcode               |
| `<checkBox>`           | Form checkbox                |
| `<textBox>`            | Form text input box          |
| `<letterBoxes>`        | Form character cells         |
| `<textField>`          | Interactive PDF text field   |
| `<checkboxField>`      | Interactive PDF checkbox     |
| `<radioField>`         | Interactive PDF radio button |
| `<choiceField>`        | Interactive PDF combo field  |
| `<listboxField>`       | Interactive PDF list box     |

---

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development

```bash
# Install dependencies
npm install

# Run tests
npm test

# List, run specific, or generate all examples in examples/
npm run example:list
npm run example                    # defaults to simple.rml
npm run example -- <name>          # e.g. complete2, form-fields-demo, rina-hull-report
npm run example:all                # generates PDFs for all examples/*.rml
```

---

## Acknowledgments

- Inspired by [ReportLab](https://www.reportlab.com/) RML
- Built with [PDFKit](http://pdfkit.org/)
- XML parsing by [xml2js](https://github.com/Leonidas-from-XIV/node-xml2js)

---

## Support

- 📖 [Documentation](https://github.com/hero100era/rml2pdf#readme)
- 🐛 [Issue Tracker](https://github.com/hero100era/rml2pdf/issues)
- 💬 [Discussions](https://github.com/hero100era/rml2pdf/discussions)
