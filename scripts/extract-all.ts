/**
 * Extract entities from all documents in the database.
 * 
 * Usage:
 *   npx tsx scripts/extract-all.ts
 *   npx tsx scripts/extract-all.ts --force   # Re-process already extracted docs
 */

import { config } from "dotenv";
// Load .env.local first
config({ path: ".env.local" });

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!CONVEX_URL) {
    console.error("Error: NEXT_PUBLIC_CONVEX_URL environment variable is not set.");
    console.error("Make sure you have a .env.local file with this variable.");
    process.exit(1);
}

const convex = new ConvexHttpClient(CONVEX_URL);

// Batch size for pagination
const BATCH_SIZE = 20;

// Concurrency limit to match Convex's 16 concurrent action limit
const CONCURRENCY_LIMIT = 16;

// Helper to process array in chunks with concurrency limit
async function processWithConcurrency<T, R>(
    items: T[],
    limit: number,
    processor: (item: T) => Promise<R>
): Promise<R[]> {
    const results: R[] = [];
    for (let i = 0; i < items.length; i += limit) {
        const chunk = items.slice(i, i + limit);
        const chunkResults = await Promise.all(chunk.map(processor));
        results.push(...chunkResults);
    }
    return results;
}

async function main() {
    const skipProcessed = !process.argv.includes("--force");

    console.log("🚀 Starting batch entity extraction...");
    console.log(`   Skip already processed: ${skipProcessed}`);
    console.log(`   Batch size: ${BATCH_SIZE}`);
    console.log("");

    const results = {
        total: 0,
        processed: 0,
        skipped: 0,
        failed: 0,
        errors: [] as string[],
    };

    let batchNumber = 0;
    let isDone = false;
    let cursor: string | null = null;

    // Process documents in cursor-based batches
    while (!isDone) {
        batchNumber++;
        console.log(`📦 Fetching batch ${batchNumber} (${BATCH_SIZE} docs max)...`);

        // Fetch a page of documents using cursor pagination
        const response: {
            page: Array<{ _id: Id<"documents">; title: string; url: string; hasEntities: boolean }>;
            continueCursor: string;
            isDone: boolean;
        } = await convex.query(api.documents.list, {
            paginationOpts: {
                numItems: BATCH_SIZE,
                cursor: cursor
            }
        });

        const { page, continueCursor, isDone: doneSignal } = response;
        cursor = continueCursor;
        isDone = doneSignal;

        if (page.length === 0) {
            break;
        }

        results.total += page.length;
        console.log(`   Found ${page.length} documents in this batch`);
        console.log("");

        // Separate skipped docs from those needing processing
        const docsToProcess: typeof page = [];
        for (const doc of page) {
            if (skipProcessed && doc.hasEntities) {
                results.skipped++;
                console.log(`⏭️  Skipping: ${doc.title} (already extracted)`);
            } else {
                docsToProcess.push(doc);
            }
        }

        if (docsToProcess.length > 0) {
            console.log(`\n🚀 Processing ${docsToProcess.length} documents (${CONCURRENCY_LIMIT} at a time)...`);

            // Process documents with concurrency limit to avoid hitting Convex's 16 action limit
            const batchResults = await processWithConcurrency(
                docsToProcess,
                CONCURRENCY_LIMIT,
                async (doc) => {
                    try {
                        console.log(`🔄 Starting: ${doc.title}`);
                        const result = await convex.action(api.entityExtraction.extractEntities, {
                            documentId: doc._id,
                        });
                        return { success: true as const, doc, result };
                    } catch (error) {
                        const errorMsg = error instanceof Error ? error.message : String(error);
                        return { success: false as const, doc, errorMsg };
                    }
                }
            );

            // Process results
            for (const res of batchResults) {
                if (res.success) {
                    results.processed++;
                    console.log(`   ✅ ${res.doc.title}: ${res.result.entities} entities, ${res.result.relationships} relationships`);
                } else {
                    results.failed++;
                    results.errors.push(`${res.doc.title}: ${res.errorMsg}`);
                    console.error(`   ❌ ${res.doc.title}: ${res.errorMsg}`);
                }
            }
        }

        console.log("");
        console.log(`📊 Batch ${batchNumber} complete. Has more: ${!isDone}`);
        console.log("-----------------------------------------");
    }

    console.log("");
    console.log("═══════════════════════════════════════");
    console.log("              RESULTS                  ");
    console.log("═══════════════════════════════════════");
    console.log(`  Total documents:  ${results.total}`);
    console.log(`  Processed:        ${results.processed}`);
    console.log(`  Skipped:          ${results.skipped}`);
    console.log(`  Failed:           ${results.failed}`);
    console.log("═══════════════════════════════════════");

    if (results.errors.length > 0) {
        console.log("");
        console.log("Errors (first 10):");
        for (const err of results.errors.slice(0, 10)) {
            console.log(`  - ${err}`);
        }
    }

    console.log("");
    console.log("✅ Batch extraction complete!");
}

main().catch((error) => {
    console.error("❌ Fatal error:", error);
    process.exit(1);
});
