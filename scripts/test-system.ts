/**
 * Full System Test Script
 * 
 * Tests the complete RAG + Knowledge Graph system:
 * 1. RAG document retrieval
 * 2. KG entity search (text-based vector search)
 * 3. KG relationship exploration
 * 
 * Usage: npx tsx scripts/test-system.ts
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!CONVEX_URL) {
    console.error("Error: NEXT_PUBLIC_CONVEX_URL not set");
    process.exit(1);
}

const convex = new ConvexHttpClient(CONVEX_URL);

// Color helpers for terminal output
const colors = {
    green: (s: string) => `\x1b[32m${s}\x1b[0m`,
    red: (s: string) => `\x1b[31m${s}\x1b[0m`,
    yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
    blue: (s: string) => `\x1b[34m${s}\x1b[0m`,
    bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

async function testRAGRetrieval() {
    console.log(colors.bold("\n📚 TEST 1: RAG Document Retrieval"));
    console.log("=".repeat(50));

    try {
        // Get sample documents to test
        const docs = await convex.query(api.documents.list, {
            paginationOpts: { numItems: 5, cursor: null }
        });

        if (docs.page.length === 0) {
            console.log(colors.yellow("⚠ No documents found"));
            return false;
        }

        console.log(colors.green(`✓ Found ${docs.page.length} sample documents`));

        for (const doc of docs.page.slice(0, 3)) {
            console.log(`  - ${doc.title}`);
        }

        return true;
    } catch (error) {
        console.log(colors.red(`✗ Error: ${error}`));
        return false;
    }
}

async function testKGEntitySearch() {
    console.log(colors.bold("\n🔍 TEST 2: Knowledge Graph Entity Search (Vector)"));
    console.log("=".repeat(50));

    const testQueries = [
        "freelancing tips",
        "client acquisition",
        "pricing strategy",
        "HubSpot",
    ];

    let passed = 0;

    for (const query of testQueries) {
        try {
            console.log(`\n  Searching for: "${query}"`);

            const results = await convex.action(api.knowledgeGraph.searchEntitiesByText, {
                query,
                limit: 3,
            });

            if (results.length > 0) {
                console.log(colors.green(`  ✓ Found ${results.length} results:`));
                for (const r of results) {
                    console.log(`    - ${r.name} (${r.type}) [score: ${(r._score * 100).toFixed(1)}%]`);
                }
                passed++;
            } else {
                console.log(colors.yellow(`  ⚠ No results found`));
            }
        } catch (error) {
            console.log(colors.red(`  ✗ Error: ${error}`));
        }
    }

    console.log(`\n  Results: ${passed}/${testQueries.length} queries returned results`);
    return passed > 0;
}

async function testKGRelationships() {
    console.log(colors.bold("\n🕸️ TEST 3: Knowledge Graph Relationships"));
    console.log("=".repeat(50));

    try {
        // Find a popular entity
        const searchResults = await convex.action(api.knowledgeGraph.searchEntitiesByText, {
            query: "freelancing",
            limit: 1,
        });

        if (searchResults.length === 0) {
            console.log(colors.yellow("⚠ No entities found to test relationships"));
            return false;
        }

        const entity = searchResults[0];
        console.log(`\n  Testing relationships for: "${entity.name}"`);

        // Get entity details by name
        const fullEntity = await convex.query(api.knowledgeGraph.getEntityByName, {
            name: entity.name
        });

        if (!fullEntity) {
            console.log(colors.yellow("⚠ Could not fetch full entity"));
            return false;
        }

        // Get neighbors
        const neighbors = await convex.query(api.knowledgeGraph.getEntityNeighbors, {
            entityId: fullEntity._id
        });

        if (neighbors.length > 0) {
            console.log(colors.green(`  ✓ Found ${neighbors.length} relationships:`));

            // Group by type
            const byType: Record<string, string[]> = {};
            for (const n of neighbors) {
                if (n.entity) {
                    const type = n.relationship.type;
                    if (!byType[type]) byType[type] = [];
                    byType[type].push(n.entity.name);
                }
            }

            for (const [type, names] of Object.entries(byType)) {
                console.log(`    ${type}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? '...' : ''}`);
            }

            return true;
        } else {
            console.log(colors.yellow("  ⚠ No relationships found for this entity"));
            return false;
        }
    } catch (error) {
        console.log(colors.red(`  ✗ Error: ${error}`));
        return false;
    }
}

async function testKGStats() {
    console.log(colors.bold("\n📊 TEST 4: Knowledge Graph Statistics"));
    console.log("=".repeat(50));

    try {
        const stats = await convex.action(api.deduplication.getStats, {});

        console.log(colors.green("  ✓ Stats retrieved successfully:"));
        console.log(`    Total entities: ${stats.totalEntities}`);
        console.log(`    With embeddings: ${stats.entitiesWithEmbedding}`);
        console.log(`    Total relationships: ${stats.totalRelationships}`);
        console.log(`    Entity types: ${JSON.stringify(stats.entityTypes)}`);

        return stats.totalEntities > 0;
    } catch (error) {
        console.log(colors.red(`  ✗ Error: ${error}`));
        return false;
    }
}

async function main() {
    console.log(colors.bold("\n🧪 FULL SYSTEM TEST"));
    console.log("=".repeat(50));
    console.log(`Convex URL: ${CONVEX_URL}`);

    const results = {
        rag: await testRAGRetrieval(),
        entitySearch: await testKGEntitySearch(),
        relationships: await testKGRelationships(),
        stats: await testKGStats(),
    };

    console.log(colors.bold("\n" + "=".repeat(50)));
    console.log(colors.bold("📋 SUMMARY"));
    console.log("=".repeat(50));

    const tests = [
        { name: "RAG Document Retrieval", passed: results.rag },
        { name: "KG Entity Search (Vector)", passed: results.entitySearch },
        { name: "KG Relationships", passed: results.relationships },
        { name: "KG Statistics", passed: results.stats },
    ];

    let allPassed = true;
    for (const test of tests) {
        const status = test.passed ? colors.green("✓ PASS") : colors.red("✗ FAIL");
        console.log(`  ${status} - ${test.name}`);
        if (!test.passed) allPassed = false;
    }

    console.log("\n" + "=".repeat(50));
    if (allPassed) {
        console.log(colors.green(colors.bold("🎉 ALL TESTS PASSED!")));
        console.log("\nYour AI system is fully operational with:");
        console.log("  ✓ Document retrieval (RAG)");
        console.log("  ✓ Semantic entity search (Vector)");
        console.log("  ✓ Relationship exploration (Knowledge Graph)");
    } else {
        console.log(colors.yellow("⚠ Some tests failed. Check the output above."));
    }
    console.log();
}

main().catch(console.error);
