import RML2PDF from "../src/index.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getAvailableExamples() {
  return fs
    .readdirSync(__dirname)
    .filter((file) => file.endsWith(".rml"))
    .map((file) => path.basename(file, ".rml"))
    .sort();
}

function normalizeExampleName(arg) {
  return path.basename(arg, ".rml");
}

function printUsage(examples) {
  console.log("Usage:");
  console.log("  npm run example                 # runs simple.rml");
  console.log("  npm run example -- <name>...    # runs one or more examples");
  console.log("  npm run example:all             # runs all examples");
  console.log("  npm run example:list            # lists available examples");
  console.log("\nAvailable examples:");
  for (const name of examples) {
    console.log(`  - ${name}`);
  }
}

async function runExample(rml2pdf, example) {
  const rmlFile = `${example}.rml`;
  const rmlPath = path.join(__dirname, rmlFile);

  console.log(`Reading: ${rmlFile}`);
  const rmlContent = fs.readFileSync(rmlPath, "utf-8");
  console.log(`RML size: ${(rmlContent.length / 1024).toFixed(2)} KB`);

  const startTime = Date.now();
  const pdfBuffer = await rml2pdf.fromString(rmlContent);
  const elapsed = Date.now() - startTime;

  const outputFile = `${example}.pdf`;
  const outputPath = path.join(__dirname, outputFile);
  fs.writeFileSync(outputPath, pdfBuffer);

  const header = pdfBuffer.toString("utf-8", 0, 8);
  const validHeader = header.startsWith("%PDF-");
  console.log(
    `Output: ${outputFile} (${(pdfBuffer.length / 1024).toFixed(2)} KB, ${elapsed}ms, ${validHeader ? header.trim() : "invalid PDF header"})`,
  );

  if (!validHeader) {
    throw new Error(`Invalid PDF header generated for ${rmlFile}`);
  }

  console.log(`Open the PDF: ${outputPath}\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const available = getAvailableExamples();

  if (args.includes("--help") || args.includes("-h")) {
    printUsage(available);
    return;
  }

  if (args.includes("--list") || args.includes("-l")) {
    console.log("Available examples:");
    for (const name of available) {
      console.log(`  ${name}`);
    }
    return;
  }

  const runAll = args.includes("--all") || args.includes("-a");
  const targets = runAll
    ? available
    : args.length > 0
      ? args.map(normalizeExampleName)
      : ["simple"];

  const missing = targets.filter((name) => !available.includes(name));
  if (missing.length > 0) {
    console.error(`RML example(s) not found: ${missing.join(", ")}\n`);
    printUsage(available);
    process.exit(1);
  }

  console.log("=== RML2PDF Examples ===\n");
  const rml2pdf = new RML2PDF({
    debug: false,
    basePath: __dirname,
  });

  let failed = 0;
  for (const name of targets) {
    try {
      await runExample(rml2pdf, name);
    } catch (error) {
      failed += 1;
      console.error(`✗ Failed ${name}.rml: ${error.message}\n`);
    }
  }

  if (targets.length > 1) {
    const passed = targets.length - failed;
    console.log(`=== Summary: ${passed}/${targets.length} succeeded ===`);
  }

  if (failed > 0) {
    process.exit(1);
  }
}

await main();
