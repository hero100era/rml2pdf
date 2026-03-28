import RML2PDF from "../src/index.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const args = process.argv.slice(2);
  console.log(args);
  const example = args[0] || "simple";

  console.log("=== RML2PDF Example ===\n");

  try {
    const rml2pdf = new RML2PDF({
      debug: false,
      basePath: __dirname,
    });

    const rmlFile = `${example}.rml`;
    const rmlPath = path.join(__dirname, rmlFile);

    if (!fs.existsSync(rmlPath)) {
      console.error(`RML file not found: ${rmlPath}`);
      console.log("\nAvailable examples:");
      console.log("  npm run example          # runs simple.rml");
      console.log("  npm run example:complete # runs complete.rml");
      process.exit(1);
    }

    console.log(`Reading: ${rmlFile}`);
    const rmlContent = fs.readFileSync(rmlPath, "utf-8");
    console.log(`RML size: ${(rmlContent.length / 1024).toFixed(2)} KB\n`);

    console.log("Generating PDF...\n");
    const startTime = Date.now();

    const pdfBuffer = await rml2pdf.fromString(rmlContent);

    const elapsed = Date.now() - startTime;

    const outputFile = `${example}.pdf`;
    const outputPath = path.join(__dirname, outputFile);
    fs.writeFileSync(outputPath, pdfBuffer);

    console.log("=== Result ===");
    console.log(`Output: ${outputFile}`);
    console.log(`Size: ${(pdfBuffer.length / 1024).toFixed(2)} KB`);
    console.log(`Time: ${elapsed}ms`);

    // Validate PDF header
    const header = pdfBuffer.toString("utf-8", 0, 8);
    if (header.startsWith("%PDF-")) {
      console.log(`PDF Version: ${header.trim()}`);
      console.log("\n✓ PDF generated successfully!");
    } else {
      console.log("\n✗ Warning: Invalid PDF header");
    }

    console.log(`\nOpen the PDF: ${outputPath}`);
  } catch (error) {
    console.error("\n=== Error ===");
    console.error(error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

await main();
