/**
 * Entity Deduplication Script
 * 
 * Finds and merges duplicate entities in the knowledge graph using vector similarity.
 * 
 * Usage:
 *   npx tsx scripts/dedupe-entities.ts              # Dry run - show duplicates
 *   npx tsx scripts/dedupe-entities.ts --apply      # Actually merge duplicates
 *   npx tsx scripts/dedupe-entities.ts --threshold 0.95  # Custom similarity threshold
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!CONVEX_URL) {
    console.error("Error: NEXT_PUBLIC_CONVEX_URL environment variable is not set.");
    process.exit(1);
}

const convex = new ConvexHttpClient(CONVEX_URL);

// Configuration
const BATCH_SIZE = 50;
const CONCURRENCY_LIMIT = 16;
const DEFAULT_THRESHOLD = 0.92;

// Parse command line arguments
const args = process.argv.slice(2);
const applyMerge = args.includes("--apply");
const thresholdIndex = args.indexOf("--threshold");
const threshold = thresholdIndex !== -1 && args[thresholdIndex + 1]
    ? parseFloat(args[thresholdIndex + 1])
    : DEFAULT_THRESHOLD;

interface DuplicateGroup {
    primary: {
        id: Id<"kg_entities">;
        name: string;
        type: string;
    };
    duplicates: Array<{
        id: Id<"kg_entities">;
        name: string;
        type: string;
        similarity: number;
    }>;
}

// Helper to process with concurrency limit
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
    console.log("🔍 Entity Deduplication Script");
    console.log("═══════════════════════════════════════");
    console.log(`   Mode: ${applyMerge ? "🔴 APPLY (will merge)" : "🟢 DRY RUN (preview only)"}`);
    console.log(`   Similarity threshold: ${threshold}`);
    console.log(`   Batch size: ${BATCH_SIZE}`);
    console.log(`   Concurrency: ${CONCURRENCY_LIMIT}`);
    console.log("");

    // Get stats first (this is now an action)
    const stats = await convex.action(api.deduplication.getStats, {});
    console.log("📊 Current Knowledge Graph Stats:");
    console.log(`   Total entities: ${stats.totalEntities}`);
    console.log(`   With embeddings: ${stats.entitiesWithEmbedding}`);
    console.log(`   Total relationships: ${stats.totalRelationships}`);
    console.log(`   Types: ${JSON.stringify(stats.entityTypes)}`);
    console.log("");

    if (stats.entitiesWithEmbedding === 0) {
        console.log("⚠️  No entities have embeddings. Cannot find duplicates via vector search.");
        console.log("   Run entity extraction with embedding generation first.");
        process.exit(0);
    }

    // Track which entities we've already processed or marked as duplicates
    const processedIds = new Set<string>();
    const duplicateGroups: DuplicateGroup[] = [];

    let cursor: string | null = null;
    let isDone = false;
    let batchNumber = 0;
    let totalProcessed = 0;

    console.log("🔎 Scanning for duplicates...");
    console.log("");

    while (!isDone) {
        batchNumber++;
        console.log(`📦 Processing batch ${batchNumber}...`);

        // Fetch entities
        const response: {
            page: Array<{
                _id: Id<"kg_entities">;
                name: string;
                type: string;
                description: string | undefined;
                hasEmbedding: boolean;
                aliasCount: number;
                sourceDocCount: number;
            }>;
            continueCursor: string;
            isDone: boolean;
        } = await convex.query(api.deduplication.listEntities, {
            paginationOpts: {
                numItems: BATCH_SIZE,
                cursor: cursor,
            },
        });

        const { page, continueCursor, isDone: done } = response;
        cursor = continueCursor;
        isDone = done;

        if (page.length === 0) break;

        // Filter entities that have embeddings and haven't been processed
        const entitiesToCheck = page.filter(
            (e) => e.hasEmbedding && !processedIds.has(e._id)
        );

        if (entitiesToCheck.length === 0) {
            console.log(`   No new entities with embeddings in this batch`);
            continue;
        }

        // Find similar entities for each
        const results = await processWithConcurrency(
            entitiesToCheck,
            CONCURRENCY_LIMIT,
            async (entity) => {
                try {
                    const similar = await convex.action(api.deduplication.findSimilarEntities, {
                        entityId: entity._id,
                        threshold,
                        limit: 20,
                    });

                    return { entity, similar };
                } catch (error) {
                    console.error(`   ❌ Error checking ${entity.name}: ${error}`);
                    return { entity, similar: [] };
                }
            }
        );

        // Process results and group duplicates
        for (const { entity, similar } of results) {
            processedIds.add(entity._id);
            totalProcessed++;

            // Filter out entities we've already processed or marked as duplicates
            const newDuplicates = similar.filter(
                (s) => !processedIds.has(s._id) && s.type === entity.type
            );

            if (newDuplicates.length > 0) {
                // Mark all duplicates as processed so we don't process them again
                for (const dup of newDuplicates) {
                    processedIds.add(dup._id);
                }

                duplicateGroups.push({
                    primary: {
                        id: entity._id,
                        name: entity.name,
                        type: entity.type,
                    },
                    duplicates: newDuplicates.map((d) => ({
                        id: d._id,
                        name: d.name,
                        type: d.type,
                        similarity: d.similarity,
                    })),
                });
            }
        }

        console.log(`   Checked ${entitiesToCheck.length} entities, found ${duplicateGroups.length} groups so far`);
    }

    console.log("");
    console.log("═══════════════════════════════════════");
    console.log("           DUPLICATE GROUPS");
    console.log("═══════════════════════════════════════");
    console.log("");

    if (duplicateGroups.length === 0) {
        console.log("✅ No duplicates found!");
        console.log("");
        console.log(`   Processed ${totalProcessed} entities with threshold ${threshold}`);
        console.log("   Try lowering the threshold if you expected to find duplicates.");
        process.exit(0);
    }

    // Display duplicate groups
    for (let i = 0; i < duplicateGroups.length; i++) {
        const group = duplicateGroups[i];
        console.log(`${i + 1}. PRIMARY: "${group.primary.name}" (${group.primary.type})`);
        for (const dup of group.duplicates) {
            console.log(`   └─ "${dup.name}" (similarity: ${(dup.similarity * 100).toFixed(1)}%)`);
        }
        console.log("");
    }

    console.log("═══════════════════════════════════════");
    console.log(`   Total duplicate groups: ${duplicateGroups.length}`);
    console.log(`   Total entities to merge: ${duplicateGroups.reduce((sum, g) => sum + g.duplicates.length, 0)}`);
    console.log("═══════════════════════════════════════");
    console.log("");

    if (!applyMerge) {
        console.log("🟢 DRY RUN complete. No changes made.");
        console.log("");
        console.log("   To apply these merges, run:");
        console.log(`   npx tsx scripts/dedupe-entities.ts --apply --threshold ${threshold}`);
        process.exit(0);
    }

    // Apply merges
    console.log("🔴 APPLYING MERGES...");
    console.log("");

    let mergeSuccesses = 0;
    let mergeFailures = 0;

    for (const group of duplicateGroups) {
        for (const dup of group.duplicates) {
            try {
                console.log(`   Merging "${dup.name}" → "${group.primary.name}"`);
                await convex.mutation(api.deduplication.mergeEntities, {
                    primaryId: group.primary.id,
                    duplicateId: dup.id,
                });
                mergeSuccesses++;
            } catch (error) {
                console.error(`   ❌ Failed to merge: ${error}`);
                mergeFailures++;
            }
        }
    }

    console.log("");
    console.log("═══════════════════════════════════════");
    console.log("           MERGE RESULTS");
    console.log("═══════════════════════════════════════");
    console.log(`   Successful merges: ${mergeSuccesses}`);
    console.log(`   Failed merges: ${mergeFailures}`);
    console.log("═══════════════════════════════════════");

    // Get updated stats
    const newStats = await convex.action(api.deduplication.getStats, {});
    console.log("");
    console.log("📊 Updated Knowledge Graph Stats:");
    console.log(`   Total entities: ${newStats.totalEntities} (was ${stats.totalEntities})`);
    console.log(`   Total relationships: ${newStats.totalRelationships}`);
    console.log("");
    console.log("✅ Deduplication complete!");
}

main().catch((error) => {
    console.error("❌ Fatal error:", error);
    process.exit(1);
});
